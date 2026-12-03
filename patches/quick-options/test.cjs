// Runs the real quick-options route and the real product registry code against an in-memory database.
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
const quick = load(path.join(source, 'lib/quick-options.ts'))
const route = load(path.join(source, 'app/api/products/[id]/quick-options/route.ts'))

// ── Fixtures ─────────────────────────────────────────────────────────────────
const REP = '11111111-2222-4333-8444-555555555555', SUPPLIER = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee'
tables.products.push({ id: REP, created_at: '2026-12-01T00:00:00Z', sort_order: 5000, supplier_id: SUPPLIER, ...db.productBodyToRow({ name: '보겐 도마', imageUrl: 'https://img.example/board.jpg', brand: '보겐', category: '주방', isVisible: true, originalPrice: 30000, livePrice: 20000, quantity: 10, specs: '원목' }) })
const call = async (body, id = REP) => route.PUT({ json: async () => body }, { params: { id } })
const registry = () => db.parseProductMetaRegistry(tables.products.find(r => r.id === db.PRODUCT_META_REGISTRY_PRODUCT_ID)?.specs)
const config = () => registry()[REP]?.purchaseConfig ?? { variants: [], addons: [] }
const version = () => JSON.stringify(config())
const product = id => db.rowToProduct(tables.products.find(r => r.id === id))

