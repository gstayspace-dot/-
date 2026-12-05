// Runs the real admin order list route (legacy GET) with the real item and receipt loaders against an
// in-memory database that answers every query after a fixed delay, then checks that every order, item and
// receipt comes back exactly as stored, and that the number of sequential round trips stays small.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert/strict')
const source = path.resolve(process.argv[2])
const ts = require(path.join(source, 'node_modules/typescript'))
const LATENCY = 20

let db, queries, inFlight, peak
function builder(table) {
  const s = { filters: [], orders: [], range: null, count: false, single: false }
  const api = {
    select(_cols, opts) { if (opts && opts.count) s.count = true; return api },
    lte(c, v) { s.filters.push(r => r[c] <= v); return api },
    eq(c, v) { s.filters.push(r => r[c] === v); return api },
    neq(c, v) { s.filters.push(r => r[c] !== v); return api },
    in(c, vs) { const set = new Set(vs); s.filters.push(r => set.has(r[c])); return api },
    order(c, o) { s.orders.push([c, o && o.ascending === false ? -1 : 1]); return api },
    range(a, b) { s.range = [a, b]; return api },
    limit(n) { s.range = [0, n - 1]; return api },
    maybeSingle() { s.single = true; return api },
    then(ok, fail) {
      queries.push(table); inFlight++; peak = Math.max(peak, inFlight)
      return new Promise(r => setTimeout(r, LATENCY)).then(() => {
        inFlight--
        let rows = db[table].filter(r => s.filters.every(f => f(r)))
        const total = rows.length
        rows = rows.slice().sort((a, b) => { for (const [c, d] of s.orders) { if (a[c] < b[c]) return -d; if (a[c] > b[c]) return d } return 0 })
        if (s.range) rows = rows.slice(s.range[0], s.range[1] + 1)
        if (db.onRead) db.onRead(table)
        return s.single ? { data: rows[0] ?? null, error: null } : { data: rows.map(r => ({ ...r })), error: null, count: s.count ? total : null }
      }).then(ok, fail)
    },
  }
  return api
}
const fakeSupabase = { createClient: () => ({ from: builder, channel: () => ({}) }) }
const NextResponse = { json: (body, init) => ({ status: (init && init.status) || 200, body }) }

const cache = new Map()
function load(file) {
  if (cache.has(file)) return cache.get(file).exports
  const mod = { exports: {} }; cache.set(file, mod)
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText
  const real = new Set(['lib/supabaseClient.ts', 'lib/cash-receipt.ts', 'lib/receipt-db.ts'])
  const req = id => {
    if (id === '@supabase/supabase-js') return fakeSupabase
    if (id === 'next/server') return { NextResponse }
    if (id.startsWith('node:') || id === 'crypto') return require(id)
    const rel = id.startsWith('@/') ? id.slice(2) : path.relative(source, path.resolve(path.dirname(file), id)).split(path.sep).join('/')
    if (rel === 'lib/receipt-admin-auth') return { receiptAdmin: async () => true }
    if (real.has(rel + '.ts')) return load(path.join(source, rel + '.ts'))
    return new Proxy({}, { get: (_, k) => k === '__esModule' ? false : () => { throw new Error('unexpected call ' + rel + '.' + String(k)) } })
  }
  vm.runInNewContext(code, { module: mod, exports: mod.exports, require: req, process: { env: { NEXT_PUBLIC_SUPABASE_URL: 'https://x.supabase.co', NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'service' } }, console, setTimeout, Promise, Map, Set, Date, URL, JSON, Buffer, TextEncoder })
  return mod.exports
}
const legacy = load(path.join(source, 'app/api/admin/orders/legacy.ts'))

const id = (p, n) => p + String(n).padStart(8, '0') + '-0000-4000-8000-000000000000'
function dataset(nOrders) {
  const orders = [], items = [], receipts = []
  for (let i = 0; i < nOrders; i++) {
    // Several orders share a timestamp so the id tie-break matters.
    const created = new Date(Date.UTC(2026, 5, 1) + Math.floor(i / 3) * 3600e3).toISOString()
    orders.push({ id: id('a', (i * 7919) % 100000000), created_at: created, customer_name: 'n' + i, customer_request: '', status: '주문접수', deleted_at: null })
    for (let k = 0; k < (i % 4) + 1; k++) items.push({ id: id('b', i * 10 + k), order_id: orders[i].id, product_id: 'p', product_name: 'x', price: 1000, quantity: 1 })
    if (i % 25 === 0) receipts.push({ order_id: orders[i].id, requested: true, purpose: 'income', identifier_masked: '010****12', status: 'issued', approval_number: 'A' + i, amount: 1000, issued_at: created, receipt_url: null, error_code: null })
  }
  receipts.push({ order_id: 'not-an-order', requested: true, status: 'issued' })
  return { orders, order_items: items, order_cash_receipts: receipts }
}
function expected(d) {
  const sorted = d.orders.slice().sort((a, b) => a.created_at > b.created_at ? -1 : a.created_at < b.created_at ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  return sorted.map(o => {
    const r = d.order_cash_receipts.find(x => x.order_id === o.id)
    return { ...o, items: d.order_items.filter(x => x.order_id === o.id).sort((a, b) => a.id < b.id ? -1 : 1), cash_receipt: r ? (({ order_id, ...rest }) => ({ order_id, ...rest }))(r) : null }
  })
}
async function run(d, onRead) {
  db = { ...d, onRead }; queries = []; inFlight = 0; peak = 0
  const t0 = Date.now()
  const res = await legacy.GET({ headers: new Map(), url: 'https://x/api/admin/orders', nextUrl: new URL('https://x/api/admin/orders') })
  return { res, ms: Date.now() - t0, queries: queries.slice(), peak }
}
const canon = list => JSON.parse(JSON.stringify(list)).map(o => ({ ...o, items: o.items.map(x => ({ ...x })), cash_receipt: o.cash_receipt ? Object.fromEntries(Object.entries(o.cash_receipt).sort()) : null }))

;(async () => {
  for (const n of [0, 1, 499, 500, 501, 1000, 1537, 2600]) {
    const d = dataset(n)
    const { res, ms, queries: q, peak: p } = await run(d)
    assert.equal(res.status, 200, 'status for ' + n)
    assert.equal(res.body.receiptWarning, '')
    assert.deepEqual(canon(res.body.orders), canon(expected(d)), 'every order, item and receipt for ' + n)
    const rounds = Math.round(ms / LATENCY)
    console.log(`orders=${n} queries=${q.length} receipts-queries=${q.filter(x => x === 'order_cash_receipts').length} peak-parallel=${p} ~sequential-rounds=${rounds}`)
    if (n === 1537) assert.ok(rounds <= 8, 'admin order list must need few sequential round trips (got ' + rounds + ')')
  }
  // Orders added while pages are being read (count understates the rows) are still all returned.
  const d = dataset(1200); let added = false
  const extra = Array.from({ length: 700 }, (_, i) => ({ id: id('c', i), created_at: '2020-01-01T00:00:00.000Z', customer_name: 'old' + i, customer_request: '', status: '주문접수', deleted_at: null }))
  const r = await run(d, table => { if (table === 'orders' && !added) { added = true; d.orders.push(...extra); db.orders = d.orders } })
  assert.equal(r.res.body.orders.length, 1900, 'rows beyond the first count are read page by page')
  assert.deepEqual(canon(r.res.body.orders), canon(expected(d)))
  console.log('orders-speed: all checks passed')
})().catch(e => { console.error(e); process.exit(1) })
