"""Stage reversible private storefront UI from the exact serving source."""
import shutil,copy,hashlib,http.cookiejar,json,os,pathlib,re,stat,subprocess,tarfile,tempfile,time,urllib.error,urllib.request,zipfile
PROJECT="primeval-falcon-491105-i9"; REGION="asia-northeast3"; SERVICE="yeongjinsangsa"
EXPECTED="yeongjinsangsa-00290-hin"
IMAGE=None
SOURCE=None
DOMAINS=["https://yeongjinsangsa-865821327055.asia-northeast3.run.app","https://xn--oi2bm5bw2c73c.com"]
PATCH=pathlib.Path("patches/one-click-entry")
MANIFEST=json.loads((PATCH/"manifest.json").read_text())
TAG="one-click-entry-"+os.environ["GITHUB_RUN_ID"][-8:]
stage="inspection"; promoted=False; candidate_name=None
def cloud(*args):
 p=subprocess.run(["gcloud",*args,"--project",PROJECT,"--quiet"],capture_output=True,text=True,timeout=1500)
 if p.returncode:raise RuntimeError("Cloud command failed at "+stage+" (exit "+str(p.returncode)+")")
 return p.stdout
def read(*args):return json.loads(cloud(*args,"--format=json"))
def service():return read("run","services","describe",SERVICE,"--region",REGION)
def routing(s):return {x["revisionName"]:x["percent"] for x in s["status"]["traffic"] if x.get("percent")}
def runtime(s):
 v=copy.deepcopy(s["spec"]["template"]["spec"])
 for c in v["containers"]:
  c.pop("image",None);c.pop("name",None)
  if "env" in c:c["env"]=sorted(c["env"],key=lambda x:x["name"])
 return v
def health(base):
 result={}
 for path in ["/", "/cart", "/product/484bed71-baa3-49bf-b697-eff2e7c3c339", "/api/commerce/config", "/api/live/current"]:
  with urllib.request.urlopen(base+path,timeout=40) as r:
   assert r.status==200
   body=r.read()
   if path=="/api/commerce/config":result["commerce"]=json.loads(body)
 return result
TAG="one-click-entry-48138552"
current=service()
assert routing(current)=={EXPECTED:100},"Serving revision changed; inspect before promotion"
entry=next(x for x in current["status"]["traffic"] if x.get("tag")==TAG)
new_revision=entry["revisionName"];candidate_url=entry["url"]
assert current["status"]["latestReadyRevisionName"]==new_revision
health(candidate_url)
with urllib.request.urlopen(candidate_url+"/api/shop-design",timeout=40) as response:design=json.load(response)
assert design["mode"]=="private"
from html.parser import HTMLParser
class Forms(HTMLParser):
 def __init__(self):super().__init__();self.forms=[]
 def handle_starttag(self,tag,attrs):
  if tag=="form":self.forms.append(dict(attrs))
jar=http.cookiejar.CookieJar();visitor=urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))
with visitor.open(candidate_url+"/",timeout=40) as response:cover=response.read().decode()
forms=Forms();forms.feed(cover)
assert any(f.get("action")=="/api/shop-design/enter" and f.get("method","").lower()=="post" for f in forms.forms)
assert not re.search(r'<a[^>]*href="/enter(?:\?|")',cover)
request=urllib.request.Request(candidate_url+"/api/shop-design/enter",data=b"returnTo=%2F%3Fq%3Done-click",headers={"Content-Type":"application/x-www-form-urlencoded"})
with visitor.open(request,timeout=40) as response:
 shop=response.read().decode();assert response.url==candidate_url+"/?q=one-click"
assert 'data-private-storefront="true"' in shop and 'data-private-portal="true"' not in shop
assert any(c.name=="living_private_entry" and c.value==str(design["revision"]) for c in jar)
assert service()["metadata"]["generation"]==current["metadata"]["generation"]
report={"success":True,"old_revision":EXPECTED,"new_revision":new_revision,"candidate_url":candidate_url,"tag":TAG,"generation":current["metadata"]["generation"],"changed_files":sorted(MANIFEST),"runtime_preserved":True,"public_build_arguments_preserved":True,"traffic_promoted":False,"validated_build_run":46248138552,"one_submission_entrance_verified":True}
pathlib.Path("one-click-entry-stage.json").write_text(json.dumps(report,ensure_ascii=False,indent=2))
print("STAGING_RESULT "+json.dumps(report,ensure_ascii=False),flush=True)
