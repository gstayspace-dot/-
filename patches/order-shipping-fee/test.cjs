// 관리자 직접 주문: 배송처별 배송비를 직접 정하면 저장·결제 금액에 그대로 반영된다. Fake database only.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert/strict')
const source = process.argv[2]
const ts = require(path.join(source, 'node_modules/typescript'))
const read = rel => fs.readFileSync(path.join(source, rel), 'utf8')
function load(rel, requireFake) {
  const code = ts.transpileModule(read(rel), { fileName: rel, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText
  const mod = { exports: {} }
  vm.runInNewContext(code, { module: mod, exports: mod.exports, require: requireFake, URL, Request, Response, console, crypto: globalThis.crypto, process: { env: {} } })
  return mod.exports
}
const plain = value => JSON.parse(JSON.stringify(value))
const supplierShipping = load('lib/supplier-shipping.ts')
const Q = load('lib/shipping-quote.ts', () => supplierShipping)
const A = '11111111-1111-4111-8111-111111111111', B = '22222222-2222-4222-8222-222222222222'
const suppliers = [{ id: A, name: '제너', free_shipping_threshold: 50000, shipping_fee: 4000 }, { id: B, name: '산리오', free_shipping_threshold: Q.NO_FREE_SHIPPING_THRESHOLD, shipping_fee: 4000 }]
const base = () => Q.buildShippingQuote([{ productId: 'a', supplierId: A, price: 10000, quantity: 1 }, { productId: 'b', supplierId: B, price: 20000, quantity: 1 }, { productId: 'c', supplierId: null, price: 60000, quantity: 1 }], suppliers)

// Calculation
assert.equal(base().total, 98000)
assert.deepEqual(plain(Q.applyShippingFees(base(), {})), plain(base()), 'nothing typed: nothing changes')
const custom = Q.applyShippingFees(base(), { [A]: 0, default: 7000 })
assert.deepEqual(plain(custom.groups.map(g => g.shippingFee)), [0, 4000, 7000], 'only the typed suppliers change; 0 is free')
assert.equal(custom.shippingFee, 11000); assert.equal(custom.total, 101000)
assert.equal(custom.groups[0].remainingForFreeShipping, 0, 'no "add more for free shipping" note next to a typed fee')
assert.deepEqual(plain(Q.savedShippingFees(custom.groups)), { [A]: 0, default: 7000 })
assert.deepEqual(plain(Q.savedShippingFees(base().groups)), {}); assert.deepEqual(plain(Q.savedShippingFees(null)), {})
for (const bad of [{ [A]: -1 }, { [A]: 1.5 }, { [A]: '4000' }, { [A]: null }, { [A]: 1000001 }, [], 'x', 5]) assert.throws(() => Q.parseShippingFees(bad), undefined, JSON.stringify(bad))
assert.deepEqual(plain(Q.parseShippingFees(undefined)), {})

// Saving a new administrator order
async function post(extra, { admin = true, card = false } = {}) {
  const saved = [], paid = [], sms = []
  const db = { from: table => ({ insert: row => { saved.push([table, plain(row)]); return table === 'orders' ? { select: () => ({ single: async () => ({ data: { id: 'order-1', ...row }, error: null }) }) } : Promise.resolve({ error: null }) } }) }
  class ShippingError extends Error { constructor(m, status = 400) { super(m); this.status = status } }
  const fakes = {
    '@/lib/payapp-link': { payappLinkStorageReady: async () => true },
    '@/lib/shipping-server': { ShippingError, quoteAdminShippingCart: async () => ({ items: [{ product_id: 'a', product_name: '상품', price: 10000, quantity: 1 }], cart: [], ...base() }) },
    '@/lib/shipping-quote': Q, '@/lib/receipt-admin-auth': { receiptAdmin: async () => admin }, '@/lib/cash-receipt': {},
    'next/server': { NextResponse: { json: (body, init) => ({ body, status: init?.status ?? 200, json: async () => body }) } },
    '@/lib/order-notification': { notifyOrder: async () => { sms.push(1); return { json: async () => ({ sent: true }) } } },
    '@/lib/payapp': { allowedPayappOrigin: () => true, payappConfig: () => ({ enabled: true }) },
    '@/lib/payapp-request': { requestPayappPayment: async (id, total) => { paid.push(total); return { json: async () => ({ payurl: 'https://x.test' }) } } },
    '@/lib/supabaseClient': { supabase: db },
  }
  const route = load('app/api/admin/orders/legacy.ts', name => { assert.ok(fakes[name], name); return fakes[name] })
  const body = { name: '홍길동', phone: '01000000000', address: '서울', skipSms: true, items: [{ productId: 'a', quantity: 1 }], ...(card ? { paymentMethod: 'card', cardRequestId: '33333333-3333-4333-8333-333333333333' } : {}), ...extra }
  const res = await route.POST({ url: 'https://x.test/api', headers: new Headers(), json: async () => body })
  return { res, saved, paid, sms }
}

// Changing the products of a saved order keeps the typed fee
async function edit(breakdown, total) {
  const updates = []
  const order = { id: A, customer_name: '홍', customer_phone: '010-0000-0000', customer_address: '서울', customer_request: '', created_at: '2026-12-25T00:00:00Z', status: '입금대기', payment_method: null, payment_amount: null, payment_confirmed_at: null, payment_key: null, total_price: total, shipping_breakdown: breakdown, deleted_at: null }
  const old = [{ id: 'i1', product_id: 'a', product_name: '상품', quantity: 1, price: 10000, supplier_id: A, supplier_name: '제너' }]
  const chain = result => { const q = new Proxy(function () {}, { get: (_, key) => key === 'then' ? (ok, no) => Promise.resolve(result).then(ok, no) : key === 'maybeSingle' ? async () => result : () => q }); return q }
  const db = { from: table => ({ select: () => chain({ data: order, error: null }), update: row => { updates.push(plain(row)); return chain({ data: [{ id: A }], error: null }) }, insert: () => chain({ error: null }), delete: () => chain({ error: null }) }) }
  const fakes = {
    '@/lib/payapp-order': { payappFinancialLocked: () => false, PAYAPP_FINANCIAL_LOCK_MESSAGE: '' },
    '@/lib/shipping-server': { loadShippingSuppliers: async ids => suppliers.filter(s => ids.includes(s.id)) },
    '@/lib/shipping-quote': Q, '@/lib/receipt-admin-auth': { receiptAdmin: async () => true },
    'next/server': { NextResponse: { json: (body, init) => ({ body, status: init?.status ?? 200 }) } },
    '@/lib/supabaseClient': { supabase: db, fetchOrderItemsForOrders: async () => ({ data: old, error: null }) },
  }
  const route = load('app/api/admin/orders/edit/route.ts', name => { assert.ok(fakes[name], name); return fakes[name] })
  const res = await route.PATCH({ json: async () => ({ id: A, address: '서울', items: [{ productId: 'a', quantity: 2 }], expected: { ...order, items: old } }) })
  return { res, header: updates.find(row => 'total_price' in row) }
}

(async () => {
  const usual = await post({ expectedTotal: 98000 })
  assert.equal(usual.res.status, 201); assert.equal(usual.saved[0][1].total_price, 98000); assert.deepEqual(usual.saved[0][1].shipping_breakdown, plain(base().groups), 'orders without typed fees are saved exactly as before')
  const typed = await post({ shippingFees: { [A]: 0, default: 7000 }, expectedTotal: 101000 })
  assert.equal(typed.res.status, 201); assert.equal(typed.saved[0][1].total_price, 101000)
  assert.deepEqual(typed.saved[0][1].shipping_breakdown.map(g => [g.supplierName, g.shippingFee, !!g.manualFee]), [['제너', 0, true], ['산리오', 4000, false], ['기본배송', 7000, true]])
  assert.equal(typed.sms.length, 0)
  const card = await post({ shippingFees: { [A]: 0 }, expectedTotal: 94000 }, { card: true })
  assert.deepEqual(card.paid, [94000], 'the card payment link asks for the typed total'); assert.equal(card.saved[0][1].payment_amount, 94000)
  for (const [extra, status] of [[{ shippingFees: { [A]: -1 } }, 400], [{ shippingFees: { [A]: 0 }, expectedTotal: 98000 }, 409], [{ shippingFees: { unknown: 0 } }, 409]]) {
    const refused = await post(extra); assert.equal(refused.res.status, status, JSON.stringify(extra)); assert.equal(refused.saved.length, 0, 'nothing saved')
  }
  const stranger = await post({ shippingFees: { [A]: 0 } }, { admin: false }); assert.equal(stranger.res.status, 401); assert.equal(stranger.saved.length, 0)

  const one = Q.buildShippingQuote([{ productId: 'a', supplierId: A, price: 10000, quantity: 1 }], suppliers)
  const kept = await edit(plain(Q.applyShippingFees(one, { [A]: 2500 }).groups), 12500)
  assert.equal(kept.res.status, 200, JSON.stringify(kept.res.body)); assert.equal(kept.header.total_price, 22500); assert.equal(kept.header.shipping_breakdown[0].shippingFee, 2500)
  const policy = await edit(plain(one.groups), 14000)
  assert.equal(policy.res.status, 200); assert.equal(policy.header.total_price, 24000, 'ordinary orders still follow the supplier policy')

  // Input boxes
  const nm = name => require(path.join(source, 'node_modules', name))
  const Editor = load('app/admin/orders/ShippingFeeEditor.tsx', name => name === '@/lib/shipping-quote' ? Q : nm(name)).default
  const changes = [], tree = Editor({ groups: base().groups, values: { [A]: '0' }, onChange: (key, value) => changes.push([key, value]) })
  const inputs = []; (function walk(n) { if (Array.isArray(n)) return n.forEach(walk); if (n && n.props) { if (n.type === 'input') inputs.push(n); walk(n.props.children) } })(tree)
  assert.equal(inputs.length, 3)
  for (const value of ['3,000원', '３５００', '', '99999999', '-5']) inputs[2].props.onChange({ target: { value } })
  assert.deepEqual(changes, [['default', '3000'], ['default', '3500'], ['default', ''], ['default', '1000000'], ['default', '5']])
  let stopped = false; inputs[0].props.onKeyDown({ key: 'Enter', preventDefault: () => { stopped = true } }); assert.ok(stopped, 'Enter in a fee box must not register the order')
  const html = nm('react-dom/server').renderToStaticMarkup(tree)
  assert.ok(html.includes('배송처별 배송비 설정') && html.includes('제너') && html.includes('기본 4,000원') && html.includes('기본 무료'))
  const entry = read('app/admin/orders/OrderEntry.tsx')
  assert.equal(entry.split('setFeeInputs({})').length, 3, 'typed fees are cleared after an order and after an import')
  assert.ok(entry.includes('expectedTotal: finalQuote.total') && !entry.includes('5만원 이상 무료배송'))
  console.log('order-shipping-fee ok')
})().catch(error => { console.error(error); process.exit(1) })
