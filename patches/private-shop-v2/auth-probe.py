import http.cookiejar,json,subprocess,urllib.request
B='https://xn--oi2bm5bw2c73c.com'
def cloud(*a):
 p=subprocess.run(['gcloud',*a,'--project','primeval-falcon-491105-i9','--quiet'],capture_output=True,text=True,timeout=120)
 if p.returncode:raise RuntimeError('Configured credential unavailable to deployer')
 return p.stdout
s=json.loads(cloud('run','services','describe','yeongjinsangsa','--region','asia-northeast3','--format=json'))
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
