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

// Option products follow the representative's supplier; a sold-out representative stops its options.
const { bundleSupplierFollowers, soldOutThroughRepresentative } = load('lib/bundle-rules')
const cfg = (variants, addons = []) => ({ purchaseConfig: { variants: variants.map(productId => ({ productId, label: productId })), addons: addons.map(productId => ({ productId, label: productId })) } })
const registry = {
  rep: { ...cfg(['v1', 'v2'], ['a1', 'shared']), isSoldOut: true },
  other: cfg(['shared', 'o1']),
  nested: cfg(['n1']),
  rep2: cfg(['nested']),
}
assert.deepEqual(bundleSupplierFollowers(registry, 'rep'), ['v1', 'v2', 'a1'], 'shared option keeps its own supplier')
assert.deepEqual(bundleSupplierFollowers(registry, 'rep2'), [], 'a representative inside another bundle keeps its supplier')
assert.deepEqual(bundleSupplierFollowers(registry, 'missing'), [])
assert.equal(soldOutThroughRepresentative(registry, 'v1'), true)
assert.equal(soldOutThroughRepresentative(registry, 'a1'), true)
assert.equal(soldOutThroughRepresentative(registry, 'shared'), false, 'still sold through the other representative')
assert.equal(soldOutThroughRepresentative(registry, 'o1'), false)
assert.equal(soldOutThroughRepresentative(registry, 'rep'), false, 'standalone product is judged by its own flag')
// A representative that is also one of its own choices: its 품절 closes only itself.
const selfRegistry = { self: { ...cfg(['self', 's2', 's3']), isSoldOut: true } }
assert.equal(soldOutThroughRepresentative(selfRegistry, 's2'), false, 'other options stay on sale')
assert.equal(soldOutThroughRepresentative(selfRegistry, 's3'), false)

const read = rel => fs.readFileSync(path.join(source, rel), 'utf8')
const patchRoute = read('app/api/products/[id]/legacy.ts')
assert.ok(patchRoute.includes('bundleSupplierFollowers(await readProductMetaRegistry(), product.id)') && patchRoute.includes(".update({ supplier_id: supplierId }).in('id', changed)"), 'saving a representative moves its options to the same supplier')
assert.ok(patchRoute.includes("!metaOnly && Object.prototype.hasOwnProperty.call(body, 'supplierId')"), 'only full product saves touch suppliers')
assert.ok(read('lib/shipping-server.ts').includes('soldOutThroughRepresentative(registry, id)'), 'checkout refuses options of a sold-out representative')
assert.ok(read('app/api/products/legacy.ts').includes('quantity: includeHidden ? product.quantity : product.isSoldOut && !(group && [...group.variants, ...group.addons].some(c => c.productId === product.id)) ? 0 : group?.variants.length ?'), 'list shows no stock for a sold-out representative')
const purchase = read('app/components/ConfiguredPurchase.tsx')
assert.ok(purchase.includes("if (representativeSoldOut) throw Error('현재 품절된 상품입니다.')") && purchase.includes('productIsSoldOut(p) || representativeSoldOut}') && purchase.includes('const representativeSoldOut = !representativeIsChoice &&'), 'product page blocks a sold-out representative')
assert.ok(read('app/product/[id]/LegacyProductPage.tsx').includes('(product.isSoldOut === true && ![...(product.purchaseConfig?.variants ?? []), ...(product.purchaseConfig?.addons ?? [])].some(choice => choice.productId === product.id)) || (productIsSoldOut(product)'), 'stock box says 품절')
assert.ok(read('app/admin/products/LegacyProductsPage.tsx').includes('saved.supplierFollowers > 0'), 'admin is told how many options moved')
console.log('supplier-group: options follow the representative supplier, sold-out representative stops its options; 수입원_G-1 shares the 수입원_G purchase order, shipping stays per warehouse')

// Option images and the admin full list (2026-12-20).
const imageRoute = read('app/api/products/[id]/image/route.ts')
assert.ok(imageRoute.includes("choice.productId === params.id") && imageRoute.includes(".eq('id', parent[0])"), 'option without a picture uses its representative image')
const listRoute = read('app/api/products/legacy.ts')
assert.ok(listRoute.includes('includeHidden && !hasPagination ? await readAllAdminRows() : await buildQuery()') && listRoute.includes('const page = await buildQuery(start)'), 'admin full list reads past 1,000 rows')
console.log('option-image checks passed')

// Add-on-only orders (2026-12-20).
assert.ok(purchase.includes("if (!selected.length) throw Error('구매할 상품을 선택해주세요.')") && !purchase.includes('메인 상품의 색상 또는 옵션을 선택해주세요.'), 'add-on products can be ordered alone')
console.log('addon-only checks passed')

// Korean-first address search box (2026-12-20).
const address = read('app/components/AddressSearchInput.tsx')
assert.ok(!address.includes('type="search"') && address.includes('lang="ko"') && address.includes('inputMode="text"'), 'address search box opens as a Korean text field')
console.log('address-korean checks passed')

// Quiet address search and Korean admin fields (2026-12-20).
assert.ok(!address.includes('window.setTimeout(() => { void searchAddress() }, 350)') && address.includes('setSearchResults([]); setHasSearched(false)\n  }, [searchQuery])'), 'no search while typing')
const entry = read('app/admin/orders/OrderEntry.tsx')
assert.ok(entry.includes('autoComplete="name" lang="ko"') && entry.includes('setSearch(e.target.value)} lang="ko"'), 'admin order fields are Korean-first')
console.log('address-quiet checks passed')

// 발주처별 다운로드 (2026-12-21).
const orders = read('app/admin/orders/LegacyOrdersPage.tsx')
assert.ok(orders.includes('async function downloadSupplierSheets()') && orders.includes('발주처별 다운로드 ({selectedDisplayOrders.length})') && orders.includes('markPrinted(exportOrders)'), 'orders page offers per-supplier files and marks them printed')
const exportRoute = read('app/api/admin/orders/export/route.ts')
assert.ok(exportRoute.includes('export async function POST') && exportRoute.includes('supplierOrderGroup(row.supplierName)') && exportRoute.includes('receiptAdmin(request)'), 'export route splits ticked orders by 발주처 behind the admin guard')
console.log('supplier-split checks passed')

const fileNames = orders.slice(orders.indexOf('const SUPPLIER_FILE_NAMES'), orders.indexOf('\n}\n', orders.indexOf('function supplierFileName')) + 3)
const supplierFileName = new Function(ts.transpileModule(fileNames, { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText + '\nreturn supplierFileName')()
assert.equal(supplierFileName('수입원_G'), '제너')
assert.equal(supplierFileName('수입원_S'), '제이지디')
assert.equal(supplierFileName('수입원_산리오1'), '천유')
assert.equal(supplierFileName('기본배송'), '바이미니')
assert.equal(supplierFileName('수입원_Z'), '수입원_Z', 'unknown 발주처 keeps its own name')
assert.equal(supplierFileName('a/b'), 'a_b')
assert.ok(orders.includes('a.download = `발주서-${supplierFileName(file.name)}-${today}.xlsx`'), 'download uses the 거래처명')
assert.ok(!orders.includes("a.download = `발주서-${file.name"), 'old file name gone')
console.log('supplier-filename ok')
