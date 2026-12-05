"""Export the exact source of the revision serving 100% of production to a read-only reference branch.
MODE=inspect prints a file inventory and a secret/personal-data scan and pushes nothing.
MODE=publish pushes the cleaned tree as a single orphan commit to the branch named in BRANCH; never main."""
import base64,hashlib,json,os,pathlib,re,shutil,stat,subprocess,tarfile,tempfile,zipfile
PROJECT="primeval-falcon-491105-i9"; REGION="asia-northeast3"; SERVICE="yeongjinsangsa"
MODE=os.environ["MODE"]; BRANCH=os.environ.get("BRANCH","live-source")
assert MODE in ("inspect","publish") and BRANCH not in ("main","master","fix/product-cart-confirm")
def cloud(*args):
 p=subprocess.run(["gcloud",*args,"--project",PROJECT,"--quiet"],capture_output=True,text=True,timeout=600)
 if p.returncode:raise RuntimeError("Cloud command failed: "+" ".join(args[:3]))
 return p.stdout
def read(*args):return json.loads(cloud(*args,"--format=json"))

svc=read("run","services","describe",SERVICE,"--region",REGION)
serving={x["revisionName"]:x["percent"] for x in svc["status"]["traffic"] if x.get("percent")}
assert len(serving)==1 and list(serving.values())==[100],"Traffic split"
REV=next(iter(serving))
image=read("run","revisions","describe",REV,"--region",REGION)["spec"]["containers"][0]["image"].split("@",1)[1]
builds=read("builds","list","--region",REGION,"--limit","40")
match=[b for b in builds if any(x.get("digest")==image for x in b.get("results",{}).get("images",[]))]
assert match,"Serving build provenance missing"
build=read("builds","describe",match[0]["id"],"--region",REGION)
ss=build.get("sourceProvenance",{}).get("resolvedStorageSource") or build["source"]["storageSource"]
SOURCE="gs://"+ss["bucket"]+"/"+ss["object"]+("#"+str(ss["generation"]) if ss.get("generation") else "")

# Never exported: local secrets, build output, dependencies, VCS data, archives and data dumps.
EXCLUDE_DIRS={"node_modules",".next",".git",".claude",".agents",".vercel","out","scripts"}  # scripts/: local test and preview helpers with test credentials; not part of the site
def excluded(rel):
 parts=pathlib.PurePosixPath(rel).parts;name=parts[-1]
 if any(p in EXCLUDE_DIRS for p in parts[:-1]):return "dir"
 if name.startswith(".env") and name not in (".env.example",".env.production"):return "env"
 if re.search(r"\.(zip|tar|gz|tgz|sql|dump|bak|log|xlsx|xls|csv|pem|key|p12|pfx|tsbuildinfo)$",name,re.I):return "data/archive"
 if name in ("tsconfig.tsbuildinfo",".DS_Store","Thumbs.db"):return "junk"
 return None

def jwt_role(token):
 try:
  body=token.split(".")[1];body+="="*(-len(body)%4)
  return json.loads(base64.urlsafe_b64decode(body)).get("role")
 except Exception:return None
