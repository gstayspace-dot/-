// Dragging inside admin search results moves by whole-list numbers.
const assert = require('assert'), fs = require('fs'), path = require('path')
const source = process.argv[2]
const ui = fs.readFileSync(path.join(source, 'app/admin/products/LegacyProductsPage.tsx'), 'utf8')
assert.ok(ui.includes("const searchPositionsReady = searchQuery === '' || (groupTotal > 0 && products.every("), 'drag allowed while searching once whole-list numbers are known')
assert.ok(ui.includes('const canDragReorder = searchPositionsReady && brandFilter'), 'brand/category filters still block drag')
assert.ok(!/canDragReorder = searchQuery === ''/.test(ui), 'search no longer disables drag')
assert.ok(ui.includes("const targetAfterRemoval = targetPosition - 1 - (draggedPosition < targetPosition ? 1 : 0)"))
assert.ok(ui.includes("const landingIndex = targetAfterRemoval + (placement === 'after' ? 1 : 0)"))
assert.ok(ui.includes('const saved = await saveProductMove(productId, landingIndex)'))

// The server's drop mode takes the index where the product lands after it is taken out of the list.
function landing(dragged, target, placement) {
  const targetAfterRemoval = target - 1 - (dragged < target ? 1 : 0)
  return targetAfterRemoval + (placement === 'after' ? 1 : 0)
}
const list = Array.from({ length: 1203 }, (_, i) => i + 1)
for (const [a, b] of [[400, 800], [800, 400], [1200, 1], [1, 1203], [5, 6], [6, 5]]) {
  for (const placement of ['before', 'after']) {
    const next = list.filter(x => x !== a)
    next.splice(landing(a, b, placement), 0, a)
    const ia = next.indexOf(a), ib = next.indexOf(b)
    assert.equal(placement === 'before' ? ib - ia : ia - ib, 1, `${a} ${placement} ${b}`)
  }
}
console.log('search-drag: dragging search results reorders the whole list verified')
