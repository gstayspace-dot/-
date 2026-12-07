// 1) The order lookup finds orders stored as digits only and as 010-1234-5678.
// 2) An unreachable KShot server makes sendSms fail within the time limit instead of hanging,
//    customer and administrator messages go out together, and a normal answer still works.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert/strict')
const source = path.resolve(process.argv[2])
const ts = require(path.join(source, 'node_modules/typescript'))
const tx = code => ts.transpileModule(code, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText

const page = fs.readFileSync(path.join(source, 'app/my-orders/page.tsx'), 'utf8')
const fn = page.match(/function phoneVariants[\s\S]*?\n}\n/)[0]
assert.match(page, /\.in\('customer_phone', phoneVariants\(q\)\)/)
assert.doesNotMatch(page, /export function phoneVariants/, 'a page file may only export the page')
const phoneVariants = vm.runInNewContext(tx(fn) + ';phoneVariants')
for (const [input, stored] of [['010-1234-5678', '01012345678'], ['010-1234-5678', '010-1234-5678'], ['01012345678', '010-1234-5678'], ['011-123-4567', '0111234567'], ['02-123-4567', '02-123-4567'], ['0212345678', '02-1234-5678']])
  assert.ok(phoneVariants(input).includes(stored), input + ' must find ' + stored)
assert.ok(!phoneVariants('010-1234-5678').includes('010-1234-5679'))

// Typing digits (or pasting any form) shows one hyphenated form; the button waits for a whole number.
const fmt = page.match(/function formatPhone[\s\S]*?\n}\n/)[0], done = page.match(/function phoneComplete[\s\S]*?\n}\n/)[0]
const { formatPhone, phoneComplete } = vm.runInNewContext(tx(fmt + done) + ';({ formatPhone, phoneComplete })')
const typed = s => { let v = ''; for (const ch of s) v = formatPhone(v + ch); return v }
for (const [input, shown] of [['01012345678', '010-1234-5678'], ['0111234567', '011-123-4567'], ['021234567', '02-123-4567'], ['0212345678', '02-1234-5678'], ['010123', '010-123'], ['0101234', '010-123-4']])
  assert.equal(typed(input), shown, 'typing ' + input)
assert.equal(formatPhone('010 1234 5678'), '010-1234-5678'); assert.equal(formatPhone('+82)010-1234-56789'), '820-1012-3456')
assert.equal(formatPhone('010-1234-56789'), '010-1234-5678', 'extra digits are dropped')
assert.ok(phoneComplete('010-1234-5678') && phoneComplete('02-123-4567') && phoneComplete('011-123-4567'))
assert.ok(!phoneComplete('010-123-4') && !phoneComplete('010-1234'))
assert.match(page, /inputMode="numeric"/)
assert.match(page, /disabled=\{searching \|\| !phoneComplete\(phone\)\}/)
for (const n of ['01012345678', '0111234567', '0212345678']) assert.ok(phoneVariants(formatPhone(n)).includes(n), 'typed number finds the digit-only order ' + n)

const smsCode = tx(fs.readFileSync(path.join(source, 'lib/sms.ts'), 'utf8'))
function loadSms(fetchImpl, timeoutMs) {
  const mod = { exports: {} }
  const code = timeoutMs ? smsCode.replace('KSHOT_TIMEOUT_MS = 8000', 'KSHOT_TIMEOUT_MS = ' + timeoutMs) : smsCode
  vm.runInNewContext(code, { module: mod, exports: mod.exports, require, process: { env: { KSHOT_API_KEY: 'k', KSHOT_TEST_MODE: 'N' } }, fetch: fetchImpl, FormData, URL, AbortSignal, setTimeout, Promise, console, Error, JSON, Number, String })
  return mod.exports
}
;(async () => {
  // AbortSignal.timeout timers do not keep a script alive (a server process is always alive).
  const keepAlive = setInterval(() => {}, 1000)
  // Unreachable server: the request only ends when aborted.
  let started = 0
  const hang = (url, init) => { started++; return new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(init.signal.reason))) }
  let sms = loadSms(hang, 300)
  let t0 = Date.now()
  await assert.rejects(sms.sendSms([{ to: '01012345678', text: 'a' }, { to: '01099998888', text: 'b' }]), /8초 안에|응답/)
  const took = Date.now() - t0
  assert.equal(started, 2, 'both messages are sent at the same time')
  assert.ok(took < 900, 'two unreachable messages must fail within one time limit (took ' + took + 'ms)')
  // Connection refused.
  sms = loadSms(async () => { throw new TypeError('fetch failed') })
  await assert.rejects(sms.sendSms([{ to: '01012345678', text: 'a' }]), /연결하지 못했습니다/)
  // Normal answer: sent, then the delivery check finds no failure.
  const calls = []
  sms = loadSms(async (url, init) => { calls.push([url, init.signal instanceof AbortSignal]); assert.equal(init.method, 'POST', 'KShot calls must be POST'); assert.equal(init.redirect, 'error'); assert.ok(init.body instanceof FormData); return new Response(url.includes('sms_list') ? JSON.stringify({ result_code: 508 }) : JSON.stringify({ result_code: 1, msg_id: 7 }), { status: 200 }) })
  const out = await sms.sendSms([{ to: '010-1234-5678', text: 'a' }])
  assert.equal(out.length, 1)
  assert.ok(calls.every(c => c[1]), 'every KShot call has a time limit')
  assert.ok(calls.some(c => c[0].includes('sms_list')), 'delivery is still verified')
  // KShot error codes are still reported.
  sms = loadSms(async () => new Response(JSON.stringify({ result_code: -109, message: '잔액부족' }), { status: 200 }))
  await assert.rejects(sms.sendSms([{ to: '01012345678', text: 'a' }]), /-109/)
  clearInterval(keepAlive)
  console.log('lookup-sms: all checks passed')
})().catch(e => { console.error(e); process.exit(1) })
