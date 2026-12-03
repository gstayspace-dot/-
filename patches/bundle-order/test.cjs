// Runs the real reorder route and bundle ordering against an in-memory database.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert/strict')
const source = process.argv[2]
const ts = require(path.join(source, 'node_modules/typescript'))
const crypto = require('crypto')

// ── In-memory Supabase ───────────────────────────────────────────────────────
const tables = { products: [] }
let failInsertAfter = Infinity, inserts = 0
function query(table) {
  const state = { filters: [], op: 'select', payload: null, cols: null, single: false }
  const rows = () => tables[table].filter(row => state.filters.every(f => f(row)))
  const pick = row => state.cols && state.cols !== '*' ? Object.fromEntries(state.cols.split(',').map(c => [c.trim(), row[c.trim()]])) : { ...row }
  const run = () => {
    if (state.op === 'insert') {
      inserts++
      if (inserts > failInsertAfter) return { data: null, error: { message: 'insert failed' } }
      for (const row of state.payload) {
        if (tables[table].some(r => r.id === row.id)) return { data: null, error: { code: '23505', message: 'duplicate' } }
        tables[table].push({ created_at: new Date().toISOString(), ...row })
      }
      return { data: state.cols ? state.payload.map(pick) : null, error: null }
    }
    if (state.op === 'update') { const hit = rows(); hit.forEach(r => Object.assign(r, state.payload)); return { data: state.cols ? hit.map(pick) : null, error: null } }
    if (state.op === 'delete') { const hit = new Set(rows()); tables[table] = tables[table].filter(r => !hit.has(r)); return { data: null, error: null } }
    const hit = rows().map(pick)
    if (state.single) return hit.length ? { data: hit[0], error: null } : { data: null, error: state.single === 'single' ? { code: 'PGRST116', message: 'none' } : null }
    return { data: hit, error: null }
  }
  const api = {
    select(cols) { state.cols = cols ?? '*'; return api },
    insert(payload) { state.op = 'insert'; state.payload = Array.isArray(payload) ? payload : [payload]; return api },
    update(payload) { state.op = 'update'; state.payload = payload; return api },
    upsert(payload) { const existing = tables[table].find(r => r.id === payload.id); if (existing) Object.assign(existing, payload); else tables[table].push(payload); return Promise.resolve({ error: null }) },
    delete() { state.op = 'delete'; return api },
    eq(col, val) { state.filters.push(r => r[col] === val); return api },
    neq(col, val) { state.filters.push(r => r[col] !== val); return api },
    is(col, val) { state.filters.push(r => (r[col] ?? null) === val); return api },
    in(col, vals) { state.filters.push(r => vals.includes(r[col])); return api },
    order() { return api }, limit() { return api }, range() { return api },
    maybeSingle() { state.single = 'maybe'; return Promise.resolve(run()) },
    single() { state.single = 'single'; return Promise.resolve(run()) },
    then(resolve, reject) { return Promise.resolve(run()).then(resolve, reject) },
  }
  return api
}
const fakeSupabase = { from: table => query(table) }

// ── Module loader ────────────────────────────────────────────────────────────
let isAdmin = true
const stubs = {
  'next/server': { NextResponse: { json: (body, init) => ({ status: init?.status ?? 200, body }) }, NextRequest: class {} },
  '@supabase/supabase-js': { createClient: () => fakeSupabase },
  '@/lib/receipt-admin-auth': { receiptAdmin: async () => isAdmin },
}
const cache = {}
function load(file) {
  if (cache[file]) return cache[file].exports
  const mod = cache[file] = { exports: {} }
  const out = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.React } }).outputText
  const localRequire = name => {
    if (stubs[name]) return stubs[name]
    let target
    if (name.startsWith('@/')) target = path.join(source, name.slice(2))
    else if (name.startsWith('.')) target = path.join(path.dirname(file), name)
    else return require(name)
    for (const ext of ['.ts', '.tsx', '/index.ts']) if (fs.existsSync(target + ext)) return load(target + ext)
    throw new Error('cannot resolve ' + name)
  }
  vm.runInNewContext(out, { exports: mod.exports, module: mod, require: localRequire, console, crypto, process, Buffer, URL, setTimeout, Promise, JSON, Date, Math, Number, String, Array, Object, Set, Map, Error, Boolean })
  return mod.exports
}
const db = load(path.join(source, 'lib/supabaseClient.ts'))

