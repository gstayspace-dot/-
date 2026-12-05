import { createHash, randomBytes } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { receiptAdmin } from '@/lib/receipt-admin-auth'
import { hashManagerPin, verifyManagerPin } from '@/lib/marketing/pin'
import { marketingDb, marketingExternalEnabled, readBody, sameOrigin } from '@/lib/marketing/server'
import { videoDraft } from '@/lib/marketing/video'
import { UUID } from '@/lib/marketing/shared'
import { managerName } from '@/lib/marketing/managers'
import { splitSpecsAndDescription, BRAND_REGISTRY_PRODUCT_ID, CATEGORY_REGISTRY_PRODUCT_ID, PRODUCT_META_REGISTRY_PRODUCT_ID } from '@/lib/supabaseClient'
export const dynamic = 'force-dynamic'
export async function GET(request: NextRequest) {
  if (!(await receiptAdmin(request))) return NextResponse.json({ error: '관리자로 다시 로그인해주세요.' }, { status: 401 })
  const db = marketingDb()
  if (!db) return NextResponse.json({ error: '마케팅 분석이 비활성화되어 있습니다.' }, { status: 503 })
  const end = new Date(request.nextUrl.searchParams.get('to') || Date.now())
  const start = new Date(request.nextUrl.searchParams.get('from') || end.getTime() - 30 * 86400000)
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || end <= start || end.getTime() - start.getTime() > 366 * 86400000) return NextResponse.json({ error: '조회 기간을 확인해주세요. 최대 366일입니다.' }, { status: 400 })
  const args = { p_from: start.toISOString(), p_to: end.toISOString() }
  const [videos, grouped, people] = await Promise.all([
    db.rpc('marketing_report', args), db.rpc('marketing_manager_report', args),
    db.from('marketing_managers').select('id,name').order('created_at', { ascending: true }),
  ])
  // The manager feature may be present in source before its optional migration.
  // Preserve existing video reports until both manager objects are available.
  const missingManagerSchema = (error: { code?: string } | null) => Boolean(error && ['PGRST202', 'PGRST205', '42P01', '42883'].includes(error.code || ''))
  if (videos.error || (grouped.error && !missingManagerSchema(grouped.error)) || (people.error && !missingManagerSchema(people.error))) return NextResponse.json({ error: '통계를 불러오지 못했습니다.' }, { status: 503 })
  const managersEnabled = !grouped.error && !people.error
  const { data: delivery } = await db.rpc('marketing_delivery_status')
  const locks = await db.from('marketing_manager_security').select('manager_id')
  const locked = new Set((locks.data || []).map(row=>row.manager_id))
  return NextResponse.json({ rows: videos.data, managersEnabled, pinEnabled: !locks.error, managerRows: managersEnabled ? grouped.data : [], managers: managersEnabled ? (people.data || []).map(person=>({...person, protected: locked.has(person.id)})) : [], delivery, externalEnabled: marketingExternalEnabled(), profileLink: '/s/profile' }, { headers: { 'Cache-Control': 'no-store' } })
}
export async function POST(request: NextRequest) {
  if (!(await receiptAdmin(request))) return NextResponse.json({ error: '관리자로 다시 로그인해주세요.' }, { status: 401 })
  if (!sameOrigin(request)) return NextResponse.json({ error: '허용되지 않은 요청입니다.' }, { status: 403 })
  const db = marketingDb()
  if (!db) return NextResponse.json({ error: '마케팅 분석이 비활성화되어 있습니다.' }, { status: 503 })
  try {
    const body = await readBody(request)
    if (!body || typeof body !== 'object' || Array.isArray(body)) return NextResponse.json({ error: '영상 정보를 확인해주세요.' }, { status: 400 })
    const unlock = async (managerId: string | null, pin: unknown) => {
      try { await verifyManagerPin(db!, managerId, pin); return null }
      catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : '담당자 비밀번호를 확인해주세요.' }, { status: 403 }) }
    }
    if (body.action === 'manager_profile') {
      if (typeof body.managerId !== 'string' || !UUID.test(body.managerId)) return NextResponse.json({ error: '전체상품 링크의 담당자를 선택해주세요.' }, { status: 400 })
      const { data: manager, error: managerError } = await db.from('marketing_managers').select('id').eq('id', body.managerId).maybeSingle()
      if (managerError) return NextResponse.json({ error: '담당자 통계 설정을 먼저 적용해주세요.' }, { status: 503 })
      if (!manager) return NextResponse.json({ error: '등록된 담당자를 선택해주세요.' }, { status: 400 })
      const denied = await unlock(manager.id, body.managerPin); if (denied) return denied
      // One stable store-wide campaign per manager. Repeated/concurrent requests
      // must retain its tracking identity and must never resume a paused link.
      const code = 'manager-' + createHash('sha256').update('marketing-profile:' + manager.id).digest('hex').slice(0, 32)
      const { error: insertError } = await db.from('marketing_videos').upsert({ code, title: '담당자 전체상품 프로필', video_url: null, product_id: null, manager_id: manager.id }, { onConflict: 'code', ignoreDuplicates: true })
      if (insertError) throw new Error('save')
      const { data: campaign, error } = await db.from('marketing_videos').select('id,active,manager_id,product_id,video_url').eq('code', code).single()
      if (error || !campaign || campaign.manager_id !== manager.id || campaign.product_id || campaign.video_url) throw new Error('save')
      if (!campaign.active) return NextResponse.json({ error: '중지된 담당자 링크입니다. 통계 표에서 재개한 뒤 사용해주세요.' }, { status: 409 })
      return NextResponse.json({ id: campaign.id, link: '/s/' + code })
    }
    if (body.action === 'manager_set_pin' || body.action === 'manager_pin_change') {
      if (typeof body.id !== 'string' || !UUID.test(body.id)) return NextResponse.json({ error: '담당자를 확인해주세요.' }, { status: 400 })
      const { data: person, error: personError } = await db.from('marketing_managers').select('id').eq('id', body.id).maybeSingle()
      if (personError || !person) return NextResponse.json({ error: '담당자를 찾을 수 없습니다.' }, { status: 404 })
      let pinHash: string
      try { pinHash = hashManagerPin(body.newPin) } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : '비밀번호를 확인해주세요.' }, { status: 400 }) }
      if (body.action === 'manager_set_pin') {
        // Insert only. Neither admins nor a retried initial setup can overwrite a PIN.
        const { error } = await db.from('marketing_manager_security').insert({ manager_id: person.id, pin_hash: pinHash })
        if (error) return NextResponse.json({ error: error.code === '23505' ? '이미 보호된 담당자입니다. 기존 비밀번호로 변경해주세요.' : '비밀번호를 저장하지 못했습니다.' }, { status: error.code === '23505' ? 409 : 503 })
      } else {
        const { data: lock, error: lockError } = await db.from('marketing_manager_security').select('pin_hash').eq('manager_id', person.id).maybeSingle()
        if (lockError || !lock) return NextResponse.json({ error: '보호 설정을 확인해주세요.' }, { status: 400 })
        const denied = await unlock(person.id, body.managerPin); if (denied) return denied
        const { data, error } = await db.from('marketing_manager_security').update({ pin_hash: pinHash }).eq('manager_id', person.id).eq('pin_hash', lock.pin_hash).select('manager_id').maybeSingle()
        if (error || !data) return NextResponse.json({ error: '보호 설정이 변경되었습니다. 다시 확인해주세요.' }, { status: 409 })
      }
      return NextResponse.json({ ok: true })
    }
    if (body.action === 'manager_create' || body.action === 'manager_rename') {
      let name: string
      try { name = managerName(body.name) } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : '담당자 이름을 확인해주세요.' }, { status: 400 }) }
      if (body.action === 'manager_rename' && (typeof body.id !== 'string' || !UUID.test(body.id))) return NextResponse.json({ error: '담당자를 확인해주세요.' }, { status: 400 })
      if (body.action === 'manager_rename') { const denied = await unlock(body.id, body.managerPin); if (denied) return denied }
      let pinHash: string | undefined
      if (body.action === 'manager_create') { try { pinHash = hashManagerPin(body.newPin) } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : '비밀번호를 확인해주세요.' }, { status: 400 }) } }
      const result = body.action === 'manager_create'
        ? await db.rpc('marketing_manager_create', { p_name: name, p_hash: pinHash })
        : await db.from('marketing_managers').update({ name }).eq('id', body.id).select('id,name').maybeSingle()
      if (result.error) return NextResponse.json({ error: result.error.code === '23505' ? '이미 등록된 담당자 이름입니다.' : '담당자를 저장하지 못했습니다.' }, { status: result.error.code === '23505' ? 409 : 400 })
      if (!result.data) return NextResponse.json({ error: '담당자를 찾을 수 없습니다.' }, { status: 404 })
      return NextResponse.json({ manager: result.data })
    }
    if (body.action === 'toggle' && UUID.test(body.id) && typeof body.active === 'boolean') {
      const { data: existing, error: lookupError } = await db.from('marketing_videos').select('manager_id').eq('id', body.id).maybeSingle()
      if (lookupError || !existing) return NextResponse.json({ error: '영상을 찾을 수 없습니다.' }, { status: 404 })
      const denied = await unlock(existing.manager_id, body.managerPin); if (denied) return denied
      let query = db.from('marketing_videos').update({ active: body.active }).eq('id', body.id)
      query = existing.manager_id ? query.eq('manager_id', existing.manager_id) : query.is('manager_id', null)
      const { data, error } = await query.select('id').maybeSingle()
      if (error) throw new Error('save')
      if (!data) return NextResponse.json({ error: '관리 가능한 영상을 찾을 수 없습니다.' }, { status: 404 })
      return NextResponse.json({ ok: true })
    }
    if (!body || typeof body !== 'object' || Array.isArray(body) || ![undefined,'create','update'].includes(body.action)) return NextResponse.json({ error: '영상 정보를 확인해주세요.' }, { status: 400 })
    let draft
    try { draft = videoDraft(body) } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : '영상 정보를 확인해주세요.' }, { status: 400 }) }
    if (draft.productId) {
      if ([BRAND_REGISTRY_PRODUCT_ID,CATEGORY_REGISTRY_PRODUCT_ID,PRODUCT_META_REGISTRY_PRODUCT_ID].includes(draft.productId)) return NextResponse.json({ error: '공개 판매 상품을 선택해주세요.' }, { status: 400 })
      const { data: product, error: productError } = await db.from('products').select('id,specs').eq('id', draft.productId).maybeSingle()
      if (productError || !product || !splitSpecsAndDescription(product.specs || '').isVisible) return NextResponse.json({ error: '공개 판매 상품을 선택해주세요.' }, { status: 400 })
    }
    if (draft.managerId) {
      const { data: manager, error } = await db.from('marketing_managers').select('id').eq('id', draft.managerId).maybeSingle()
      if (error || !manager) return NextResponse.json({ error: '등록된 담당자를 선택해주세요.' }, { status: 400 })
    }
    const row = { title: draft.title, video_url: draft.videoUrl, product_id: draft.productId, ...(draft.managerId !== undefined ? { manager_id: draft.managerId } : {}) }
    if (body.action === 'update') {
      if (typeof body.id !== 'string' || !UUID.test(body.id)) return NextResponse.json({ error: '수정할 영상을 확인해주세요.' }, { status: 400 })
      const lookup = db.from('marketing_videos').select('code,manager_id').eq('id', body.id)
      const { data: existing, error: existingError } = await lookup.maybeSingle()
      if (existingError) throw new Error('save')
      if (!existing) return NextResponse.json({ error: '관리 가능한 영상을 찾을 수 없습니다.' }, { status: 404 })
      const denied = await unlock(existing.manager_id, body.managerPin); if (denied) return denied
      if (draft.managerId && draft.managerId !== existing.manager_id) { const targetDenied = await unlock(draft.managerId, body.targetPin); if (targetDenied) return targetDenied }
      if (existing?.code.startsWith('manager-')) return NextResponse.json({ error: '담당자 전체상품 링크는 담당자와 도착 화면을 변경할 수 없습니다. 다른 담당자는 별도 링크를 발급해주세요.' }, { status: 400 })
      let update = db.from('marketing_videos').update(row).eq('id', body.id)
      update = existing.manager_id ? update.eq('manager_id', existing.manager_id) : update.is('manager_id', null)
      const { data, error } = await update.select('id,code').maybeSingle()
      if (error) throw new Error('save')
      if (!data) return NextResponse.json({ error: '영상을 찾을 수 없습니다.' }, { status: 404 })
      return NextResponse.json({ id: data.id, link: '/s/' + data.code, updated: true })
    }
    const denied = await unlock(draft.managerId || null, body.managerPin); if (denied) return denied
    const { data, error } = await db.from('marketing_videos').insert({ ...row, code: randomBytes(12).toString('base64url') }).select('id,code').single()
    if (error) throw new Error('save')
    return NextResponse.json({ id: data.id, link: '/s/' + data.code })
  } catch { return NextResponse.json({ error: '저장하지 못했습니다.' }, { status: 400 }) }
}
