// Temporary diagnostic route, deployed only to a no-traffic candidate and never promoted.
// Reports the server's outgoing (egress) IP address as seen by public IP echo services. Uses no keys and sends no SMS.
import { createHash } from 'crypto'
import { NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'
const TOKEN_SHA256 = '40653aa7b191452767d69f82b9ff6bef8cd38a8c17202cb858b147dae5169b9f'

async function ask(url: string) {
  try {
    const r = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(8000) })
    return (await r.text()).trim().slice(0, 60)
  } catch (error) {
    return 'failed: ' + (error instanceof Error ? error.message : String(error)).slice(0, 80)
  }
}

export async function GET(request: Request) {
  const token = request.headers.get('x-probe-token') ?? ''
  if (createHash('sha256').update(token).digest('hex') !== TOKEN_SHA256) return NextResponse.json({ error: 'not found' }, { status: 404 })
  const services = ['https://api.ipify.org', 'https://ifconfig.me/ip', 'https://checkip.amazonaws.com']
  const out: Record<string, string> = {}
  for (const url of services) out[url] = await ask(url)
  return NextResponse.json({ at: new Date().toISOString(), egress: out })
}
