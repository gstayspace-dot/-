import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { opaque } from './server'
export function hashManagerPin(pin: unknown) {
  if (typeof pin !== 'string' || !/^\d{4}$/.test(pin)) throw new Error('담당자 비밀번호는 숫자 4자리로 입력해주세요.')
  const salt = randomBytes(16).toString('hex')
  return 'scrypt$' + salt + '$' + scryptSync(opaque('manager-pin:' + pin), salt, 64).toString('hex')
}
export async function verifyManagerPin(db: SupabaseClient, managerId: string | null, pin: unknown) {
  if (!managerId) return true
  const { data, error } = await db.from('marketing_manager_security').select('pin_hash').eq('manager_id', managerId).maybeSingle()
  // Fail closed if protection settings are unavailable; never bypass for super admin.
  if (error) throw new Error('담당자 보호 설정을 확인할 수 없습니다. 잠시 후 다시 시도해주세요.')
  if (!data) return true // Preserve legacy managers until their initial PIN is set.
  if (typeof pin !== 'string' || !/^\d{4}$/.test(pin)) throw new Error('이 담당자의 4자리 비밀번호를 입력해주세요.')
  const attempt = await db.rpc('marketing_pin_attempt', { p_manager: managerId })
  if (attempt.error || attempt.data !== true) throw new Error('비밀번호 확인 횟수를 초과했습니다. 15분 후 다시 시도해주세요.')
  const [scheme,salt,digest,extra] = String(data.pin_hash).split('$')
  if (scheme !== 'scrypt' || extra || !/^[a-f0-9]{32}$/.test(salt || '') || !/^[a-f0-9]{128}$/.test(digest || '')) throw new Error('담당자 보호 설정을 확인해주세요.')
  if (!timingSafeEqual(scryptSync(opaque('manager-pin:' + pin), salt, 64), Buffer.from(digest,'hex'))) throw new Error('담당자 비밀번호가 올바르지 않습니다.')
  const reset = await db.from('marketing_manager_security').update({ attempts: 0, blocked_until: null }).eq('manager_id', managerId)
  if (reset.error) throw new Error('담당자 비밀번호 확인을 완료하지 못했습니다.')
  return true
}
