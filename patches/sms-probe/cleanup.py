"""Remove the temporary SMS diagnostic candidate tags. Touches only tags starting with sms-probe- that carry no traffic."""
import json,subprocess
P="primeval-falcon-491105-i9";R="asia-northeast3";S="yeongjinsangsa"
def cloud(*a):return subprocess.run(["gcloud",*a,"--project",P,"--quiet"],capture_output=True,text=True,check=True,timeout=600).stdout
svc=json.loads(cloud("run","services","describe",S,"--region",R,"--format=json"))
before={x["revisionName"]:x["percent"] for x in svc["status"]["traffic"] if x.get("percent")}
tags=[x["tag"] for x in svc["status"]["traffic"] if str(x.get("tag","")).startswith("sms-probe-") and not x.get("percent")]
print("Removing:",tags)
if tags:cloud("run","services","update-traffic",S,"--region",R,"--remove-tags",",".join(tags))
svc=json.loads(cloud("run","services","describe",S,"--region",R,"--format=json"))
after={x["revisionName"]:x["percent"] for x in svc["status"]["traffic"] if x.get("percent")}
assert after==before,"Production traffic changed"
assert not [x for x in svc["status"]["traffic"] if str(x.get("tag","")).startswith("sms-probe-")]
print("Done; production traffic unchanged:",after)
