// Renders the real AddressSearchInput with a tiny hook runtime: tapping the address field opens the search popup, a result fills the address.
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
vm.runInNewContext(code, { module: mod, exports: mod.exports, require: id => id === 'react' ? React : id === 'react/jsx-runtime' ? runtime : id === 'react-dom' ? { createPortal: node => node } : require(id), window: { setTimeout: () => 0, clearTimeout: () => 0, addEventListener() {}, removeEventListener() {} }, document: { body: { style: {} } }, setTimeout: () => 0, fetch: async () => ({ ok: true, json: async () => ({ results: [{ roadAddress: '경기도 성남시 분당구 판교역로 235', fullRoadAddress: '경기도 성남시 분당구 판교역로 235 (삼평동)', jibunAddress: '삼평동 681', zipNo: '13494', displayAddress: '경기도 성남시 분당구 판교역로 235 (삼평동)' }] }) }), encodeURIComponent })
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

// Customer checkout: empty address.
let saved = ''
const props = { current: { value: '', onChange: v => { saved = v; props.current = { ...props.current, value: v } } } }
const view = mount(props)
const popup = () => find(view.tree, n => n.props && n.props['data-address-popup'])
let base = find(view.tree, n => n.type === 'input' && n.props['data-address-open'])
assert.ok(base, 'address field rendered')
assert.equal(popup().props['data-open'], 'false', 'popup starts closed')

// Tapping the address field opens the search popup (phone and PC).
base.props.onClick(); view.render()
assert.equal(popup().props['data-open'], 'true', 'tapping the address field opens the popup')
let search = find(view.tree, n => n.type === 'input' && n.props.enterKeyHint === 'search')
assert.ok(search, 'search box inside the popup')
search.props.onChange({ target: { value: '판교역로 235' } }); view.render()

;(async () => {
  search = find(view.tree, n => n.type === 'input' && n.props.enterKeyHint === 'search')
  let prevented = false
  search.props.onKeyDown({ key: 'Enter', nativeEvent: { isComposing: false }, preventDefault: () => { prevented = true } })
  assert.ok(prevented, 'Enter in the popup must not submit the order form')
  await new Promise(r => setImmediate(r)); await new Promise(r => setImmediate(r)); view.render()
  const result = find(view.tree, n => n.type === 'button' && JSON.stringify(n.props.children).includes('판교역로 235 (삼평동)'))
  assert.ok(result, 'search result listed')
  result.props.onClick(); view.render()
  assert.equal(popup().props['data-open'], 'false', 'choosing a result closes the popup')
  assert.equal(saved, '[13494] 경기도 성남시 분당구 판교역로 235 (삼평동)')
  const detail = find(view.tree, n => n.type === 'input' && n.props['aria-label'] === '상세주소')
  detail.props.onChange({ target: { value: '101동 1203호' } }); view.render()
  assert.equal(saved, '[13494] 경기도 성남시 분당구 판교역로 235 (삼평동), 101동 1203호')

  // Keyboard: Enter on the address field opens the popup instead of submitting.
  base = find(view.tree, n => n.type === 'input' && n.props['data-address-open'])
  prevented = false
  base.props.onKeyDown({ key: 'Enter', nativeEvent: { isComposing: false }, preventDefault: () => { prevented = true } })
  assert.ok(prevented); view.render()
  assert.equal(popup().props['data-open'], 'true')

  // Address not found → direct entry still possible.
  const manual = find(view.tree, n => n.type === 'button' && JSON.stringify(n.props.children).includes('직접 입력하기'))
  manual.props.onClick(); view.render()
  const area = find(view.tree, n => n.type === 'textarea')
  assert.ok(area, 'direct entry field shown')
  area.props.onChange({ target: { value: '제주 서귀포시 어딘가 1' } }); view.render()
  assert.equal(saved, '제주 서귀포시 어딘가 1')

  // A saved searched address is shown split, popup closed on load.
  const searched = { current: { preferSearch: true, value: '[06236] 서울 강남구 테헤란로 152, 5층', onChange: v => { saved = v } } }
  const view2 = mount(searched)
  assert.equal(find(view2.tree, n => n.type === 'input' && n.props['data-address-open']).props.value, '서울 강남구 테헤란로 152')
  assert.equal(find(view2.tree, n => n.props && n.props['data-address-popup']).props['data-open'], 'false')
  console.log('address-popup: 12 checks passed')
})().catch(error => { console.error(error); process.exit(1) })
