const fs=require('fs'),vm=require('vm'),path=require('path'),assert=require('assert/strict');
const source=process.argv[2];
const ts=require(path.join(source,'node_modules/typescript'));
const mod={exports:{}};
const text=fs.readFileSync(path.join(source,'lib/order-search.ts'),'utf8');
vm.runInNewContext(ts.transpileModule(text,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,{exports:mod.exports,module:mod});
const match=mod.exports.matchesOrderSearch;
const order={id:'0a6d94d8-1111-2222-3333-444444444444',customer_name:'테스트고객',customer_phone:'01012345678',recipient_name:'테스트수령인',recipient_phone:'02-123-4567',items:[{product_name:'무쇠 냄비',option_label:'블랙'}]};
for(const q of ['', '  ', '테스트고객', '수령인', '010-1234-5678','01012345678','5678','02 123 4567','#0A6D94D8','냄비 블랙','테스트고객 냄비','０１０１２３４５６７８'])assert.equal(match(order,q),true,q);
for(const q of ['없는상품','테스트고객 없는상품','99999999','#'])assert.equal(match(order,q),false,q);
assert.equal(match({id:'a',items:[]},'냄비'),false);
assert.equal(match({id:'a',customer_phone:'010-1234-5678'},'01012345678'),true);
const orders=Array.from({length:65},(_,i)=>({...order,id:String(i),customer_name:i===64?'마지막고객':'다른고객'}));
assert.equal(orders.filter(o=>match(o,'마지막고객')).slice(0,30)[0].id,'64');
for(const name of ['LegacyOrdersPage.tsx','CommerceOrdersPage.tsx']) {
 const page=fs.readFileSync(path.join(source,'app/admin/orders',name),'utf8');
 assert.ok(page.includes('sourceOrders.filter(order => matchesOrderSearch(order, searchQuery))'));
 assert.ok(page.includes('const selectedDisplayOrders = displayOrders.filter'));
 assert.ok(page.includes('const displayIds = displayOrders.map'));
 assert.ok(page.includes('setSearchQuery(event.target.value); setSelectedOrderIds(new Set())'));
}
console.log('ORDER_SEARCH_VERIFIED: name/recipient/phone formats/partial phone/case/order ID/product/options/multiple terms/missing values/after-page-30 result/selection integration passed');