// ── Fixtures ─────────────────────────────────────────────────────────────────
assert.deepEqual = (a, b, m) => assert.equal(JSON.stringify(a), JSON.stringify(b), m) // values cross the vm realm
const order = load(path.join(source, 'lib/product-block-order.ts'))
const reorder = load(path.join(source, 'app/api/products/reorder/legacy.ts'))
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`.replace(/^00000000-/, 'aaaaaaaa-')
const ids = Array.from({ length: 10 }, (_, i) => id(i + 1)) // P1..P10
const P = n => ids[n - 1]
function reset(live = {}) {
  tables.products = ids.map((pid, i) => ({ id: pid, name: 'P' + (i + 1), sort_order: (i + 1) * 1000, is_live: !!live[i + 1], created_at: '2026-12-01T00:00:00Z', specs: '' }))
}
const names = (group) => tables.products.filter(r => r.id.startsWith('aaaaaaaa') && (group === undefined || (group === 'live' ? r.is_live : !r.is_live))).sort((a, b) => a.sort_order - b.sort_order).map(r => r.name).join(',')
const move = async (pid, targetIndex, group = 'general', position) => (await reorder.POST({ json: async () => ({ productId: pid, targetIndex, group, position }) })).body
async function setBundles(configs) {
  const registry = {}
  for (const [rep, variants, addons = []] of configs) registry[rep] = { brand: '', category: '', isVisible: true, purchaseConfig: { variants: variants.map(p => ({ productId: p, label: 'v' })), addons: addons.map(p => ({ productId: p, label: 'a' })) } }
  tables.products = tables.products.filter(r => r.id !== db.PRODUCT_META_REGISTRY_PRODUCT_ID)
  tables.products.push({ id: db.PRODUCT_META_REGISTRY_PRODUCT_ID, name: db.PRODUCT_META_REGISTRY_PRODUCT_NAME, specs: db.serializeProductMetaRegistry(registry), sort_order: 999997, is_live: false })
}
// readOrderedRows excludes registry ids and sorts; make the fake honour order()
const realQuery = fakeSupabase.from
fakeSupabase.from = table => { const q = realQuery(table); const origThen = q.then; let ordered = false; q.order = () => { ordered = true; return q }; q.then = (res, rej) => origThen((out) => { if (ordered && Array.isArray(out.data)) out.data.sort((a, b) => (a.sort_order ?? Infinity) - (b.sort_order ?? Infinity)); return out }).then(res, rej); return q }

;(async () => {
  // pure block selection
  const bundles = [{ id: P(3), variants: [{ productId: P(7) }, { productId: P(8) }], addons: [{ productId: P(9) }] }, { id: P(5), variants: [{ productId: P(3) }], addons: [] }]
  assert.deepEqual(order.bundleBlock(P(3), bundles), [P(3), P(7), P(8), P(9)])
  assert.deepEqual(order.bundleBlock(P(8), bundles), [P(3), P(7), P(8), P(9)], 'dragging an option moves its whole bundle')
  assert.deepEqual(order.bundleBlock(P(5), bundles), [P(5)], 'a representative linked inside another bundle is not swallowed')
  assert.deepEqual(order.bundleBlock(P(1), bundles), [P(1)])

  // unbundled product: unchanged single-move behaviour
  reset(); await setBundles([])
  let res = await move(P(1), 2); assert.equal(names(), 'P2,P3,P1,P4,P5,P6,P7,P8,P9,P10'); assert.equal(res.moved.length, 1)

  // bundle P3 + options P7,P8 (scattered) moved to the top: gathered right behind P3
  reset(); await setBundles([[P(3), [P(7), P(8)]]])
  res = await move(P(3), 0); assert.equal(names(), 'P3,P7,P8,P1,P2,P4,P5,P6,P9,P10'); assert.equal(res.moved.length, 3)
  // move the bundle down by typing position 6 (index 5): lands after the product that was 6th
  res = await move(P(3), 5, 'general', 'final'); assert.equal(names(), 'P1,P2,P4,P5,P6,P3,P7,P8,P9,P10', 'typed 6 puts the representative 6th')
  res = await move(P(3), 0); res = await move(P(3), 5); assert.equal(names(), 'P1,P2,P4,P3,P7,P8,P5,P6,P9,P10', 'drop keeps the block next to the drop target')
  // dragging an option product moves the whole bundle
  res = await move(P(8), 0); assert.equal(names(), 'P3,P7,P8,P1,P2,P4,P5,P6,P9,P10')
  // to the very end
  res = await move(P(3), 99, 'general', 'final'); assert.equal(names(), 'P1,P2,P4,P5,P6,P9,P10,P3,P7,P8')
  // add-ons keep variants-then-addons order
  reset(); await setBundles([[P(2), [P(9)], [P(4)]]])
  await move(P(2), 6, 'general', 'final'); assert.equal(names(), 'P1,P3,P5,P6,P7,P8,P2,P9,P4,P10')

  // live/general groups: only same-group members move, other group untouched
  reset({ 8: true, 9: true }); await setBundles([[P(3), [P(7), P(8)]]])
  const liveBefore = names('live')
  await move(P(3), 0, 'general'); assert.equal(names('general'), 'P3,P7,P1,P2,P4,P5,P6,P10'); assert.equal(names('live'), liveBefore)

  // tight gaps fall back to re-spacing every product without losing anyone
  reset(); tables.products.forEach((r, i) => { r.sort_order = i + 1 }); await setBundles([[P(3), [P(7), P(8)]]])
  await move(P(3), 0); assert.equal(names(), 'P3,P7,P8,P1,P2,P4,P5,P6,P9,P10')
  assert.equal(new Set(tables.products.filter(r => r.id.startsWith('aaaaaaaa')).map(r => r.sort_order)).size, 10)

  // dropping a bundle onto its own position changes nothing
  reset(); await setBundles([[P(3), [P(4), P(5)]]])
  res = await move(P(3), 2); assert.equal(names(), 'P1,P2,P3,P4,P5,P6,P7,P8,P9,P10'); assert.deepEqual(res.updates, [])

  console.log('BLOCK_ORDER_VERIFIED: block selection, single move unchanged, gather scattered options, move up/down/end, drag by option, variants-then-addons, live/general isolation, re-spacing fallback, no-op')
})().catch(error => { console.error(error); process.exit(1) })
