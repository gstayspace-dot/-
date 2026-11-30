import hashlib,collections,http.cookiejar,json,pathlib,subprocess,urllib.request
ORIGIN='https://xn--oi2bm5bw2c73c.com'
B=ORIGIN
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
login=urllib.request.Request(B+'/api/admin/login',data=json.dumps({'username':value('ADMIN_USERNAME'),'password':value('ADMIN_PASSWORD')}).encode(),headers={'Content-Type':'application/json','Origin':ORIGIN})
with client.open(login,timeout=40) as response:assert json.load(response)['success']
with client.open(B+'/api/admin/orders',timeout=90) as response:payload=json.load(response)
rows=payload.get('orders',[])
matched=[o for o in rows if hashlib.sha256(str(o.get('id',''))[:8].lower().encode()).hexdigest()=='51016de1424e8f6ea3e3d15be5b73aafbfc18e1ce6aa1d316586d39a5f437cec']
report={'match_count':len(matched),'orders_changed':0,'sms_sent':0,'payments_executed':0,'results':[{'status':o.get('status'),'payment_method':o.get('payment_method'),'transaction_saved':bool(o.get('payment_key')),'transaction_is_payapp':str(o.get('payment_key') or '').startswith('payapp:'),'original_link_saved':bool(o.get('payapp_link_encrypted')),'approval_recorded':bool(o.get('payment_confirmed_at')),'amounts_match':o.get('payment_amount')==o.get('total_price'),'payment_amount_present':o.get('payment_amount') is not None} for o in matched]}
del payload,rows,matched
pathlib.Path('payment-status-audit.json').write_text(json.dumps(report,ensure_ascii=False,indent=2))
print('PAYMENT_STATUS_AUDIT '+json.dumps(report,ensure_ascii=False),flush=True)

