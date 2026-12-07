const KSHOT_URL = process.env.KSHOT_SMS_URL ?? 'https://munjaro.net/apis/send/'
const KSHOT_RESULT_URL = new URL('/apis/sms_list/', KSHOT_URL).toString()

const USER_ID = process.env.KSHOT_USER_ID ?? 'cyj_001'
const SENDER = process.env.KSHOT_SENDER ?? '01033328459'
const TEST_MODE = process.env.KSHOT_TEST_MODE ?? 'N'
// KShot normally answers in well under a second. Without a limit an unreachable server held order registration
// for about 10 seconds per message.
const KSHOT_TIMEOUT_MS = 8000

async function kshotFetch(url: string, body: FormData) {
  try {
    // Always POST (KShot accepts sends only by POST); a redirect would silently turn it into GET, so refuse redirects.
    return await fetch(url, { method: 'POST', body, cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(KSHOT_TIMEOUT_MS) })
  } catch (error) {
    const name = error instanceof Error ? error.name : ''
    if (name === 'TimeoutError' || name === 'AbortError') throw new Error('문자 서버(KShot) 응답이 8초 안에 오지 않았습니다. 발송 여부를 확인한 뒤 필요하면 재발송해주세요.')
    throw new Error('문자 서버(KShot)에 연결하지 못했습니다. 문자는 발송되지 않았습니다.')
  }
}

export type SmsMessage = {
  to: string
  text: string
  subject?: string
}

type KShotResponse = {
  result_code?: number | string
  message?: string
  msg_id?: number | string
  success_cnt?: number | string
  error_cnt?: number | string
  msg_type?: string
  [key: string]: unknown
}

type KShotDeliveryRow = {
  sms_state?: string
  state_code?: number | string
}

type KShotDeliveryResponse = KShotResponse & {
  list?: KShotDeliveryRow[] | null
}

export function normalizePhone(phone: string) {
  return phone.replace(/\D/g, '')
}

export const ADMIN_PHONE = normalizePhone(process.env.ADMIN_PHONE ?? '')

export function smsConfigured() {
  return Boolean(process.env.KSHOT_API_KEY && USER_ID && SENDER)
}

async function parseJsonResponse<T extends KShotResponse>(response: Response): Promise<T> {
  const responseText = await response.text()
  let parsed: T
  try {
    parsed = JSON.parse(responseText) as T
  } catch {
    parsed = { message: responseText } as T
  }

  if (!response.ok) {
    throw new Error(`KShot HTTP ${response.status}: ${parsed.message ?? responseText}`)
  }

  const resultCode = Number(parsed.result_code)
  if (Number.isFinite(resultCode) && resultCode < 1) {
    throw new Error(`KShot error ${parsed.result_code}: ${parsed.message ?? responseText}`)
  }

  return parsed
}

async function verifyDelivery(apiKey: string, messageId: number | string) {
  const form = new FormData()
  form.set('key', apiKey)
  form.set('user_id', USER_ID)
  form.set('mid', String(messageId))
  form.set('page', '1')
  form.set('page_size', '30')

  let response: Response
  try { response = await kshotFetch(KSHOT_RESULT_URL, form) } catch { return }
  const responseText = await response.text()
  let parsed: KShotDeliveryResponse
  try {
    parsed = JSON.parse(responseText) as KShotDeliveryResponse
  } catch {
    return
  }

  // 508 means the carrier has not returned a final result yet.
  if (Number(parsed.result_code) === 508 || !parsed.list?.length) return
  const failed = parsed.list.find(row => Number(row.state_code) !== 0)
  if (failed) {
    throw new Error(`KShot 통신사 전송 실패: 코드 ${failed.state_code} (${failed.sms_state ?? '실패'})`)
  }
}

export async function sendSms(messages: SmsMessage[]) {
  const apiKey = process.env.KSHOT_API_KEY?.trim()
  const sender = normalizePhone(SENDER)

  if (!apiKey) {
    throw new Error('KSHOT_API_KEY is not configured')
  }
  if (!USER_ID || !sender) {
    throw new Error('KShot sender configuration is incomplete')
  }

  const results: KShotResponse[] = []

  for (const message of messages) {
    if (normalizePhone(message.to).length < 9) {
      throw new Error('Invalid receiver phone number')
    }
  }

  // The customer and administrator messages are independent: send them at the same time.
  await Promise.all(messages.map(async message => {
    const receiver = normalizePhone(message.to)

    const form = new FormData()
    form.set('key', apiKey)
    form.set('user_id', USER_ID)
    form.set('sender', sender)
    form.set('receiver', receiver)
    form.set('msg', message.text)
    form.set('testmode_yn', TEST_MODE)

    if (message.subject) {
      form.set('title', message.subject)
    }

    const response = await kshotFetch(KSHOT_URL, form)
    const parsed = await parseJsonResponse<KShotResponse>(response)

    results.push(parsed)
  }))

  const messageIds = results.map(result => result.msg_id).filter((id): id is number | string => id != null)
  if (messageIds.length > 0 && TEST_MODE.toUpperCase() !== 'Y') {
    await new Promise(resolve => setTimeout(resolve, 2500))
    await Promise.all(messageIds.map(messageId => verifyDelivery(apiKey, messageId)))
  }

  return results
}
