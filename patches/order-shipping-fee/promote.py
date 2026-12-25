"""Move production traffic to the staged order-shipping-fee candidate (admin order search); restore the previous revision on any failure."""
import copy,json,pathlib,subprocess,time,urllib.request
P='primeval-falcon-491105-i9';R='asia-northeast3';S='yeongjinsangsa'
def cloud(*a):
 p=subprocess.run(['gcloud',*a,'--project',P,'--quiet'],capture_output=True,text=True,timeout=240)
 if p.returncode:raise RuntimeError('Cloud command failed: '+a[0]+' '+a[1])
 return p.stdout
def read(*a):return json.loads(cloud(*a,'--format=json'))
def service():return read('run','services','describe',S,'--region',R)
def routing(s):return {x['revisionName']:x['percent'] for x in s['status']['traffic'] if x.get('percent')}
def runtime(v):
 v=copy.deepcopy(v)
 for c in v['containers']:
  c.pop('image',None);c.pop('name',None)
  if 'env' in c:c['env']=sorted(c['env'],key=lambda x:x['name'])
 return v
def health(base):
 for path in ['/','/cart','/product/484bed71-baa3-49bf-b697-eff2e7c3c339','/api/commerce/config','/api/live/current']:
  with urllib.request.urlopen(base+path,timeout=40) as r:
   assert r.status==200
   if path=='/api/commerce/config':assert json.load(r)=={'enabled':False,'checkoutEnabled':False,'tossEnabled':False}
