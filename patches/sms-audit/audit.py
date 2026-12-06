"""Read-only KShot probe (approved by the owner 2026-12-06). Sends nothing that is delivered or charged (test mode only),
prints only result codes, dates and delivery states; phone numbers, keys and message text are never printed (public repo)."""
import json,re,subprocess,urllib.request,urllib.error,uuid
P="primeval-falcon-491105-i9";R="asia-northeast3";S="yeongjinsangsa"
def mask(t):
 return re.sub(r"\d[\d-]{6,}\d",lambda m:"#"*len(m.group()),str(t))[:600]
def run(*a):
 p=subprocess.run(["gcloud",*a,"--project",P,"--quiet"],capture_output=True,text=True,timeout=300)
 if p.returncode:print("Cloud command failed:"," ".join(a[:4]),"|",mask(p.stderr[-400:]));return None
 return p.stdout
svc=json.loads(run("run","services","describe",S,"--region",R,"--format=json"))
env={e["name"]:e for e in svc["spec"]["template"]["spec"]["containers"][0].get("env",[])}
for n in ("KSHOT_SEND_MODE","KSHOT_TESTMODE_YN","KSHOT_TEST_MODE"):print(n,"=",env.get(n,{}).get("value"))
print("ADMIN_PHONE set:",bool(env.get("ADMIN_PHONE",{}).get("value")),"| KSHOT_ADMIN_RECEIVERS count:",len([x for x in (env.get("KSHOT_ADMIN_RECEIVERS",{}).get("value") or "").split(",") if x.strip()]))
ref=env["KSHOT_API_KEY"]["valueFrom"]["secretKeyRef"];print("API key secret ref version:",ref.get("key"))
print("Secret versions:",(run("secrets","versions","list",ref["name"],"--format=value(name,state,createTime)") or "").strip().replace("\n"," / "))
key=(run("secrets","versions","access",ref.get("key","latest"),"--secret",ref["name"]) or "").strip()
print("Key readable:",bool(key))
if not key:raise SystemExit(0)
print("::add-mask::"+key)
uid=env["KSHOT_USER_ID"]["value"];sender=re.sub(r"\D","",env["KSHOT_SENDER"]["value"])
def post(url,fields):
 b="----"+uuid.uuid4().hex;body=b"".join(("--"+b+"\r\nContent-Disposition: form-data; name=\""+k+"\"\r\n\r\n"+str(v)+"\r\n").encode() for k,v in fields.items())+("--"+b+"--\r\n").encode()
 rq=urllib.request.Request(url,data=body,headers={"Content-Type":"multipart/form-data; boundary="+b},method="POST")
 try:
  with urllib.request.urlopen(rq,timeout=30) as r:return r.status,r.read().decode("utf-8","replace")
 except urllib.error.HTTPError as e:return e.code,e.read().decode("utf-8","replace")
 except Exception as e:return None,repr(e)
st,t=post("https://munjaro.net/apis/send/",{"key":key,"user_id":uid,"sender":sender,"receiver":sender,"msg":"test","testmode_yn":"Y"})
print("\nTEST-MODE send (not delivered):",st,mask(t))
for extra in ({},{"mid":"0"}):
 st,t=post("https://munjaro.net/apis/sms_list/",{"key":key,"user_id":uid,"page":"1","page_size":"40",**extra})
 print("\nRecent list",extra,st)
 try:
  d=json.loads(t);print("result_code:",d.get("result_code"),"message:",mask(d.get("message")),"keys:",sorted(d))
  for row in (d.get("list") or [])[:40]:print(" ",{k:("…" if re.search("receiver|phone|msg|title|sender|rcv|text|recv",k,re.I) else mask(v)) for k,v in row.items()})
 except Exception:print(mask(t))
for path in ("/apis/remain/","/apis/point/","/apis/balance/"):
 st,t=post("https://munjaro.net"+path,{"key":key,"user_id":uid});print("\n"+path,st,mask(t)[:300])
