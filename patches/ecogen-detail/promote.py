"""Move production traffic to the staged ecogen-detail candidate; restore the previous revision on any failure."""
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
tagged=[x for x in before['status']['traffic'] if str(x.get('tag','')).startswith('ecogen-detail-')]
assert len(tagged)==1,'Exactly one staged ecogen-detail candidate expected'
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
 image=pathlib.Path('patches/ecogen-detail/public/images/one-top-ecogen-detail.jpg').read_bytes()
 for base in ['https://yeongjinsangsa-865821327055.asia-northeast3.run.app','https://xn--oi2bm5bw2c73c.com']:
  with urllib.request.urlopen(base+'/images/one-top-ecogen-detail.jpg',timeout=60) as r:
   assert r.status==200 and r.headers.get('Content-Type')=='image/jpeg' and r.read()==image,'Live detail image check failed on '+base
  print('Live detail image OK on '+base,flush=True)
 assert runtime(final['spec']['template']['spec'])==runtime(original['spec'])
 cloud('run','services','update-traffic',S,'--region',R,'--remove-tags',tag)
 report={'success':True,'old_revision':OLD,'new_revision':new,'traffic_promoted':True,'runtime_preserved':True,'live_health_verified':True,'database_writes':0}
 pathlib.Path('ecogen-detail-deployment.json').write_text(json.dumps(report,ensure_ascii=False,indent=2))
 print('DEPLOYMENT_RESULT '+json.dumps(report,ensure_ascii=False),flush=True)
except Exception:
 if promoted and routing(service())=={new:100}:
  cloud('run','services','update-traffic',S,'--region',R,'--to-revisions',OLD+'=100')
  print('Restored previous production traffic',flush=True)
 raise
