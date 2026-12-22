// Customers see the 선택 표시명 of option products in the cart and order form; orders keep the real product name.
const fs = require('fs'), path = require('path'), assert = require('assert/strict')
const source = process.argv[2]
const ts = require(path.join(source, 'node_modules/typescript'))
const js = ts.transpileModule(fs.readFileSync(path.join(source, 'lib/cart-store.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText
const store = { exports: {} }
new Function('require', 'module', 'exports', js)(name => name === './marketing/client' ? { marketingEvent() {} } : require(name), store, store.exports)
const { cartDisplayName, keepDisplayNames } = store.exports
const item = (productId, productName, displayName) => ({ productId, productName, price: 1000, quantity: 1, imageUrl: '', ...(displayName === undefined ? {} : { displayName }) })
assert.equal(cartDisplayName(item('a', '[오리지니크] 그라인더 트레이 1개+컨테이너 3개_화이트', '트레이+컨테이너 3개 (화이트)')), '트레이+컨테이너 3개 (화이트)')
assert.equal(cartDisplayName(item('a', '실제 상품명')), '실제 상품명', 'no label: the product name')
assert.equal(cartDisplayName(item('a', '실제 상품명', '   ')), '실제 상품명', 'blank label: the product name')
// Server-refreshed lines (new name/price, no displayName) keep the label chosen earlier; other lines stay as they are.
const refreshed = keepDisplayNames([item('a', '실제 상품명'), item('b', '다른 상품')], [item('a', '옛 이름', '선택 표시명'), item('c', '없는 상품', 'x')])
assert.deepEqual(refreshed.map(cartDisplayName), ['선택 표시명', '다른 상품'])
assert.equal(refreshed[0].productName, '실제 상품명', 'real product name stays for orders and suppliers')
assert.equal(keepDisplayNames([item('a', 'n', '새 표시명')], [item('a', 'n', '옛 표시명')])[0].displayName, '새 표시명', 'a fresh label wins')

const cart = fs.readFileSync(path.join(source, 'app/cart/LegacyCartPage.tsx'), 'utf8')
assert.equal((cart.match(/cartDisplayName\(/g) || []).length, 3, 'cart list, order form summary and done summary')
assert.match(cart, /productName: i\.productName,/, 'order notification keeps the real product name')
assert.match(cart, /keepDisplayNames\(data\.cart, cart\)/)
const purchase = fs.readFileSync(path.join(source, 'app/components/ConfiguredPurchase.tsx'), 'utf8')
assert.match(purchase, /\[\.\.\.config\.variants, \.\.\.config\.addons\]\.filter\(choice => choice\.label\?\.trim\(\)\)/)
const editor = fs.readFileSync(path.join(source, 'app/components/PurchaseConfigEditor.tsx'), 'utf8')
assert.match(editor, /label: c\.label\.trim\(\) && c\.label\.trim\(\) !== \(products\.find\(p => p\.id === c\.productId\)\?\.name \?\? ''\)\.trim\(\) \? c\.label : product\?\.name \?\? ''/)
console.log('option-display checks passed')
