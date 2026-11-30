import collections,http.cookiejar,json,pathlib,subprocess,urllib.request
ORIGIN='https://xn--oi2bm5bw2c73c.com'
record=json.loads(pathlib.Path('patches/visit-sources/visit-sources-stage.json').read_text())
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
with client.open(B+'/api/admin/marketing/traffic',timeout=90) as response:traffic=json.load(response)
with client.open(B+'/api/admin/marketing',timeout=90) as response:existing=json.load(response)
with client.open(B+'/admin/marketing',timeout=40) as response:
 page=response.read().decode()
 assert 'visit-sources-heading' in page
report={'source_counts':[{ 'source':row['source'],'visits':row['visits'],'visitors':row['visitors']} for row in traffic.get('rows',[]) if row.get('visits')], 'source_totals_match':sum(row['visits'] for row in traffic.get('rows',[]))==traffic.get('total'), 'schema_ready':traffic.get('ready') is True,'visit_count':traffic.get('total'),'anonymous_visitors':traffic.get('visitors'),'existing_video_rows':len(existing.get('rows',[])),'existing_managers_enabled':existing.get('managersEnabled'),'authenticated_report_read':True,'admin_section_rendered':True,'orders_changed':0,'sms_sent':0,'payments_executed':0,'traffic_events_created_by_probe':0}
pathlib.Path('visit-sources-readiness.json').write_text(json.dumps(report,ensure_ascii=False,indent=2))
print('TRAFFIC_READINESS '+json.dumps(report,ensure_ascii=False),flush=True)

