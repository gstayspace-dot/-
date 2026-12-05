const DEFAULT_SUCCESS_PATH = '/payment/toss/success'
const DEFAULT_FAIL_PATH = '/payment/toss/fail'
const DEFAULT_WEBHOOK_PATH = '/api/toss/webhook'

function trimTrailingSlash(value: string) {
  return value.replace(/\/+$/, '')
}

function trimLeadingSlash(value: string) {
  return value.replace(/^\/+/, '')
}

function normalizePath(value: string | undefined, fallback: string) {
  const raw = (value ?? fallback).trim()
  if (!raw) return fallback
  return raw.startsWith('/') ? raw : `/${raw}`
}

function normalizeBaseUrl(value: string | undefined) {
  const raw = (value ?? '').trim()
  if (!raw) return ''
  return trimTrailingSlash(raw)
}

export function getTossClientKey() {
  return process.env.NEXT_PUBLIC_TOSS_CLIENT_KEY?.trim() ?? ''
}

export function getTossSecretKey() {
  return process.env.TOSS_SECRET_KEY?.trim() ?? ''
}

export function getTossAppUrl() {
  return normalizeBaseUrl(process.env.NEXT_PUBLIC_APP_URL)
}

export function getTossConfig() {
  const appUrl = getTossAppUrl()
  const successPath = normalizePath(process.env.NEXT_PUBLIC_TOSS_SUCCESS_PATH, DEFAULT_SUCCESS_PATH)
  const failPath = normalizePath(process.env.NEXT_PUBLIC_TOSS_FAIL_PATH, DEFAULT_FAIL_PATH)
  const webhookPath = normalizePath(process.env.TOSS_WEBHOOK_PATH, DEFAULT_WEBHOOK_PATH)

  return {
    clientKey: getTossClientKey(),
    secretKey: getTossSecretKey(),
    appUrl,
    successPath,
    failPath,
    webhookPath,
    successUrl: appUrl ? `${appUrl}${successPath}` : '',
    failUrl: appUrl ? `${appUrl}${failPath}` : '',
    webhookUrl: appUrl ? `${appUrl}${webhookPath}` : '',
    isConfigured: Boolean(appUrl && getTossClientKey() && getTossSecretKey()),
  }
}

export function buildTossAbsoluteUrl(path: string) {
  const appUrl = getTossAppUrl()
  if (!appUrl) return ''
  const normalizedPath = path.startsWith('/') ? path : `/${path}`
  return `${appUrl}${normalizedPath}`
}

export function getTossReturnPaths() {
  return {
    successPath: normalizePath(process.env.NEXT_PUBLIC_TOSS_SUCCESS_PATH, DEFAULT_SUCCESS_PATH),
    failPath: normalizePath(process.env.NEXT_PUBLIC_TOSS_FAIL_PATH, DEFAULT_FAIL_PATH),
    webhookPath: normalizePath(process.env.TOSS_WEBHOOK_PATH, DEFAULT_WEBHOOK_PATH),
  }
}

export function getTossPathSegments() {
  const { successPath, failPath, webhookPath } = getTossReturnPaths()
  return {
    successSegment: trimLeadingSlash(successPath),
    failSegment: trimLeadingSlash(failPath),
    webhookSegment: trimLeadingSlash(webhookPath),
  }
}
