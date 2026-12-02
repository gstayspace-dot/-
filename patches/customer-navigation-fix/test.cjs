const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('assert/strict');
const source=process.argv[2],ts=require(path.join(source,'node_modules/typescript'));
function load(file,globals={}) { const m={exports:{}};vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(source,file),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,{exports:m.exports,module:m,URL,URLSearchParams,Date,Promise,WeakMap,setTimeout,clearTimeout,...globals});return m.exports }
function fixture({modern=false,referrer='https://search.naver.com/'}={}) {
 const win=new EventTarget(),doc=new EventTarget(),nav=new EventTarget();let confirms=0,backs=0;
 const entries=[{url:'https://shop.example/',state:{__NA:true,tree:'keep',livingCatalog:{count:24,scroll:0}}}];let at=0;
 Object.assign(win,{location:{origin:'https://shop.example',href:entries[0].url},confirm:()=>{confirms++;return false}});
 win.history={get length(){return entries.length+1},get state(){return entries[at].state},pushState(data,unused,url){entries.splice(at+1);entries.push({state:data,url:new URL(url||win.location.href,win.location.href).href});at++;win.location.href=entries[at].url},replaceState(data,unused,url){entries[at]={state:data,url:url?new URL(url,win.location.href).href:entries[at].url};win.location.href=entries[at].url}};
 nav.canGoBack=false;if(modern)win.navigation=nav;doc.referrer=referrer;
 const api=load('lib/customer-navigation.ts',{window:win,document:doc}),stop=api.installCustomerExitGuard(win,doc),router={back:()=>backs++,push:()=>{}};
 function pop(index){at=index;win.location.href=entries[at].url;win.dispatchEvent(new Event('popstate'))}
 const unload=()=>{const e=new Event('beforeunload',{cancelable:true});Object.defineProperty(e,'returnValue',{value:'',writable:true});win.dispatchEvent(e);return e.defaultPrevented};
 return{api,win,doc,nav,stop,router,entries,pop,unload,state:()=>({confirms,backs})}
}
(async()=>{
 let x=fixture();x.win.history.pushState({__NA:true,tree:'new',livingCatalog:{count:48,scroll:400}},'','/product/1');x.api.customerBack(x.router);assert.equal(x.state().confirms,0);assert.equal(x.state().backs,1);assert.equal(x.unload(),false);x.pop(0);x.api.customerBack(x.router);assert.equal(x.state().confirms,1);assert.equal(x.state().backs,1);assert.equal(x.unload(),true);assert.equal(x.entries.length,2);x.stop();
 x=fixture();const original=x.win.history.state;x.win.history.replaceState({...original,livingCatalog:{count:72,scroll:600}},'');assert.equal(x.win.history.state.tree,'keep');assert.equal(x.win.history.state.livingCatalog.count,72);x.win.history.pushState({...x.win.history.state},'','/cart');x.win.history.pushState({},'','/my-orders');x.pop(1);x.api.customerBack(x.router);assert.equal(x.state().confirms,0);x.win.history.pushState({},'','/product/2');assert.equal(x.entries.length,3);x.stop();
 x=fixture({modern:true});x.nav.canGoBack=true;x.api.customerBack(x.router);assert.equal(x.state().confirms,0);x.nav.canGoBack=false;x.api.customerBack(x.router);assert.equal(x.state().confirms,1);x.stop();
 x=fixture({modern:true});delete x.nav.canGoBack;x.win.history.pushState({},'','/cart');x.api.customerBack(x.router);assert.equal(x.state().confirms,0);x.stop();
 x=fixture();const stop=x.stop;stop();const uninstall=x.api.installCustomerExitGuard(x.win,x.doc);x.win.history.pushState({},'','/cart');x.api.customerBack(x.router);assert.equal(x.state().confirms,0);uninstall();
 x=fixture();let reject;const payment=x.api.withCustomerPayment(()=>new Promise((_,r)=>reject=r));assert.equal(x.unload(),false);reject(new Error('cancelled payment'));await assert.rejects(payment);assert.equal(x.unload(),true);x.stop();
 x=fixture();let resolve;const dereg=x.api.registerCustomerExitConfirmation(()=>new Promise(r=>resolve=r));x.api.customerBack(x.router);resolve(false);await Promise.resolve();assert.equal(x.state().backs,0);dereg();x.stop();
 const save=load('lib/catalog-history.ts').saveCatalogPosition;
 x=fixture();let writes=0;const replace=x.win.history.replaceState;x.win.history.replaceState=function(...args){writes++;return replace.apply(this,args)};
 for(let i=0;i<1800;i++)save(x.win,48,i,i*16);
 assert.ok(writes<=30,'continuous scroll stays below WebKit quota');assert.equal(x.win.history.state.tree,'keep');
 x.win.history.replaceState=()=>{throw new Error('SecurityError quota fixture')};assert.equal(save(x.win,48,99999,99999),false);x.stop();
 const FakeParams=class extends URLSearchParams {};Object.defineProperty(FakeParams.prototype,'size',{get(){return undefined}});
 const nav=load('lib/catalog-navigation.ts',{URLSearchParams:FakeParams});const url=nav.catalogViewUrl({...nav.DEFAULT_CATALOG_VIEW,query:'무쇠 냄비'});assert.equal(new URL(url,'https://shop.example').searchParams.get('q'),'무쇠 냄비');
 const page=fs.readFileSync(path.join(source,'app/StorefrontPage.tsx'),'utf8');assert.ok(page.includes('window.location.assign(url)'));assert.ok(page.includes('saveCatalogPosition(window'));assert.ok(page.includes('event.nativeEvent.isComposing'));
 console.log('CUSTOMER_NAVIGATION_VERIFIED: external-referrer SPA internal back/no prompt; boundary cancel; replace/catalog/Next state; forward truncation; partial Navigation API; setup cleanup; payment cancellation; no synthetic entries; WebKit scroll quota and failure; old Safari query preservation; search fallback passed');
})().catch(error=>{console.error(error);process.exitCode=1});
