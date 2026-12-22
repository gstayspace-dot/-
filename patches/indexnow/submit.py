"""Tell Naver (IndexNow) about new or changed pages of 리빙라방 — no login needed.

Usage:
  python submit.py                      # every <loc> in the live sitemap.xml
  python submit.py /sanrio /brand/네오플램 # only these paths (or full https://리빙라방.com/... URLs)
  python submit.py --dry-run            # list what would be sent

The key is public by design (IndexNow checks it against https://<host>/<key>.txt).
Naver: 200 = received, 202 = received (key check pending), 403 = key file missing, 422 = URL not on this host, 429 = too often.
"""
import json,re,sys,urllib.error,urllib.parse,urllib.request
HOST="xn--oi2bm5bw2c73c.com";ORIGIN="https://"+HOST
KEY="9491ab5899826899125f4e2942187b56"
ENDPOINT="https://searchadvisor.naver.com/indexnow"
args=[a for a in sys.argv[1:] if a!="--dry-run"];dry="--dry-run" in sys.argv
def fetch(url):
 with urllib.request.urlopen(urllib.request.Request(url,headers={"User-Agent":"livinglabang-indexnow"}),timeout=60) as r:return r.read().decode("utf-8")
assert fetch(ORIGIN+"/"+KEY+".txt").strip()==KEY,"Key file is not live yet: "+ORIGIN+"/"+KEY+".txt"
if args:
 urls=[]
 for a in args:
  if a.startswith("http"):u=urllib.parse.urlsplit(a);a=u.path+(("?"+u.query) if u.query else "")
  urls.append(ORIGIN+urllib.parse.quote(a if a.startswith("/") else "/"+a,safe="/?=&%"))
else:
 urls=[u.replace("&amp;","&") for u in re.findall(r"<loc>([^<]+)</loc>",fetch(ORIGIN+"/sitemap.xml"))]
urls=[u for u in dict.fromkeys(urls) if u.startswith(ORIGIN)]
print(str(len(urls))+" URLs",flush=True)
for u in urls[:10]:print("  "+urllib.parse.unquote(u))
if len(urls)>10:print("  ...")
if dry or not urls:sys.exit(0)
for i in range(0,len(urls),10000):
 body=json.dumps({"host":HOST,"key":KEY,"keyLocation":ORIGIN+"/"+KEY+".txt","urlList":urls[i:i+10000]}).encode()
 req=urllib.request.Request(ENDPOINT,data=body,method="POST",headers={"Content-Type":"application/json; charset=utf-8"})
 try:
  with urllib.request.urlopen(req,timeout=60) as r:code=r.status;text=r.read().decode("utf-8","replace")
 except urllib.error.HTTPError as e:code=e.code;text=e.read().decode("utf-8","replace")
 print("Naver IndexNow -> "+str(code)+" "+text[:300],flush=True)
 if code not in (200,202):sys.exit(1)
