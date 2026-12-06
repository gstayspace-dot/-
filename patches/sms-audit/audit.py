"""Read-only: why order SMS stopped. Prints only masked error text, counts and env var NAMES (never values).
The repository is public, so phone numbers, names and addresses are never printed."""
import json,re,subprocess,collections
P="primeval-falcon-491105-i9";R="asia-northeast3";S="yeongjinsangsa"
def cloud(*a):
 p=subprocess.run(["gcloud",*a,"--project",P,"--quiet","--format=json"],capture_output=True,text=True,timeout=600)
 if p.returncode:
  print("Cloud command failed:"," ".join(a[:4]),"|",mask(p.stderr[-600:]));return []
 return json.loads(p.stdout or "null")
def mask(t):
 t=re.sub(r"\d[\d-]{6,}\d",lambda m:"#"*len(m.group()),str(t))
 t=re.sub(r"[가-힣]{2,4}(?=\s*(님|고객))","***",t)
 return t[:400]
svc=cloud("run","services","describe",S,"--region",R)
print("Traffic:",[(x.get("revisionName"),x.get("percent")) for x in svc["status"]["traffic"] if x.get("percent")])
env=svc["spec"]["template"]["spec"]["containers"][0].get("env",[])
print("SMS-related env names:",sorted(e["name"]+("(secret)" if "valueFrom" in e else "")+("(EMPTY)" if not e.get("value") and "valueFrom" not in e else "") for e in env if re.search("KSHOT|SMS|ADMIN_PHONE|ALIMTALK",e["name"])))
for e in env:
 if e["name"] in ("KSHOT_TEST_MODE","KSHOT_SMS_URL","KSHOT_BASE_URL","KSHOT_SMS_ENDPOINT","KSHOT_ALIMTALK_TARGET_LIST_FORMAT"):print("  ",e["name"],"=",e.get("value"))
revs=cloud("run","revisions","list","--service",S,"--region",R,"--limit","12")
for r in revs:print("Revision",r["metadata"]["name"],r["metadata"]["creationTimestamp"])
base='resource.type="cloud_run_revision" AND resource.labels.service_name="'+S+'" AND timestamp>="'
import datetime
since=(datetime.datetime.utcnow()-datetime.timedelta(days=10)).strftime("%Y-%m-%dT%H:%M:%SZ")
req=cloud("logging","read",base+since+'" AND httpRequest.requestUrl:"/api/notifications/order"',"--limit","300")
print("\nPOST /api/notifications/order (newest first): time, status, revision")
for x in req:print(" ",x["timestamp"][:19],x.get("httpRequest",{}).get("status"),x["resource"]["labels"].get("revision_name"))
days=collections.Counter((x["timestamp"][:10],x.get("httpRequest",{}).get("status")) for x in req)
print("By day/status:",sorted(days.items()))
pay=cloud("logging","read",base+since+'" AND httpRequest.requestUrl:"/api/payapp/request" AND httpRequest.requestMethod="POST"',"--limit","300")
print("\nPOST /api/payapp/request (order saves) by day/status:",sorted(collections.Counter((x["timestamp"][:10],x.get("httpRequest",{}).get("status")) for x in pay).items()))
err=cloud("logging","read",base+since+'" AND (textPayload:"notification" OR textPayload:"KShot" OR textPayload:"KSHOT" OR textPayload:"SMS" OR textPayload:"sms")',"--limit","200")
print("\nRelated log lines (masked, newest first):")
for x in err:print(" ",x["timestamp"][:19],x["resource"]["labels"].get("revision_name"),"|",mask(x.get("textPayload","")).replace("\n"," / "))
