// Admin database reads must never come from the Next.js fetch cache.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert/strict')
const source = process.argv[2]
const ts = require(path.join(source, 'node_modules/typescript'))
const code = ts.transpileModule(fs.readFileSync(path.join(source, 'lib/receipt-db.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText
// Node 20 has no WebSocket; the client only needs the class to exist (realtime is not used here).
globalThis.WebSocket ??= class {}
const { createClient } = require(path.join(source, 'node_modules/@supabase/supabase-js'))
const calls = []
const fakeFetch = async (input, init) => { calls.push({ url: String(input), init }); return new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } }) }
const mod = { exports: {} }
vm.runInNewContext(code, { module: mod, exports: mod.exports, require: name => { assert.equal(name, '@supabase/supabase-js'); return { createClient } }, process: { env: { SUPABASE_SERVICE_ROLE_KEY: 'test-key', NEXT_PUBLIC_SUPABASE_URL: 'https://example.test' } }, fetch: fakeFetch })
;(async () => {
  const db = mod.exports.receiptDb()
  assert.equal(db, mod.exports.receiptDb(), 'one shared client')
  const { error } = await db.from('products').select('id').ilike('name', '%a%')
  assert.equal(error, null)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].init.cache, 'no-store', 'search reads are always fresh')
  assert.equal(new Headers(calls[0].init.headers).get('apikey'), 'test-key', 'request headers kept')
  assert.equal(calls[0].init.method, 'GET')
  console.log('fresh-search ok')
})().catch(error => { console.error(error); process.exit(1) })
