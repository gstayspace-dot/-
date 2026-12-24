// Admin order search lists every saved choice of a matched representative.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert/strict')
const source = process.argv[2]
const ts = require(path.join(source, 'node_modules/typescript'))
const read = rel => fs.readFileSync(path.join(source, rel), 'utf8')
const compile = rel => ts.transpileModule(read(rel), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText
function load(rel, requireFake) { const mod = { exports: {} }; vm.runInNewContext(compile(rel), { module: mod, exports: mod.exports, require: requireFake, URL, console }); return mod.exports }
const { orderProductRows } = load('lib/order-product-rows.ts')
const ids = (matched, registry) => orderProductRows(matched, registry).map(row => row.id + (row.representative ? '*' : '')).join(',')
const cfg = (variants, addons = []) => ({ purchaseConfig: { variants: variants.map(productId => ({ productId, label: productId + ' label' })), addons: addons.map(productId => ({ productId, label: '' })) } })
const poke = { rep: cfg(['four', 'two']) }
assert.equal(ids(['rep', 'four', 'two'], poke), 'four,two,rep*', 'the owner case: 4인 and 2인 in the saved order')
assert.equal(ids(['two', 'rep'], poke), 'four,two,rep*', 'any match order; the missing choice is added')
assert.equal(ids(['rep'], poke), 'four,two,rep*')
assert.equal(ids(['two'], poke), 'two', 'a specific option search stays specific')
assert.equal(ids(['x', 'rep', 'y'], poke), 'x,four,two,rep*,y')
assert.equal(ids(['self'], { self: cfg(['self', 'b'], ['lid']) }), 'self,b,lid', 'a representative that is its own choice appears once')
assert.equal(ids(['main'], { main: cfg([], ['lid']) }), 'main*,lid', 'add-ons only: the main product comes first')
assert.equal(ids(['a', 'b'], {}), 'a,b')
assert.equal(orderProductRows(['rep'], poke)[1].label, 'two label')

// The API itself with a fake database: paging counts matches, not the added choices.
const table = [['rep', '대표 포케볼'], ['four', '4인'], ['two', '2인'], ['z', '포케볼 접시']].map(([id, name]) => ({ id, name, live_price: 1, supplier_id: null, specs: '' }))
const makeDb = failExtra => ({ from: () => { const state = {}; const q = {
  select: () => q, neq: () => q, ilike: () => q, order: () => q,
  eq: () => q, maybeSingle: async () => ({ data: { specs: 'registry' }, error: null }),
  range: async (from, to) => { const all = table.filter(p => p.name.includes('포케볼')); return { data: all.slice(from, to + 1), error: null, count: 25 } },
  in: async (_, list) => failExtra ? { data: null, error: {} } : { data: table.filter(p => list.includes(p.id)), error: null },
}; return q } })
async function call(url, { admin = true, failExtra = false } = {}) {
  const route = load('app/api/admin/order-products/route.ts', name => ({
    '@/lib/receipt-admin-auth': { receiptAdmin: async () => admin },
    'next/server': { NextResponse: { json: (body, init) => ({ body, status: init?.status ?? 200 }) } },
    '@/lib/receipt-db': { receiptDb: () => makeDb(failExtra) },
    '@/lib/order-product-rows': { orderProductRows },
    '@/lib/supabaseClient': { BRAND_REGISTRY_PRODUCT_ID: 'b', CATEGORY_REGISTRY_PRODUCT_ID: 'c', PRODUCT_META_REGISTRY_PRODUCT_ID: 'm', parseProductMetaRegistry: () => ({ rep: cfg(['four', 'gone', 'two']) }), splitSpecsAndDescription: () => ({ isVisible: true }) },
  })[name])
  return route.GET({ nextUrl: new URL(url, 'https://x.test') })
}
(async () => {
  const found = await call('/?q=' + encodeURIComponent('포케볼'))
  assert.equal(found.body.products.map(p => p.id).join(','), 'four,two,rep,z', 'choices listed; a deleted choice is skipped')
  assert.equal(found.body.nextOffset, 2); assert.equal(found.body.hasMore, true)
  assert.equal(found.body.products[2].representative, true)
  assert.equal((await call('/?q=a', { admin: false })).status, 401)
  assert.equal((await call('/?q=a', { failExtra: true })).status, 500, 'never silently drops a choice')
  assert.equal((await call('/?q=')).body.products.length, 0)
  const entry = read('app/admin/orders/OrderEntry.tsx')
  assert.ok(entry.includes('data-order-result-count') && entry.includes('대표 상품') && !entry.includes('max-h-56 overflow-y-auto'), 'result count, 대표 mark and taller list')
  console.log('order-options ok')
})().catch(error => { console.error(error); process.exit(1) })
