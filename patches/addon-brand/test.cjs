// 추가 구성상품 in the cart and order form read "[브랜드] 정한 이름"; options keep their own name.
const fs = require('fs'), path = require('path'), assert = require('assert/strict')
const source = process.argv[2]
const text = fs.readFileSync(path.join(source, 'app/components/ConfiguredPurchase.tsx'), 'utf8')
const start = text.indexOf('      const brand = ('), end = text.indexOf('      replaceCart(keepDisplayNames(')
assert.ok(start > 0 && end > start, 'brand naming sits before the cart is saved')
const block = text.slice(start, end)
const ts = require(path.join(source, 'node_modules/typescript'))
function names(product, config) {
  const js = ts.transpileModule(`return (() => {\n${block}\nreturn [...labels]\n})()`, { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText
  return Object.fromEntries(new Function('product', 'config', js)(product, config))
}
const config = { variants: [{ productId: 'v', label: '사각전골' }], addons: [{ productId: 'a', label: '사각 그릴팬 28cm' }, { productId: 'b', label: '[네오플램] 피카 28cm IH 사각 그릴팬' }, { productId: 'c', label: '쉬젤 티에라 실리콘핸들' }, { productId: 'd', label: '  ' }] }
assert.deepEqual(names({ brand: '네오플램', name: '[네오플램] 피카 세트' }, config), { v: '사각전골', a: '[네오플램] 사각 그릴팬 28cm', b: '[네오플램] 피카 28cm IH 사각 그릴팬', c: '[네오플램] 쉬젤 티에라 실리콘핸들' })
assert.equal(names({ brand: '쉬젤', name: '쉬젤 티에라 세트' }, config).c, '쉬젤 티에라 실리콘핸들', 'brand already in the name: not repeated')
assert.equal(names({ brand: '', name: '[오리지니크] 전동 그라인더' }, config).a, '[오리지니크] 사각 그릴팬 28cm', 'no brand field: brand from the [브랜드] name prefix')
assert.equal(names({ brand: '', name: '브랜드 없는 상품' }, config).a, '사각 그릴팬 28cm', 'no brand at all: the name alone')
assert.equal(names({ brand: '실버스타', name: '실버스타 316 파티웍 세트' }, config).a, '실버스타 사각 그릴팬 28cm', 'plain brand style matches the product name')
console.log('addon-brand checks passed')