SECRET=[("private key",re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----")),("stripe/toss live key",re.compile(r"\b(sk|live_sk|live_gsk)_[A-Za-z0-9]{12,}")),
 ("aws key",re.compile(r"AKIA[0-9A-Z]{16}")),("github token",re.compile(r"gh[pousr]_[A-Za-z0-9]{30,}")),("slack token",re.compile(r"xox[abpr]-[A-Za-z0-9-]{10,}")),
 ("google api key",re.compile(r"AIza[0-9A-Za-z_-]{35}")),("hard-coded secret assignment",re.compile(r"(?i)(secret|password|passwd|api_?key|token)['\"]?\s*[:=]\s*['\"][^'\"\s]{12,}['\"]"))]
JWT=re.compile(r"eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}")
PHONE=re.compile(r"01[016789]-?\d{3,4}-?\d{4}")

import urllib.request
PUBLIC_PHONES=set()
for path in ["/","/policy/refund","/policy/terms","/policy/privacy"]:
 try:
  with urllib.request.urlopen("https://xn--oi2bm5bw2c73c.com"+path,timeout=30) as r:PUBLIC_PHONES|={re.sub(r"\D","",x) for x in PHONE.findall(r.read().decode("utf-8","replace"))}
 except Exception:pass
print("Phone numbers shown on the public site:",len(PUBLIC_PHONES))

with tempfile.TemporaryDirectory() as td:
 root=pathlib.Path(td);archive=root/"source.archive";src=root/"src";src.mkdir()
 cloud("storage","cp",SOURCE,str(archive))
 if zipfile.is_zipfile(archive):
  with zipfile.ZipFile(archive) as z:
   for item in z.infolist():
    p=pathlib.PurePosixPath(item.filename)
    assert not p.is_absolute() and ".." not in p.parts and not stat.S_ISLNK(item.external_attr>>16)
   z.extractall(src)
 else:
  with tarfile.open(archive,"r:*") as z:z.extractall(src,filter="data")
 files=sorted(p.relative_to(src).as_posix() for p in src.rglob("*") if p.is_file())
 addr=src/"app/components/AddressSearchInput.tsx"
 assert addr.exists() and hashlib.sha256(addr.read_bytes()).hexdigest()==hashlib.sha256(pathlib.Path("patches/address-type/app/components/AddressSearchInput.tsx").read_bytes()).hexdigest(),"Serving source is not the latest (address-type) release"
 dropped={};kept=[]
 for rel in files:
  why=excluded(rel)
  if why:dropped.setdefault(why,[]).append(rel)
  else:kept.append(rel)
 secrets=[];phones=[];big=[];data_files=[]
 for rel in kept:
  b=(src/rel).read_bytes()
  if len(b)>1_000_000:big.append((rel,len(b)))
  if re.search(r"\.(json|txt|md)$",rel) and not rel.startswith(("app/","lib/","public/","supabase/")) and rel not in ("package.json","package-lock.json","tsconfig.json"):data_files.append((rel,len(b)))
  if b[:4] in (b"\x89PNG",b"\xff\xd8\xff\xe0",b"\xff\xd8\xff\xe1",b"GIF8") or b"\x00" in b[:2000]:continue
  t=b.decode("utf-8","replace")
  for name,rx in SECRET:
   if rx.search(t):secrets.append((rel,name))
  for tok in JWT.findall(t):
   role=jwt_role(tok)
   if role!="anon":secrets.append((rel,"jwt role="+str(role)))
  found={re.sub(r"\D","",x) for x in PHONE.findall(t)}
  if found:phones.append((rel,{"public":len(found&PUBLIC_PHONES),"not_public":len(found-PUBLIC_PHONES),"placeholder":len({x for x in found if re.fullmatch(r"01\d(0{7,8}|1234\d{4}|\d{3,4}0000)",x)})}))
 print("Serving revision:",REV)
 print("Files in serving source:",len(files),"kept:",len(kept))
 for why,lst in dropped.items():print("DROPPED",why,len(lst),"e.g.",", ".join(lst[:15]))
 print("TOP-LEVEL:",", ".join(sorted({r.split("/")[0] for r in kept})))
 print("DATA-LIKE FILES:",json.dumps(data_files,ensure_ascii=False))
 print("LARGE FILES:",json.dumps(big,ensure_ascii=False))
 print("SECRET HITS (paths only):",json.dumps(secrets,ensure_ascii=False))
 print("PHONE NUMBER FILES (distinct count):",json.dumps(phones,ensure_ascii=False))
 if MODE=="inspect":raise SystemExit(0)

 assert not secrets,"Secret-like content found; nothing pushed"
 allowed_phone_files=set(json.loads(os.environ.get("ALLOWED_PHONE_FILES","[]")))
 assert {r for r,_ in phones}<=allowed_phone_files,"Unreviewed phone numbers found; nothing pushed"
 out=root/"out";out.mkdir()
 for rel in kept:
  d=out/rel;d.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(src/rel,d)
 (out/"LIVE_SOURCE.md").write_text(
  "# 운영 소스 참고본 (읽기 전용)\n\n"
  "- 이 브랜치는 리빙라방.com 에서 지금 100% 서비스 중인 Cloud Run 리비전 `"+REV+"` 의 실제 빌드 원본입니다.\n"
  "- 비밀값 파일(.env.local 등), node_modules, 빌드 결과물은 뺐습니다.\n"
  "- `main` 브랜치는 2026-08 의 오래된 코드이며, push 하면 자동 배포되어 운영이 되돌아갑니다. `main` 에 push 하지 마세요.\n"
  "- 실제 변경은 `fix/product-cart-confirm` 브랜치의 `patches/<이름>/` 방식으로 후보 배포 → 승인 후 반영합니다.\n",encoding="utf-8")
 g=lambda *a:subprocess.run(["git",*a],cwd=out,check=True)
 g("init","-q","-b",BRANCH);g("config","user.name","github-actions[bot]");g("config","user.email","41898282+github-actions[bot]@users.noreply.github.com")
 g("add","-A");g("commit","-q","-m","Live production source of "+REV+" (read-only reference; secrets and build output excluded)")
 url="https://x-access-token:"+os.environ["GH_TOKEN"]+"@github.com/"+os.environ["GITHUB_REPOSITORY"]+".git"
 g("push","-q","--force",url,"HEAD:refs/heads/"+BRANCH)
 print("PUBLISHED",BRANCH,REV,len(kept),"files")
