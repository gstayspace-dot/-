import http.cookiejar,json,subprocess,urllib.request
B='https://xn--oi2bm5bw2c73c.com'
def cloud(*a):
 p=subprocess.run(['gcloud',*a,'--project','primeval-falcon-491105-i9','--quiet'],capture_output=True,text=True,timeout=120)
 if p.returncode:raise RuntimeError('Configured credential unavailable to deployer')
 return p.stdout
s=json.loads(cloud('run','services','describe','yeongjinsangsa','--region','asia-northeast3','--format=json'))
print('CURRENT_SERVICE '+json.dumps({'traffic':s['status']['traffic'],'latest':s['status']['latestReadyRevisionName']}),flush=True)
env={x['name']:x for x in s['spec']['template']['spec']['containers'][0].get('env',[])}
def val(n):
 x=env.get(n,{})
 if 'value' in x:return x['value']
 ref=x.get('valueFrom',{}).get('secretKeyRef',{})
 if ref:return cloud('secrets','versions','access',ref.get('key','latest'),'--secret',ref['name']).rstrip('\n')
 raise RuntimeError('Administrator login configuration absent')
try:
 username=val('ADMIN_USERNAME');password=val('ADMIN_PASSWORD')
 jar=http.cookiejar.CookieJar();client=urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))
 req=urllib.request.Request(B+'/api/admin/login',data=json.dumps({'username':username,'password':password}).encode(),headers={'Content-Type':'application/json','Origin':B})
 with client.open(req,timeout=40) as r:assert r.status==200
 with client.open(B+'/api/admin/shop-design',timeout=40) as r:config=json.load(r)
 print('AUTH_PROBE '+json.dumps({'authenticated':True,'mode':config['mode'],'revision':config['revision']}))
except Exception as e:
 print('AUTH_PROBE '+json.dumps({'authenticated':False,'reason':type(e).__name__}))
 raise RuntimeError('Administrator settings authentication could not be completed') from None

# Recover only public application source to rebase the scoped design changes.
import pathlib,tarfile,zipfile,hashlib
traffic=[x for x in s['status']['traffic'] if x.get('percent')]
assert len(traffic)==1 and traffic[0]['percent']==100
rev=traffic[0]['revisionName']
d=json.loads(cloud('run','revisions','describe',rev,'--region','asia-northeast3','--format=json'))
digest=d['spec']['containers'][0]['image'].split('@',1)[1]
builds=json.loads(cloud('builds','list','--region','asia-northeast3','--limit','40','--format=json'))
b=next(b for b in builds if any(x.get('digest')==digest for x in b.get('results',{}).get('images',[])))
ss=b['source']['storageSource'];uri='gs://'+ss['bucket']+'/'+ss['object']+'#'+str(ss['generation'])
cloud('storage','cp',uri,'/tmp/design-source')
a='/tmp/design-source';out=pathlib.Path('current-design-source');out.mkdir()
if zipfile.is_zipfile(a):
 z=zipfile.ZipFile(a);names=z.namelist();get=lambda n:z.read(n)
else:
 z=tarfile.open(a,'r:*');names=z.getnames();get=lambda n:z.extractfile(n).read()
for n in names:
 p=n.removeprefix('./')
 if p.startswith(('app/','lib/')) and p.endswith(('.ts','.tsx','.css')) or p in ['middleware.ts','package.json','tsconfig.json']:
  dest=out/p;dest.parent.mkdir(parents=True,exist_ok=True);dest.write_bytes(get(n))
(out/'report.json').write_text(json.dumps({'revision':rev,'build':b['id']}))
print('Current application source recovered without environment values',flush=True)
