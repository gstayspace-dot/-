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
 with client.open(B+'/admin/orders',timeout=40) as r:assert r.status==200 and '/admin/login' not in r.url
 print('AUTH_PROBE '+json.dumps({'authenticated':True,'administrator_orders_page':True}))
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

# Narrow read-only checks. Never print credentials, order IDs, names or phone numbers.
import collections,datetime
report={'revision':rev,'administrator_login':True,'actual_sms_sent':0,'orders_created':0,'payments_executed':0,'database_writes':0}
report['configuration']={n:bool(env.get(n,{}).get('value') or env.get(n,{}).get('valueFrom')) for n in ['PAYAPP_USER_ID','PAYAPP_LINK_KEY','PAYAPP_LINK_VALUE','KSHOT_API_KEY']}
report['configuration']['PAYAPP_ENABLED']=env.get('PAYAPP_ENABLED',{}).get('value','not_exposed')
report['configuration']['sms_test_mode']=env.get('KSHOT_TEST_MODE',{}).get('value','N')=='Y'
for path in ['/api/payapp/request','/api/commerce/config']:
 with urllib.request.urlopen(B+path,timeout=40) as response:report[path]=json.load(response)
with client.open(B+'/api/admin/orders',timeout=90) as response:payload=json.load(response)
rows=[{k:x.get(k) for k in ['status','payment_method','payment_key','payment_amount','payment_confirmed_at','total_price','created_at']} for x in payload.get('orders',[]) if (x.get('payment_method') or '').startswith('PAYAPP')]
report['receipt_warning_present']=bool(payload.get('receiptWarning'))
del payload
confirmed=[x for x in rows if x.get('payment_confirmed_at') and (x.get('payment_key') or '').startswith('payapp:')]
report['existing_payapp_orders']={'sample_size':len(rows),'scope':'all administrator-visible orders','statuses':dict(collections.Counter(x['status'] for x in rows)),'with_provider_transaction':sum((x.get('payment_key') or '').startswith('payapp:') for x in rows),'confirmed_count':len(confirmed),'confirmed_amount_mismatch':sum(x.get('payment_amount')!=x.get('total_price') for x in confirmed),'latest_confirmation':max((x['payment_confirmed_at'] for x in confirmed),default=None),'pending_without_provider_transaction':sum(x['status']=='결제대기' and not x.get('payment_key') for x in rows)}
(out/'payment-audit.json').write_text(json.dumps(report,ensure_ascii=False,indent=2))
print('PAYMENT_AUDIT '+json.dumps(report,ensure_ascii=False),flush=True)
