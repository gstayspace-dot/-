"""Read-only: print table/column names and RPC parameter names of the marketing tracking schema and orders table. Never prints rows, keys or customer data."""
import json,subprocess,urllib.request
def cloud(*a):
 p=subprocess.run(['gcloud',*a,'--project','primeval-falcon-491105-i9','--quiet'],capture_output=True,text=True,timeout=120)
 if p.returncode:raise RuntimeError('cloud command failed')
 return p.stdout
service=json.loads(cloud('run','services','describe','yeongjinsangsa','--region','asia-northeast3','--format=json'))
env={x['name']:x for x in service['spec']['template']['spec']['containers'][0].get('env',[])}
def value(n):
 x=env.get(n,{})
 if 'value' in x:return x['value']
 ref=x.get('valueFrom',{}).get('secretKeyRef',{})
 if ref:return cloud('secrets','versions','access',ref.get('key','latest'),'--secret',ref['name']).rstrip('\n')
 raise RuntimeError('missing '+n)
url=value('NEXT_PUBLIC_SUPABASE_URL').rstrip('/');key=value('SUPABASE_SERVICE_ROLE_KEY')
print('::add-mask::'+key)
req=urllib.request.Request(url+'/rest/v1/',headers={'apikey':key,'Authorization':'Bearer '+key,'Accept':'application/openapi+json'})
spec=json.load(urllib.request.urlopen(req,timeout=40))
out=[]
for name,d in sorted(spec.get('definitions',{}).items()):
 if name.startswith('marketing') or name=='orders':
  out.append(name+'('+','.join(sorted(d.get('properties',{}).keys()))+')')
for path,d in sorted(spec.get('paths',{}).items()):
 if path.startswith('/rpc/marketing'):
  params=[]
  for p in d.get('post',{}).get('parameters',[]):
   s=p.get('schema',{}).get('properties',{})
   params+=list(s.keys())
  out.append(path+'('+','.join(params)+')')
for line in out:print('SCHEMA '+line,flush=True)
print('::notice title=schema::'+' | '.join(out)[:3900])
