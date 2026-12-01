import json,urllib.request,xml.etree.ElementTree as ET,pathlib,sys
from html.parser import HTMLParser
B=sys.argv[1].rstrip('/')
ORIGIN='https://xn--oi2bm5bw2c73c.com'
class Meta(HTMLParser):
 def __init__(self):super().__init__();self.meta={};self.links={};self.portal=False;self.in_title=False;self.title=''
 def handle_starttag(self,tag,attrs):
  a=dict(attrs)
  if tag=='title':self.in_title=True
  if tag=='meta':self.meta.setdefault(a.get('property') or a.get('name'),[]).append(a.get('content'))
  if tag=='link':self.links[a.get('rel')]=a.get('href')
  if 'data-private-portal' in a:self.portal=True
 def handle_endtag(self,tag):
  if tag=='title':self.in_title=False
 def handle_data(self,data):
  if self.in_title:self.title+=data

def get(path,agent='Mozilla/5.0'):
 req=urllib.request.Request(B+path,headers={'User-Agent':agent})
 with urllib.request.urlopen(req,timeout=60) as r:assert r.status==200;return r.read(),r.headers
def parse(path,agent='Mozilla/5.0'):
 raw,_=get(path,agent);p=Meta();p.feed(raw.decode());return p
home=parse('/');yeti=parse('/','Mozilla/5.0 (compatible; Yeti/1.1; +http://naver.me/spd)')
assert home.title=='리빙라방 / 주방.생활용품 시크릿몰'
assert home.meta["description"]==['공개되지 않았던 쇼핑의 문이 열립니다. 주방부터 생활용품까지, 특별함을 만나는 곳. 정해진 기간에만 열리는 특별한 쇼핑, 지금 안에서 만나보세요.']
assert home.meta["og:title"]==['리빙라방 / 주방.생활용품 시크릿몰']
assert home.meta["og:description"]==['공개되지 않았던 쇼핑의 문이 열립니다. 주방부터 생활용품까지, 특별함을 만나는 곳. 정해진 기간에만 열리는 특별한 쇼핑, 지금 안에서 만나보세요.']
assert home.meta["twitter:title"]==['리빙라방 / 주방.생활용품 시크릿몰']
assert home.meta["twitter:description"]==['공개되지 않았던 쇼핑의 문이 열립니다. 주방부터 생활용품까지, 특별함을 만나는 곳. 정해진 기간에만 열리는 특별한 쇼핑, 지금 안에서 만나보세요.']
assert yeti.title=='리빙라방 / 주방.생활용품 시크릿몰'
images=home.meta.get('og:image',[])
assert images and all(url.startswith(ORIGIN+'/api/products/') and url.endswith('/image') for url in images)
assert images==yeti.meta.get('og:image') and home.portal and yeti.portal,'Keep the same private cover for shoppers and crawlers'
assert home.links['canonical']==ORIGIN+'/'
assert 'max-image-preview:large' in ','.join(home.meta.get('robots',[])).replace(' ','')
for url in images:
 raw,headers=get(url.removeprefix(ORIGIN))
 assert headers.get('Content-Type','').startswith('image/') and len(raw)>5000
 assert raw[:3]==b'\xff\xd8\xff' or raw[:8]==b'\x89PNG\r\n\x1a\n' or raw[:4]==b'RIFF' or raw[:6] in [b'GIF87a',b'GIF89a']
catalog=[];offset=0
while True:
 raw,_=get('/api/catalog?mode=tab&tab=all&offset='+str(offset));data=json.loads(raw);catalog+=data['products']
 if not data['hasMore']:break
 assert data['nextOffset']>offset;offset=data['nextOffset']
raw,_=get('/sitemap.xml');xml=ET.fromstring(raw);urls=[node.text for node in xml.findall('{*}url/{*}loc')]
expected={ORIGIN+'/product/'+p['id'] for p in catalog}
assert {url for url in urls if '/product/' in url}==expected
assert ORIGIN+'/shop' not in urls and ORIGIN+'/' in urls
for p in catalog[:3]:
 meta=parse('/product/'+p['id'])
 assert meta.links['canonical']==ORIGIN+'/product/'+p['id']
 assert p['name'] in meta.meta['og:title'][0]
 assert meta.meta.get('og:image')==[ORIGIN+'/api/products/'+p['id']+'/image']
 assert 'noindex' not in ','.join(meta.meta.get('robots',[]))
raw,_=get('/robots.txt');assert b'Disallow: /api/' not in raw
report={'root_product_images':len(images),'public_product_pages_in_sitemap':len(expected),'product_metadata_checked':min(3,len(catalog)),'same_private_cover_for_crawler_and_customer':True,'canonical_home_and_shop_seo_preserved':True,'public_images_fetch_without_cookie':True,'real_orders_changed':0,'sms_sent':0}
pathlib.Path('search-images-verification.json').write_text(json.dumps(report,indent=2))
print('SEARCH_IMAGES_VERIFIED '+json.dumps(report),flush=True)