before=service()
serving=routing(before)
assert len(serving)==1 and list(serving.values())==[100],'Traffic split; inspect first'
OLD=next(iter(serving))
tagged=[x for x in before['status']['traffic'] if str(x.get('tag','')).startswith('order-shipping-fee-')]
assert len(tagged)==1,'Exactly one staged order-shipping-fee candidate (admin order search) expected'
new=tagged[0]['revisionName'];tag=tagged[0]['tag'];candidate_url=tagged[0]['url']
assert before['status']['latestReadyRevisionName']==new,'A newer revision exists; inspect first'
original=read('run','revisions','describe',OLD,'--region',R)
candidate=read('run','revisions','describe',new,'--region',R)
assert runtime(original['spec'])==runtime(candidate['spec']),'Candidate runtime differs from production'
assert runtime(candidate['spec'])==runtime(before['spec']['template']['spec']),'Service template differs: '+json.dumps(sorted(k for k in set(runtime(candidate['spec']))|set(runtime(before['spec']['template']['spec'])) if runtime(candidate['spec']).get(k)!=runtime(before['spec']['template']['spec']).get(k)))
health(candidate_url)
promoted=False
try:
 cloud('run','services','update-traffic',S,'--region',R,'--to-revisions',new+'=100');promoted=True
 for attempt in range(6):
  try:
   for base in ['https://xn--oi2bm5bw2c73c.com','https://yeongjinsangsa-865821327055.asia-northeast3.run.app']:health(base)
   break
  except Exception:
   if attempt==5:raise
   time.sleep(5)
 final=service();assert routing(final)=={new:100}
 for base in ['https://yeongjinsangsa-865821327055.asia-northeast3.run.app','https://xn--oi2bm5bw2c73c.com']:
  with urllib.request.urlopen(urllib.request.Request(base+'/',headers={'User-Agent':'Mozilla/5.0 (compatible; Yeti/1.1; +https://naver.me/spd)'}),timeout=40) as r:home=r.read().decode('utf-8')
  assert 'data-private-portal="true"' in home and 'data-portal-products' not in home,'Live entrance check failed on '+base
  assert '가입 없이 오늘 특가 바로 열기' in home,'Live entrance wording missing on '+base
  with urllib.request.urlopen(base+'/policy/terms',timeout=40) as r:assert '바이미니' in r.read().decode('utf-8'),'Live policy check failed on '+base
  with urllib.request.urlopen(base+'/og/home.jpg',timeout=40) as r:assert len(r.read())==474804,'Live square home image missing on '+base
  assert '"logo":"https://xn--oi2bm5bw2c73c.com/og/home-v2.jpg"' in home and '<noscript><img src="/og/home-v2.jpg"' in home,'Live home-v2 image missing on '+base
  with urllib.request.urlopen(base+'/og/home-v2.jpg',timeout=40) as r:assert len(r.read())==474804,'Live home-v2.jpg missing on '+base
  with urllib.request.urlopen(base+'/living-live',timeout=40) as r:assert '<link rel="canonical" href="https://xn--oi2bm5bw2c73c.com/living-live"' in r.read().decode('utf-8'),'Live /living-live canonical missing on '+base
  with urllib.request.urlopen(base+'/icon.png',timeout=40) as r:assert r.read()==pathlib.Path('patches/site-icon/app/icon.png').read_bytes(),'Live pot icon missing on '+base
  assert '<title>리빙라방 | 브랜드 주방용품 폐쇄몰</title>' in home and '주방용품 특가 폐쇄몰 리빙라방. 산리오 정품 최저가도 가입 없이 바로 만나보세요.' in home,'Live home search text missing on '+base
  with urllib.request.urlopen(base+'/sitemap.xml',timeout=60) as r:assert r.read().decode('utf-8').count('<image:loc>')>100,'Live image sitemap missing on '+base
  with urllib.request.urlopen(base+'/api/catalog?mode=tab&tab=sanrio',timeout=60) as r:sanrio=json.load(r)
  with urllib.request.urlopen(base+'/api/catalog?mode=tab&tab=all',timeout=60) as r:whole=json.load(r)
  assert whole['total']>0 and not any('산리오' in (x.get('category','')+x.get('brand','')) for x in whole['products']),'전체상품 must not list 산리오MALL products on '+base
  assert sanrio['sanrioCounts']['all']==sanrio['total'],'Live detail filter counts missing on '+base
  subs=['teenieping','lunch','cup','kitchen','bags','keyring','fashion','bath','living','series']
  assert sorted(sanrio['sanrioCounts'])==sorted(['all']+subs) and sum(sanrio['sanrioCounts'][k] for k in subs)==sanrio['total'],'Live 10 detail chips missing on '+base
  chars=sanrio.get('sanrioCharCounts') or {};assert chars.get('all')==sanrio['total'],'Live character counts missing on '+base
  with urllib.request.urlopen(base+'/api/catalog?mode=tab&tab=sanrio&char=kuromi',timeout=60) as r:assert json.load(r)['total']==chars['kuromi'],'Live character filter mismatch on '+base
  for path in ['/sanrio','/sanrio/kitty','/brand/%EB%84%A4%EC%98%A4%ED%94%8C%EB%9E%A8']:
   with urllib.request.urlopen(base+path,timeout=60) as r:assert r.status==200 and 'data-seo-collection' in r.read().decode('utf-8'),'Live landing page '+path+' missing on '+base
  with urllib.request.urlopen(base+'/sitemap.xml',timeout=60) as r:assert '/sanrio</loc>' in r.read().decode('utf-8'),'Live sitemap landing pages missing on '+base
  with urllib.request.urlopen(base+'/9491ab5899826899125f4e2942187b56.txt',timeout=40) as r:assert r.read().decode('utf-8').strip()=='9491ab5899826899125f4e2942187b56','Live IndexNow key file missing on '+base
  with urllib.request.urlopen(base+'/googlec6136b2e1a32e293.html',timeout=40) as r:assert r.read()==b'google-site-verification: googlec6136b2e1a32e293.html','Live Google verification file missing on '+base
  with urllib.request.urlopen(base+'/og/sanrio-hellokitty.jpg',timeout=40) as r:assert r.status==200 and r.headers.get('Content-Type','').startswith('image/jpeg') and len(r.read())==267550,'Live Hello Kitty picture missing on '+base
  for path in ['/sanrio','/sanrio/kitty']:
   with urllib.request.urlopen(base+path,timeout=60) as r:body=r.read().decode('utf-8')
   assert '<meta property="og:image" content="https://xn--oi2bm5bw2c73c.com/og/sanrio-hellokitty.jpg"' in body and body.count('<noscript><img src="/og/sanrio-hellokitty.jpg"')==1,'Live '+path+' representative picture missing on '+base
  print('Live entrance and 산리오MALL tab ('+str(sanrio['total'])+' products) OK on '+base,flush=True)
 cloud('run','services','update-traffic',S,'--region',R,'--remove-tags',tag)
 report={'success':True,'old_revision':OLD,'new_revision':new,'traffic_promoted':True,'runtime_preserved':True,'live_health_verified':True,'database_writes':0}
 pathlib.Path('order-shipping-fee-deployment.json').write_text(json.dumps(report,ensure_ascii=False,indent=2))
 print('DEPLOYMENT_RESULT '+json.dumps(report,ensure_ascii=False),flush=True)
except Exception:
 if promoted and routing(service())=={new:100}:
  cloud('run','services','update-traffic',S,'--region',R,'--to-revisions',OLD+'=100')
  print('Restored previous production traffic',flush=True)
 raise
