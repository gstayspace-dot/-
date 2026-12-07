// Runs the real admin product search (app/api/products/legacy.ts) against an in-memory product table:
// each match must carry its position in the whole list, and the admin page must allow moving while searching.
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

// 1,203 general products (more than one 500-row search batch) and 2 live ones.
const uuid = n => `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`
for (let i = 1; i <= 1203; i++) {
  const name = i % 400 === 0 ? `쉬젤 팬 ${i}` : `상품 ${i}`
  tables.products.push({ id: uuid(i), created_at: '2026-12-01T00:00:00Z', sort_order: i * 10, ...db.productBodyToRow({ name, imageUrl: '', brand: '브랜드', category: '주방', isVisible: true, originalPrice: 1000, livePrice: 900, quantity: 1, specs: '' }), is_live: false })
}
for (let i = 1; i <= 2; i++) tables.products.push({ id: uuid(5000 + i), created_at: '2026-12-01T00:00:00Z', sort_order: i, ...db.productBodyToRow({ name: `쉬젤 라이브 ${i}`, imageUrl: '', brand: '브랜드', category: '주방', isVisible: true, originalPrice: 1000, livePrice: 900, quantity: 1, specs: '' }), is_live: true })

;(async () => {
  const get = async q => (await legacy.GET(new Request(`https://x.test/api/products?includeHidden=true&listOnly=true&paged=true&group=general&limit=30&offset=0&q=${encodeURIComponent(q)}`))).body
  const result = await get('쉬젤')
  assert.equal(result.total, 3, 'three general matches')
  assert.equal(result.groupTotal, 1203, 'whole general list length')
  assert.equal(JSON.stringify(result.products.map(p => [p.name, p.listPosition])), JSON.stringify( [['쉬젤 팬 400', 400], ['쉬젤 팬 800', 800], ['쉬젤 팬 1200', 1200]]))
  // Unsearched pages keep their old shape (no listPosition needed there).
  const page = (await legacy.GET(new Request('https://x.test/api/products?includeHidden=true&listOnly=true&paged=true&group=general&limit=30&offset=0'))).body
  assert.equal(page.total, 1203); assert.equal(page.products[0].name, '상품 1')

  const ui = fs.readFileSync(path.join(source, 'app/admin/products/LegacyProductsPage.tsx'), 'utf8')
  assert.ok(ui.includes('const canMoveOrder = (!searchQuery || (!!listPosition && groupTotal > 0))'), 'move allowed while searching')
  assert.ok(ui.includes('const orderPosition = searchQuery && listPosition ? listPosition :'), 'whole-list number shown while searching')
  assert.ok(ui.includes('const moveTotal = searchQuery ? groupTotal : productTotal'), 'range checked against the whole list')
  assert.ok(ui.includes('offset: searchQuery ? productCurrentOffset : targetOffset'), 'search results stay after a move')
  assert.ok(!/canMoveOrder = !searchQuery/.test(ui))
  console.log('search-move: whole-list positions while searching verified')
})().catch(error => { console.error(error); process.exit(1) })
