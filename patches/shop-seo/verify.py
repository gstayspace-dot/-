import json,urllib.request,urllib.error,urllib.parse,xml.etree.ElementTree as ET
from html.parser import HTMLParser
CANONICAL='https://xn--oi2bm5bw2c73c.com/'
class Head(HTMLParser):
 def __init__(self):super().__init__();self.meta={};self.canonical=[]
 def handle_starttag(self,tag,attrs):
  a=dict(attrs)
  if tag=='meta' and a.get('name'):self.meta[a['name']]=a.get('content','')
  if tag=='link' and a.get('rel')=='canonical':self.canonical.append(a.get('href'))
class NoRedirect(urllib.request.HTTPRedirectHandler):
 def redirect_request(self,*args,**kwargs):return None
def raw(url,method='GET'):
 try:return urllib.request.build_opener(NoRedirect).open(urllib.request.Request(url,method=method),timeout=40)
 except urllib.error.HTTPError as error:
  if error.code==301:return error
  raise
def parsed(url):
 with urllib.request.urlopen(url,timeout=40) as response:
  assert response.status==200
  p=Head();p.feed(response.read().decode());return p,response.headers,response.url
def verify_seo(base):
 for query in ['', '?utm_source=naver&utm_campaign=living','?q=%EB%83%84%EB%B9%84','?group=all']:
  with raw(base+'/shop'+query) as response:
   assert response.status==301,('shop redirect',response.status)
   assert response.headers.get('Location')==CANONICAL+query,'Canonical redirect/query mismatch'
 with raw(base+'/shop','HEAD') as response:assert response.status==301 and response.headers.get('Location')==CANONICAL
 for query in ['?group=live&view=live','?group=general']:
  page,headers,url=parsed(base+'/shop'+query)
  assert '/shop?' in url,'Legacy shopping route redirected'
  assert 'noindex' in page.meta.get('robots','').replace(' ','').split(','),'Legacy page robots metadata missing'
  assert 'noindex' in headers.get('X-Robots-Tag',''),'Legacy HTTP robots directive missing'
  assert page.canonical==[CANONICAL]
 page,headers,url=parsed(base+'/')
 assert page.canonical==[CANONICAL],'Main canonical URL missing'
 assert 'noindex' not in page.meta.get('robots','') and 'noindex' not in headers.get('X-Robots-Tag',''),'Homepage must remain indexable'
 with urllib.request.urlopen(base+'/sitemap.xml',timeout=40) as response:
  root=ET.fromstring(response.read());locs=[node.text for node in root.findall('.//{http://www.sitemaps.org/schemas/sitemap/0.9}loc')]
 assert CANONICAL in locs and CANONICAL+'shop' not in locs,'Duplicate shop sitemap entry remains'
 assert CANONICAL+'living-live' in locs,'Unrelated sitemap entry changed'
 with urllib.request.urlopen(base+'/robots.txt',timeout=40) as response:robots=response.read().decode()
 assert 'disallow: /shop' not in robots.lower(),'Crawler must be able to observe redirect/noindex'
 with urllib.request.urlopen(base+'/api/shop-design',timeout=40) as response:design=json.load(response)
 assert design.get('mode')=='normal','Private design must remain on hold'
 return {'shop_entry_redirect':301,'legacy_shop_noindex':True,'homepage_canonical':CANONICAL,'homepage_indexable':True,'shop_removed_from_sitemap':True,'normal_design_preserved':True}
if __name__=='__main__':
 import sys
 print(json.dumps(verify_seo(sys.argv[1]),indent=2))
