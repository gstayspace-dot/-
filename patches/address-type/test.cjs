// Renders the real AddressSearchInput with a tiny hook runtime and types into the address fields like a customer.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert/strict')
const source = path.resolve(process.argv[2])
const ts = require(path.join(source, 'node_modules/typescript'))
const code = ts.transpileModule(fs.readFileSync(path.join(source, 'app/components/AddressSearchInput.tsx'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
}).outputText

// Minimal hooks: state slots by call order, effects run after each render.
let slots = [], cursor = 0, effects = [], dirty = false
const React = {
  useState(init) {
    const i = cursor++
    if (!(i in slots)) slots[i] = typeof init === 'function' ? init() : init
    return [slots[i], next => { const v = typeof next === 'function' ? next(slots[i]) : next; if (!Object.is(v, slots[i])) { slots[i] = v; dirty = true } }]
  },
  useRef(init) { const i = cursor++; if (!(i in slots)) slots[i] = { current: init }; return slots[i] },
  useEffect(fn, deps) {
    const i = cursor++, prev = slots[i]
    if (!prev || !deps || deps.some((d, k) => !Object.is(d, prev[k]))) { slots[i] = deps; effects.push(fn) }
  },
}
const jsx = (type, props) => ({ type, props: props || {} })
const runtime = { jsx, jsxs: jsx, Fragment: 'fragment' }
const mod = { exports: {} }
vm.runInNewContext(code, { module: mod, exports: mod.exports, require: id => id === 'react' ? React : id === 'react/jsx-runtime' ? runtime : require(id), window: { setTimeout: () => 0 }, setTimeout: () => 0 })
const Component = mod.exports.default

function mount(props) {
  slots = []; let tree
  const render = () => {
    for (let guard = 0; guard < 20; guard++) {
      cursor = 0; effects = []; dirty = false
      tree = Component(props.current)
      effects.forEach(fn => fn())
      if (!dirty) return tree
    }
    throw new Error('render loop')
  }
  render()
  return { get tree() { return tree }, render }
}
function all(node, out = []) {
  if (!node || typeof node !== 'object') return out
  if (Array.isArray(node)) { node.forEach(n => all(n, out)); return out }
  out.push(node); all(node.props.children, out); return out
}
const find = (tree, pred) => all(tree).find(pred)

// Customer checkout: empty address, default search layout.
let saved = ''
const props = { current: { value: '', onChange: v => { saved = v; props.current = { ...props.current, value: v } } } }
const view = mount(props)
let base = find(view.tree, n => n.type === 'input' && n.props['aria-label'] === '배송 주소')
assert.ok(base, 'address field rendered')
assert.notEqual(base.props.readOnly, true, 'address field must not be read-only (mobile keyboard must open)')
assert.equal(typeof base.props.onChange, 'function', 'address field accepts typing')

base.props.onChange({ target: { value: '서울 강남구 테헤란로 1' } }); view.render()
assert.equal(saved, '서울 강남구 테헤란로 1')
const detail = find(view.tree, n => n.type === 'input' && n.props['aria-label'] === '상세주소')
detail.props.onChange({ target: { value: '101동 1203호' } }); view.render()
assert.equal(saved, '서울 강남구 테헤란로 1, 101동 1203호')
base = find(view.tree, n => n.type === 'input' && n.props['aria-label'] === '배송 주소')
assert.equal(base.props.value, '서울 강남구 테헤란로 1', 'typed address stays in the field')

// Enter in the address field moves on instead of submitting the order.
let prevented = false
base.props.onKeyDown({ key: 'Enter', nativeEvent: { isComposing: false }, preventDefault: () => { prevented = true } })
assert.ok(prevented, 'Enter must not submit the order form')

// Editing a searched address drops the stale postcode.
const searched = { current: { preferSearch: true, value: '[06236] 서울 강남구 테헤란로 152, 5층', onChange: v => { saved = v; searched.current = { ...searched.current, value: v } } } }
const view2 = mount(searched)
const base2 = find(view2.tree, n => n.type === 'input' && n.props['aria-label'] === '배송 주소')
assert.equal(base2.props.value, '서울 강남구 테헤란로 152')
base2.props.onChange({ target: { value: '서울 강남구 테헤란로 15' } }); view2.render()
assert.equal(saved, '서울 강남구 테헤란로 15, 5층')

console.log('address-type: 8 checks passed')
