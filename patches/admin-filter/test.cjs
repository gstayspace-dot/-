// Admin brand/category filters run over the whole product list, so matches show from page 1.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert/strict'), crypto = require('crypto')
const source = process.argv[2]
const ts = require(path.join(source, 'node_modules/typescript'))

const tables = { products: [] }
function query(table) {
  const state = { filters: [], orders: [], range: null }
  const run = () => {
    let rows = tables[table].filter(r => state.filters.every(f => f(r)))
    rows = rows.slice().sort((a, b) => {
      for (const [col, asc] of state.orders) {
        const x = a[col] ?? null, y = b[col] ?? null
        if (x === y) continue
        if (x === null) return 1
        if (y === null) return -1
        return (x < y ? -1 : 1) * (asc ? 1 : -1)
      }
      return 0
    })
    const count = rows.length
    if (state.range) rows = rows.slice(state.range[0], state.range[1] + 1)
    return { data: rows.map(r => ({ ...r })), error: null, count }
  }
  const api = {
    select() { return api },
    eq(col, val) { state.filters.push(r => r[col] === val); return api },
    neq(col, val) { state.filters.push(r => r[col] !== val); return api },
    in(col, vals) { state.filters.push(r => vals.includes(r[col])); return api },
    order(col, opts) { state.orders.push([col, opts?.ascending !== false]); return api },
    range(from, to) { state.range = [from, to]; return api },
    limit() { return api },
    maybeSingle() { const r = run(); return Promise.resolve({ data: r.data[0] ?? null, error: null }) },
    then(resolve, reject) { return Promise.resolve(run()).then(resolve, reject) },
  }
  return api
}
const fakeSupabase = { from: table => query(table) }
const stubs = {
  'next/server': { NextResponse: { json: (body, init) => ({ status: init?.status ?? 200, body, headers: { set() {} } }) } },
  'next/headers': { cookies: () => ({ get: () => ({ value: 'token' }) }) },
  '@/lib/admin-session': { verifyAdminSession: async () => true },
  '@supabase/supabase-js': { createClient: () => fakeSupabase },
  'server-only': {},
}
const globals = Object.fromEntries(Object.getOwnPropertyNames(globalThis).map(key => [key, globalThis[key]]))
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
  vm.runInNewContext(out, { ...globals, exports: mod.exports, module: mod, require: localRequire, crypto })
  return mod.exports
}
const db = load(path.join(source, 'lib/supabaseClient.ts'))
const legacy = load(path.join(source, 'app/api/products/legacy.ts'))
// 1,203 general products (more than one 500-row scan batch) and 2 live ones.
const uuid = n => `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`
for (let i = 1; i <= 1203; i++) {
  const name = i % 1000 === 0 ? `쉬젤 팬 ${i}` : `상품 ${i}`
  tables.products.push({ id: uuid(i), created_at: '2026-12-01T00:00:00Z', sort_order: i * 10, ...db.productBodyToRow({ name, imageUrl: '', brand: '', category: '', isVisible: true, originalPrice: 1000, livePrice: 900, quantity: 1, specs: '' }), is_live: false })
}
for (let i = 1; i <= 2; i++) tables.products.push({ id: uuid(5000 + i), created_at: '2026-12-01T00:00:00Z', sort_order: i, ...db.productBodyToRow({ name: `쉬젤 라이브 ${i}`, imageUrl: '', brand: '', category: '', isVisible: true, originalPrice: 1000, livePrice: 900, quantity: 1, specs: '' }), is_live: true })
// Brand and category live in the product meta registry (the admin list reads them from there).
const meta = {}
for (const row of tables.products) { const n = Number(row.id.slice(-12)); if (n < 5000) meta[row.id] = { brand: n % 250 === 0 ? '쉬젤' : '브랜드', category: n % 500 === 0 ? '냄비류' : '주방' } }
tables.products.push({ id: db.PRODUCT_META_REGISTRY_PRODUCT_ID, name: db.PRODUCT_META_REGISTRY_PRODUCT_NAME, specs: db.PRODUCT_META_REGISTRY_PREFIX + JSON.stringify(meta), sort_order: 999997, is_live: false, created_at: '2026-01-01T00:00:00Z' })
;(async () => {
  const get = async query => (await legacy.GET(new Request(`https://x.test/api/products?includeHidden=true&listOnly=true&paged=true&group=general&limit=30&offset=0&${query}`))).body
  const byBrand = await get('q=&brand=' + encodeURIComponent('쉬젤') + '&category=')
  assert.equal(byBrand.total, 4, 'brand matches across the whole list')
  assert.equal(JSON.stringify(byBrand.products.map(p => p.listPosition)), JSON.stringify([250, 500, 750, 1000]), 'deep matches are on page 1')
  const both = await get('q=&brand=' + encodeURIComponent('쉬젤') + '&category=' + encodeURIComponent('냄비류'))
  assert.equal(JSON.stringify(both.products.map(p => p.listPosition)), JSON.stringify([500, 1000]))
  const withSearch = await get('q=' + encodeURIComponent('쉬젤 팬') + '&brand=' + encodeURIComponent('쉬젤') + '&category=')
  assert.equal(JSON.stringify(withSearch.products.map(p => p.listPosition)), JSON.stringify([1000]), 'search and brand together')
  const plain = await get('q=&brand=&category=')
  assert.equal(plain.total, 1203); assert.equal(plain.products[0].name, '상품 1'); assert.equal(plain.products.length, 30)
  const ui = fs.readFileSync(path.join(source, 'app/admin/products/LegacyProductsPage.tsx'), 'utf8')
  assert.ok(ui.includes('brand: brandFilter,') && ui.includes('category: categoryFilter,'), 'filters are sent to the server')
  assert.ok(/\}, \[productGroup, searchQuery, brandFilter, categoryFilter(, supplierFilter)?\]\)/.test(ui), 'changing a filter reloads from page 1')
  console.log('admin-filter: brand/category filters cover the whole list from page 1')
})().catch(error => { console.error(error); process.exit(1) })
