const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('assert/strict');
const source=process.argv[2],ts=require(path.join(source,'node_modules/typescript'));
function load(file,globals={}) { const m={exports:{}};vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(source,file),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,{exports:m.exports,module:m,URL,URLSearchParams,Date,Promise,WeakMap,setTimeout,clearTimeout,...globals});return m.exports }
function fixture({modern=false,referrer="https://search.naver.com/",state={__NA:true,tree:"keep"}}={}) {
 const win=new EventTarget(),doc=new EventTarget(),nav=new EventTarget();let confirms=0,backs=0;
 const entries=[{url:'https://shop.example/',state}];let at=0;
 Object.assign(win,{location:{origin:'https://shop.example',href:entries[0].url},confirm:()=>{confirms++;return false}});
 win.history={get length(){return entries.length+1},get state(){return entries[at].state},pushState(data,unused,url){entries.splice(at+1);entries.push({state:data,url:new URL(url||win.location.href,win.location.href).href});at++;win.location.href=entries[at].url},replaceState(data,unused,url){entries[at]={state:data,url:url?new URL(url,win.location.href).href:entries[at].url};win.location.href=entries[at].url}};
 nav.canGoBack=false;if(modern)win.navigation=nav;doc.referrer=referrer;
 const api=load('lib/customer-navigation.ts',{window:win,document:doc}),stop=api.installCustomerExitGuard(win,doc),router={back:()=>backs++,push:()=>{}};
 function pop(index){at=index;win.location.href=entries[at].url;win.dispatchEvent(new Event('popstate'))}
 const unload=()=>{const e=new Event('beforeunload',{cancelable:true});Object.defineProperty(e,'returnValue',{value:'',writable:true});win.dispatchEvent(e);return e.defaultPrevented};
 return{api,win,doc,nav,stop,router,entries,pop,unload,state:()=>({confirms,backs})}
}
(async()=>{
 // Chrome/Edge/Android: Back to an earlier homepage document (canGoBack) must not ask; the first page still asks.
 let x=fixture({modern:true});x.nav.canGoBack=true;assert.equal(x.unload(),false,'cross-document Back inside the site');x.nav.canGoBack=false;assert.equal(x.unload(),true,'Back from the first page leaves the site');x.stop();
 // In-page back button to an earlier homepage document: no native prompt after the click.
 x=fixture({modern:true});x.nav.canGoBack=true;x.api.customerBack(x.router);assert.equal(x.state().backs,1);x.nav.canGoBack=false;assert.equal(x.unload(),false,'beforeunload after the in-page Back');assert.equal(x.state().confirms,0);x.stop();
 // Safari (no Navigation API): page opened by a plain link from this site.
 x=fixture({referrer:'https://shop.example/cart'});assert.equal(x.unload(),false,'hard-loaded inner page');x.stop();
 // Safari: entered from search, moved inside, came back to the entry page.
 x=fixture();assert.equal(x.unload(),true,'entry page asks');x.win.history.pushState({__NA:true,tree:'p'},'','/product/1');assert.equal(x.unload(),false,'inner page');
 x.pop(0);assert.equal(x.unload(),true,'back on the entry page, Back again still asks');assert.equal(x.unload(),true);x.stop();
 // Next.js reloads an entry without router state right after popstate: that reload is allowed, nothing else.
 x=fixture();x.win.history.pushState({},'','/?q=pot');x.win.history.replaceState({livingCatalog:{count:24,scroll:0}},'');x.pop(0);
 x.entries[0].state={plain:true};x.pop(0);assert.equal(x.unload(),false,'Next.js reload after popstate');x.stop();
 x=fixture({state:null});assert.equal(x.unload(),true,'no history state, external referrer');x.stop();
 console.log('BACK_EXIT_VERIFIED: inner cross-document Back silent; first-page Back asks; in-page back silent; Safari referrer/depth; quick second Back asks; Next.js reload allowed');
})().catch(error=>{console.error(error);process.exitCode=1});
