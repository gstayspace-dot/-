import collections,http.cookiejar,json,pathlib,subprocess,urllib.request
B='https://xn--oi2bm5bw2c73c.com'
def cloud(*a):
 p=subprocess.run(['gcloud',*a,'--project','primeval-falcon-491105-i9','--quiet'],capture_output=True,text=True,timeout=120)
 if p.returncode:raise RuntimeError('Configured administrator access unavailable')
 return p.stdout
service=json.loads(cloud('run','services','describe','yeongjinsangsa','--region','asia-northeast3','--format=json'))
env={x['name']:x for x in service['spec']['template']['spec']['containers'][0].get('env',[])}
def value(n):
 x=env.get(n,{})
 if 'value' in x:return x['value']
 ref=x.get('valueFrom',{}).get('secretKeyRef',{})
 if ref:return cloud('secrets','versions','access',ref.get('key','latest'),'--secret',ref['name']).rstrip('\n')
 raise RuntimeError('Administrator configuration missing')
client=urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
login=urllib.request.Request(B+'/api/admin/login',data=json.dumps({'username':value('ADMIN_USERNAME'),'password':value('ADMIN_PASSWORD')}).encode(),headers={'Content-Type':'application/json','Origin':B})
with client.open(login,timeout=40) as response:assert json.load(response)['success']
with client.open(B+'/api/admin/orders',timeout=90) as response:payload=json.load(response)
rows=payload.get('orders',[])
payapp=[o for o in rows if (o.get('payment_method') or '').startswith('PAYAPP')]
report={'schema_present':all('payapp_link_encrypted' in o for o in rows) if rows else None,'orders_checked':len(rows),'payapp_status_counts':dict(collections.Counter(o['status'] for o in payapp)),'payapp_amount_mismatches':sum(o.get('payment_amount') is not None and o['payment_amount']!=o['total_price'] for o in payapp),'receipt_warning_present':bool(payload.get('receiptWarning')),'orders_changed':0,'sms_sent':0,'payments_executed':0}
del payload,rows,payapp
pathlib.Path('payment-schema-readiness.json').write_text(json.dumps(report,ensure_ascii=False,indent=2))
print('SCHEMA_READINESS '+json.dumps(report,ensure_ascii=False),flush=True)