;(async () => {
  // validation
  assert.equal(quick.quickOptionRowsError([{ kind: 'variants', label: '', livePrice: '1', quantity: '1' }]).includes('이름'), true)
  assert.equal(quick.quickOptionRowsError([{ kind: 'variants', label: 'A', livePrice: '-1', quantity: '1' }]).includes('판매가'), true)
  assert.equal(quick.quickOptionRowsError([{ kind: 'variants', label: 'A', livePrice: '1', quantity: '1.5' }]).includes('재고'), true)
  assert.equal(quick.quickOptionRowsError([{ kind: 'variants', label: 'A', livePrice: '1', quantity: '1' }, { kind: 'variants', label: 'A', livePrice: '2', quantity: '1' }]).includes('두 번'), true)
  assert.equal(quick.quickOptionRowsError([{ kind: 'variants', label: 'A', livePrice: '1', quantity: '1' }, { kind: 'addons', label: 'A', livePrice: '2', quantity: '1' }]), '')

  // auth
  isAdmin = false
  assert.equal((await call({ version: version(), rows: [] })).status, 401)
  isAdmin = true

  // create from a fresh representative (the new-product flow sends the empty version)
  let res = await call(quick.toQuickOptionPayload([
    { key: '1', kind: 'variants', label: '화이트', livePrice: '19000', quantity: '5' },
    { key: '2', kind: 'variants', label: '블랙', livePrice: '21000', quantity: '0' },
    { key: '3', kind: 'addons', label: '거치대', livePrice: '35000', quantity: '3' },
  ], JSON.stringify({ variants: [], addons: [] }), '색상'))
  assert.equal(res.status, 200, JSON.stringify(res.body)); assert.equal(res.body.created, 3)
  let c = config()
  assert.equal(c.optionLabel, '색상'); assert.deepEqual(c.variants.map(v => v.label), ['화이트', '블랙']); assert.deepEqual(c.addons.map(v => v.label), ['거치대'])
  assert.ok([...c.variants, ...c.addons].every(v => v.created === true))
  const white = product(c.variants[0].productId), stand = product(c.addons[0].productId)
  assert.equal(white.name, '보겐 도마 / 화이트'); assert.equal(white.livePrice, 19000); assert.equal(white.quantity, 5)
  assert.equal(white.supplierId, SUPPLIER); assert.equal(white.imageUrl, 'https://img.example/board.jpg'); assert.equal(white.brand, '보겐'); assert.equal(white.category, '주방'); assert.equal(white.isVisible, true)
  assert.equal(white.originalPrice, 30000); assert.equal(stand.originalPrice, 35000, 'original price never below sale price')
  assert.equal(tables.products.find(r => r.id === white.id).sort_order, 5001)

  // linked products stay out of the storefront list (existing purchaseGroups logic)
  const groups = await load(path.join(source, 'lib/purchase-config-server.ts')).purchaseGroups()
  assert.ok(groups.members.has(white.id) && groups.members.has(stand.id) && !groups.members.has(REP))

  // stale version is refused and creates nothing
  const before = tables.products.length
  res = await call(quick.toQuickOptionPayload([{ key: 'x', kind: 'variants', label: '레드', livePrice: '1', quantity: '1' }], JSON.stringify({ variants: [], addons: [] })))
  assert.equal(res.status, 409); assert.equal(tables.products.length, before)

  // rows from another product cannot be smuggled in
  res = await call({ version: version(), rows: [{ kind: 'variants', productId: '99999999-2222-4333-8444-555555555555', label: '남의 상품', livePrice: 1, quantity: 1 }] })
  assert.equal(res.status, 409)

  // edit price/stock/label, reorder, add one, remove one
  const rows = [
    { key: 'b', kind: 'variants', productId: c.variants[1].productId, created: true, label: '블랙 매트', livePrice: '22000', quantity: '7' },
    { key: 'w', kind: 'variants', productId: c.variants[0].productId, created: true, label: '화이트', livePrice: '19000', quantity: '4' },
    { key: 'n', kind: 'variants', label: '그레이', livePrice: '20000', quantity: '2' },
  ]
  res = await call(quick.toQuickOptionPayload(rows, version(), '색상'))
  assert.equal(res.status, 200, JSON.stringify(res.body)); assert.equal(res.body.created, 1); assert.equal(res.body.hidden, 1)
  c = config()
  assert.deepEqual(c.variants.map(v => v.label), ['블랙 매트', '화이트', '그레이']); assert.equal(c.addons.length, 0)
  const black = product(c.variants[0].productId)
  assert.equal(black.name, '보겐 도마 / 블랙 매트'); assert.equal(black.livePrice, 22000); assert.equal(black.quantity, 7)
  assert.equal(product(white.id).quantity, 4)
  // removed auto-created option is hidden, not deleted (order history keeps its product)
  const removedStand = product(stand.id)
  assert.equal(removedStand.isVisible, false); assert.equal(registry()[stand.id].isVisible, false)

  // a separately registered product linked through the old editor is never renamed or hidden
  const OTHER = '22222222-2222-4333-8444-555555555555'
  tables.products.push({ id: OTHER, created_at: '2026-12-01T00:00:00Z', sort_order: 9000, supplier_id: SUPPLIER, ...db.productBodyToRow({ name: '기존 단독상품', imageUrl: '', isVisible: true, originalPrice: 10000, livePrice: 9000, quantity: 3, specs: '' }) })
  const linked = { ...config(), addons: [{ productId: OTHER, label: '기존 연결' }] }
  assert.equal(await db.savePurchaseConfig(REP, linked, version()), null)
  res = await call({ version: version(), rows: [...config().variants.map(v => ({ kind: 'variants', productId: v.productId, label: v.label, livePrice: product(v.productId).livePrice, quantity: product(v.productId).quantity })), { kind: 'addons', productId: OTHER, label: '새 표시명', livePrice: 8500, quantity: 3 }] })
  assert.equal(res.status, 200, JSON.stringify(res.body))
  assert.equal(product(OTHER).name, '기존 단독상품'); assert.equal(product(OTHER).livePrice, 8500); assert.equal(config().addons[0].label, '새 표시명'); assert.equal(config().addons[0].created, undefined)
  res = await call({ version: version(), rows: config().variants.map(v => ({ kind: 'variants', productId: v.productId, label: v.label, livePrice: product(v.productId).livePrice, quantity: product(v.productId).quantity })) })
  assert.equal(res.status, 200); assert.equal(product(OTHER).isVisible, true, 'unlinked existing product stays visible')

  // a failure while creating rolls back the products made in that request
  const count = tables.products.length, savedVersion = version()
  failInsertAfter = inserts + 1
  res = await call({ version: savedVersion, rows: [{ kind: 'addons', label: '실패1', livePrice: 1, quantity: 1 }, { kind: 'addons', label: '실패2', livePrice: 1, quantity: 1 }] })
  failInsertAfter = Infinity
  assert.equal(res.status, 500); assert.equal(tables.products.length, count); assert.equal(version(), savedVersion)

  // the existing configuration editor still accepts configs that carry the created flag
  stubs['@/lib/receipt-db'] = { receiptDb: () => fakeSupabase }
  const cfgRoute = load(path.join(source, 'app/api/products/[id]/configuration/route.ts'))
  const put = await cfgRoute.PUT({ json: async () => ({ config: config(), version: version() }) }, { params: { id: REP } })
  assert.equal(put.status, 200, JSON.stringify(put.body))

  console.log('QUICK_OPTIONS_VERIFIED: validation, admin-only, create with supplier/image/brand inheritance, storefront grouping, stale/foreign refusal, edit/reorder/add/hide, existing linked product untouched, rollback on failure, legacy editor compatibility')
})().catch(error => { console.error(error); process.exit(1) })
