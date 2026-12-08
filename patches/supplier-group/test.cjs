// Warehouses "수입원_G-1", "수입원_G-부산창고" keep separate shipping fees but share the "수입원_G" purchase-order sheet.
const fs = require('fs'), path = require('path'), assert = require('assert/strict')
const source = process.argv[2]
const ts = require(path.join(source, 'node_modules/typescript'))
const cache = {}
function load(rel) {
  const file = path.join(source, rel + '.ts')
  if (cache[file]) return cache[file].exports
  const js = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText
  const module = { exports: {} }; cache[file] = module
  new Function('require', 'module', 'exports', js)(name => name.startsWith('./') ? load(path.join(path.dirname(rel), name)) : require(name), module, module.exports)
  return module.exports
}
const { supplierOrderGroup, supplierOrderExcel } = load('lib/supplier-order-export')
assert.equal(supplierOrderGroup('수입원_G-1'), '수입원_G')
assert.equal(supplierOrderGroup('수입원_S-부산창고'), '수입원_S')
assert.equal(supplierOrderGroup(' 수입원_S - 경기 2창고 '), '수입원_S')
assert.equal(supplierOrderGroup('수입원_S-A-1'), '수입원_S', 'split at the first hyphen')
assert.equal(supplierOrderGroup('수입원_S'), '수입원_S')
assert.equal(supplierOrderGroup('수입원_S-'), '수입원_S-', 'nothing after the hyphen: kept as is')
assert.equal(supplierOrderGroup('-1'), '-1')

const order = (id, at) => ({ id, created_at: at, customer_name: '손님' + id, customer_address: '서울', customer_phone: '01012345678', customer_request: '' })
const item = (id, name, quantity = 1) => ({ id, product_name: name, quantity })
const rows = [
  { order: order('1', '2026-12-08T01:00:00Z'), item: item('a', 'G 냄비'), supplierId: '11111111-1111-1111-1111-111111111111', supplierName: '수입원_G', shippingFee: 3000, historical: true },
  { order: order('2', '2026-12-08T02:00:00Z'), item: item('b', 'G-1 프라이팬'), supplierId: '22222222-2222-2222-2222-222222222222', supplierName: '수입원_G-1', shippingFee: 4000, historical: true },
  { order: order('3', '2026-12-08T00:30:00Z'), item: item('c', 'G 부산 도마'), supplierId: '33333333-3333-3333-3333-333333333333', supplierName: '수입원_G-부산창고', shippingFee: 3500, historical: true },
  { order: order('4', '2026-12-08T03:00:00Z'), item: item('d', 'H 컵'), supplierId: '44444444-4444-4444-4444-444444444444', supplierName: '수입원_H', shippingFee: 3000, historical: true },
  { order: order('5', '2026-12-08T04:00:00Z'), item: item('e', '기본 상품'), supplierId: null, supplierName: '기본배송', shippingFee: 4000, historical: false },
]
const text = Buffer.from(supplierOrderExcel(rows)).toString('utf8') // stored (uncompressed) zip: parts are plain text
const sheetNames = [...text.matchAll(/<sheet name="([^"]+)"/g)].map(m => m[1])
assert.deepEqual(sheetNames, ['기본배송', '수입원_G', '수입원_H'])
const sheets = text.split('<worksheet ').slice(1)
const products = sheet => [...sheet.matchAll(/<c r="D(\d+)"[^>]*><is><t xml:space="preserve">([^<]*)</g)].filter(m => m[1] !== '1').map(m => m[2])
assert.deepEqual(products(sheets[1]), ['G 부산 도마', 'G 냄비', 'G-1 프라이팬'], 'one G sheet, by order time')
assert.deepEqual(products(sheets[2]), ['H 컵'])

const route = fs.readFileSync(path.join(source, 'app/api/admin/orders/export/route.ts'), 'utf8')
assert.ok(route.includes("supplier.split(',')") && route.includes('!supplierIds.has(supplierId)'), 'export filter accepts all warehouses of a group')
const ui = fs.readFileSync(path.join(source, 'app/admin/orders/SupplierOrderExport.tsx'), 'utf8')
assert.ok(ui.includes("value={group.ids.join(',')}"), 'dropdown offers one choice per purchase-order group')
// Shipping is still charged per warehouse (supplier row), untouched by this change.
const quote = fs.readFileSync(path.join(source, 'lib/shipping-quote.ts'), 'utf8')
assert.ok(!quote.includes('supplierOrderGroup'))
console.log('supplier-group: 수입원_G-1 shares the 수입원_G purchase order, shipping stays per warehouse')
