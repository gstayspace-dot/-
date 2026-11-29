"""Use the existing administrator login to verify and activate the selected UI."""
import http.cookiejar,json,pathlib,re,subprocess,urllib.request,urllib.parse,urllib.error
B='https://xn--oi2bm5bw2c73c.com'
def cloud(*a):
 p=subprocess.run(['gcloud',*a,'--project','primeval-falcon-491105-i9','--quiet'],capture_output=True,text=True,timeout=120)
 if p.returncode:raise RuntimeError('Configured administrator login unavailable')
 return p.stdout
s=json.loads(cloud('run','services','describe','yeongjinsangsa','--region','asia-northeast3','--format=json'))
env={x['name']:x for x in s['spec']['template']['spec']['containers'][0].get('env',[])}
def value(n):
 x=env.get(n,{})
 if 'value' in x:return x['value']
 ref=x.get('valueFrom',{}).get('secretKeyRef',{})
 if ref:return cloud('secrets','versions','access',ref.get('key','latest'),'--secret',ref['name']).rstrip('\n')
 raise RuntimeError('Configured administrator login absent')
admin=urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
def request(client,path,data=None):
 req=urllib.request.Request(B+path,data=json.dumps(data).encode() if data is not None else None,headers={'Origin':B,'Content-Type':'application/json','X-Living-Settings':'1'})
 with client.open(req,timeout=45) as r:return json.load(r)
assert request(admin,'/api/admin/login',{'username':value('ADMIN_USERNAME'),'password':value('ADMIN_PASSWORD')})['success']
current=request(admin,'/api/admin/shop-design')
assert current['mode']=='normal' and current['updatedAt'],'Inspect concurrent administrator change'
report={'initial':current,'real_orders':0,'real_payments':0,'real_sms':0}
owned=None
def save(mode):
 global current,owned
 current=request(admin,'/api/admin/shop-design',{'mode':mode,'revision':current['revision']})
 owned=current['revision']
 assert current['mode']==mode and current['updatedAt']
 assert request(admin,'/api/admin/shop-design')==current
 with urllib.request.urlopen(B+'/api/shop-design',timeout=45) as r:assert json.load(r)==current
 return current.copy()
def page(client,path):
 with client.open(B+path,timeout=45) as r:return r.read().decode(),r.url,r.headers
class NoRedirect(urllib.request.HTTPRedirectHandler):
 def redirect_request(self,*a,**k):return None
def customer_check():
 jar=http.cookiejar.CookieJar();client=urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))
 cover,_,_=page(client,'/')
 assert 'data-private-portal="true"' in cover and 'entrance-v2.webp' in cover and '시크릿 쇼핑 입장하기' in cover
 assert 'data-private-storefront' not in cover
 entry,_,_=page(client,'/enter?returnTo=%2F%3Fq%3Dtest')
 assert '쇼핑 시작하기' in entry and '/api/shop-design/enter' in entry
 post=urllib.request.Request(B+'/api/shop-design/enter',data=b'returnTo=%2F%3Fq%3Dtest',headers={'Origin':B,'Content-Type':'application/x-www-form-urlencoded'})
 no=urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar),NoRedirect())
 try:no.open(post,timeout=45);raise AssertionError('Expected 303')
 except urllib.error.HTTPError as r:
  assert r.code==303
  location=r.headers['Location'];assert urllib.parse.urljoin(B,location)==B+'/?q=test'
 assert any(c.name=='living_private_entry' and c.value==str(current['revision']) for c in jar)
 home,url,_=page(client,location)
 assert url==B+'/?q=test' and 'data-private-storefront="true"' in home
 header=home.split('<header',1)[1].split('</header>',1)[0]
 assert 'WELCOME INSIDE' in header and '시크릿 쇼핑' in header
 assert '<img' not in header and '/product/' not in header and not re.search(r'\d[\d,]*\s*원|\d+\s*%',header)
 assert '상품을 검색해 보세요' in header
 for path in ['/cart','/product/484bed71-baa3-49bf-b697-eff2e7c3c339']:
  page(client,path)
 return {'cover':True,'entry_redirect_same_origin':True,'entry_cookie':True,'lounge_header':True,'header_products':0,'header_prices':0,'cart_and_detail_accessible':True}
try:
 report['first_private']=save('private')
 report['customer_flow']=customer_check()
 report['restored_normal']=save('normal')
 html,_,_=page(urllib.request.build_opener(),'/')
 assert 'data-private-portal' not in html and 'data-private-storefront' not in html
 report['final']=save('private')
 report['final_customer_flow']=customer_check()
 # Preserve the previously approved /shop SEO behavior.
 no=urllib.request.build_opener(NoRedirect())
 try:no.open(B+'/shop',timeout=40);raise AssertionError('Expected canonical 301')
 except urllib.error.HTTPError as r:assert r.code==301 and r.headers['Location']==B+'/'
 legacy,_,headers=page(urllib.request.build_opener(),'/shop?group=live')
 assert 'noindex' in headers.get('X-Robots-Tag','')
 sitemap,_,_=page(urllib.request.build_opener(),'/sitemap.xml')
 assert B+'/shop<' not in sitemap
 report['shop_seo_preserved']=True
 pathlib.Path('private-shop-activation.json').write_text(json.dumps(report,ensure_ascii=False,indent=2))
 print('ACTIVATION_RESULT '+json.dumps(report,ensure_ascii=False),flush=True)
except Exception:
 # Only undo our own latest write; never overwrite a concurrent administrator.
 now=request(admin,'/api/admin/shop-design')
 if now['revision']==owned and now['mode']=='private':
  current=now;save('normal');print('Restored normal mode after failed verification',flush=True)
 raise
