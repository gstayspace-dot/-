"""Stage representative product photos and links under the secret-shop entrance on a copy of the exact serving source. Never moves production traffic."""
import copy,hashlib,json,os,pathlib,re,shutil,stat,subprocess,tarfile,tempfile,urllib.error,urllib.request,zipfile
PROJECT="primeval-falcon-491105-i9"; REGION="asia-northeast3"; SERVICE="yeongjinsangsa"
DOMAINS=["https://yeongjinsangsa-865821327055.asia-northeast3.run.app","https://xn--oi2bm5bw2c73c.com"]
PATCH=pathlib.Path("patches/portal-products")
MANIFEST=json.loads((PATCH/"manifest.json").read_text())
TAG="portal-products-"+os.environ["GITHUB_RUN_ID"][-8:]
stage="inspection"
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
 for path in ["/","/cart","/product/484bed71-baa3-49bf-b697-eff2e7c3c339","/api/commerce/config","/api/live/current"]:
  with urllib.request.urlopen(base+path,timeout=40) as r:
   assert r.status==200
   body=r.read()
   if path=="/api/commerce/config":result["commerce"]=json.loads(body)
 return result
def status(base,path,method="GET",data=None):
 request=urllib.request.Request(base+path,method=method,data=data,headers={"Content-Type":"application/json"})
 try:
  with urllib.request.urlopen(request,timeout=40) as response:return response.status,response.url
 except urllib.error.HTTPError as error:return error.code,error.url

before=service()
serving=routing(before)
assert len(serving)==1 and list(serving.values())==[100],"Production split; inspect first: "+json.dumps(serving)
EXPECTED=next(iter(serving))
revision=read("run","revisions","describe",EXPECTED,"--region",REGION)
IMAGE=revision["spec"]["containers"][0]["image"].split("@",1)[1]
assert IMAGE.startswith("sha256:")
builds=read("builds","list","--region",REGION,"--limit","40")
matches=[b for b in builds if any(x.get("digest")==IMAGE for x in b.get("results",{}).get("images",[]))]
assert matches,"Serving build provenance missing"
original_build=read("builds","describe",matches[0]["id"],"--region",REGION)
ss=original_build.get("sourceProvenance",{}).get("resolvedStorageSource") or original_build["source"]["storageSource"]
SOURCE="gs://"+ss["bucket"]+"/"+ss["object"]+("#"+str(ss["generation"]) if ss.get("generation") else "")
assert runtime(before)==runtime({"spec":{"template":{"spec":revision["spec"]}}})
baseline=health(DOMAINS[0])
assert baseline["commerce"]=={"enabled":False,"checkoutEnabled":False,"tossEnabled":False},"This change targets the current (legacy) product system"

with tempfile.TemporaryDirectory(prefix="living-portal-products-") as td:
 root=pathlib.Path(td);archive=root/"source.archive";source=root/"source";source.mkdir()
 stage="source recovery";cloud("storage","cp",SOURCE,str(archive))
 if zipfile.is_zipfile(archive):
  with zipfile.ZipFile(archive) as z:
   for item in z.infolist():
    p=pathlib.PurePosixPath(item.filename)
    assert not p.is_absolute() and ".." not in p.parts and not stat.S_ISLNK(item.external_attr>>16)
   z.extractall(source)
 else:
  with tarfile.open(archive,"r:*") as z:z.extractall(source,filter="data")
 hashes={p.relative_to(source).as_posix():hashlib.sha256(p.read_bytes()).hexdigest() for p in source.rglob("*") if p.is_file()}
 assert hashes.get("lib/quick-options.ts")==hashlib.sha256(pathlib.Path("patches/option-name/lib/quick-options.ts").read_bytes()).hexdigest(),"Serving source is not the option-name release"
 assert hashes.get("lib/sms.ts")==hashlib.sha256(pathlib.Path("patches/lookup-sms/lib/sms.ts").read_bytes()).hexdigest(),"Serving source lost the lookup-sms release"
 assert hashes.get("lib/bundle-rules.ts")==hashlib.sha256(pathlib.Path("patches/supplier-group/lib/bundle-rules.ts").read_bytes()).hexdigest(),"Serving source is not the supplier-group release"
 assert hashes.get("app/admin/products/LegacyProductsPage.tsx")==hashlib.sha256(pathlib.Path("patches/admin-filter/app/admin/products/LegacyProductsPage.tsx").read_bytes()).hexdigest(),"Serving source is not the admin-filter release"
 assert hashes.get("public/images/one-top-ecogen-detail.jpg")==hashlib.sha256(pathlib.Path("patches/ecogen-detail/public/images/one-top-ecogen-detail.jpg").read_bytes()).hexdigest(),"Serving source lost the ecogen-detail release"
 mismatched=[path for path,expected in MANIFEST.items() if hashes.get(path) not in (expected if isinstance(expected,list) else [expected])]
 if mismatched:
  # Show how the serving file differs from the expected base (public source code only), then stop.
  import difflib,urllib.parse
  base_ref={"app/page.tsx":"patches/portal-products/base-page.tsx"}
  for path in mismatched:
   ref=base_ref.get(path)
   expected_text=pathlib.Path(ref).read_text(encoding="utf-8") if ref else urllib.request.urlopen("https://raw.githubusercontent.com/gstayspace-dot/-/live-source/"+urllib.parse.quote(path),timeout=30).read().decode("utf-8")
   serving=(source/path).read_text(encoding="utf-8") if (source/path).exists() else ""
   diff=list(difflib.unified_diff(expected_text.replace(chr(13),"").splitlines(),serving.replace(chr(13),"").splitlines(),"expected","serving",n=1,lineterm=""))
   print("::notice title=diff "+path+"::"+(" ‖ ".join(diff[:60])[:3500] or "line endings only"),flush=True)
  raise RuntimeError("Serving source differs for: "+", ".join(mismatched))
 for path,expected_hash in MANIFEST.items():
  # Same content either way: the file was uploaded once with Windows (CRLF) line endings and never patched since.
  allowed=expected_hash if isinstance(expected_hash,list) else [expected_hash]
  assert hashes.get(path) in allowed,"Source changed for "+path+" ("+str(hashes.get(path))+")"
  print(("New file " if expected_hash is None else "Base matched ")+path,flush=True)
  target=source/path;target.parent.mkdir(parents=True,exist_ok=True)
  target.write_bytes((PATCH/path).read_bytes())
 after={p.relative_to(source).as_posix():hashlib.sha256(p.read_bytes()).hexdigest() for p in source.rglob("*") if p.is_file()}
 assert {p for p in set(hashes)|set(after) if hashes.get(p)!=after.get(p)}==set(MANIFEST)
 assert service()["metadata"]["generation"]==before["metadata"]["generation"],"Concurrent deployment"
 print("Verified exact serving source; scoped changes: "+",".join(sorted(MANIFEST)),flush=True)

 stage="validate source"
 check_source=root/"typecheck"
 shutil.copytree(source,check_source,ignore=shutil.ignore_patterns("node_modules",".next",".git"))
 subprocess.run(["npm","ci","--ignore-scripts","--no-audit","--no-fund"],cwd=check_source,stdout=subprocess.DEVNULL,check=True,timeout=300)
 checked=subprocess.run(["npx","tsc","--noEmit","--incremental","false"],cwd=check_source,capture_output=True,text=True,timeout=240)
 if checked.returncode:print(checked.stdout+checked.stderr,flush=True);raise RuntimeError("TypeScript validation failed")
 print("Full source TypeScript check passed",flush=True)
 lint=subprocess.run(["npx","next","lint","--no-cache"],cwd=check_source,capture_output=True,text=True,timeout=180)
 if lint.returncode:print(lint.stdout+lint.stderr,flush=True);raise RuntimeError("Full source lint validation failed")
 print("Full source lint check passed",flush=True)
 for test in ["patches/admin-filter/test.cjs","patches/supplier-group/test.cjs","patches/search-drag/test.cjs","patches/search-move/test.cjs","patches/option-name/test.cjs","patches/lookup-sms/test.cjs","patches/orders-speed/test.cjs","patches/address-type/test.cjs","patches/product-image/test.cjs","patches/back-exit/test.cjs","patches/bundle-order/test.cjs"]:
  subprocess.run(["node",str(pathlib.Path(test).resolve()),str(check_source)],check=True,timeout=60)
 subprocess.run(["node",str(pathlib.Path("patches/quick-options/test.cjs").resolve()),str(check_source)],check=True,timeout=60)

 stage="build candidate"
 # Reproduce the serving image's public (browser-visible) Docker build arguments; never read server secrets.
 substitutions={**original_build.get("substitutions",{}),"PROJECT_ID":PROJECT}
 def resolve(value):
  value=re.sub(r"\$\{([A-Za-z0-9_]+)\}",lambda m:substitutions.get(m[1],m[0]),value)
  value=re.sub(r"\$([A-Za-z0-9_]+)",lambda m:substitutions.get(m[1],m[0]),value)
  assert "$" not in value,"Unresolved original public build argument"
  return value
 dockerfile=(source/"Dockerfile").read_text(encoding="utf-8")
 declared=dict((key,default or "") for key,default in re.findall(r"^ARG (NEXT_PUBLIC_[A-Z0-9_]+)(?:=([^\n]*))?$",dockerfile,re.M))
 public_args=dict(declared)
 for step in original_build["steps"]:
  args=step.get("args",[])
  step_env={x.split("=",1)[0]:resolve(x.split("=",1)[1]) for x in step.get("env",[]) if "=" in x and x.startswith("NEXT_PUBLIC_")}
  for i,arg in enumerate(args):
   value=args[i+1] if arg=="--build-arg" and i+1<len(args) else arg.split("=",1)[1] if arg.startswith("--build-arg=") else None
   if value:
    key,sep,content=value.partition("=")
    if key in declared:public_args[key]=resolve(content) if sep else step_env.get(key,"")
 assert public_args.get("NEXT_PUBLIC_SUPABASE_URL") and public_args.get("NEXT_PUBLIC_SUPABASE_ANON_KEY"),"Original public Supabase build settings unavailable"
 assert all(key.startswith("NEXT_PUBLIC_") for key in public_args)
 image_tag="asia-northeast3-docker.pkg.dev/"+PROJECT+"/cloud-run-source-deploy/"+SERVICE+":portal-products-"+os.environ["GITHUB_RUN_ID"]
 args=["build","-t",image_tag]
 for key in public_args:args+=["--build-arg",key]
 args+=["."]
 build_config={"steps":[{"name":"gcr.io/cloud-builders/docker","args":args,"env":[key+"="+value for key,value in public_args.items()]}],"images":[image_tag],"options":{"logging":"CLOUD_LOGGING_ONLY"}}
 if original_build.get("serviceAccount"):build_config["serviceAccount"]=original_build["serviceAccount"]
 config_file=root/"cloudbuild.json";config_file.write_text(json.dumps(build_config),encoding="utf-8")
 cloud("builds","submit",str(source),"--config",str(config_file),"--region",REGION)
 assert service()["metadata"]["generation"]==before["metadata"]["generation"],"Concurrent deployment during build"

 stage="deploy staged candidate (no traffic)"
 stale=[x["tag"] for x in service()["status"]["traffic"] if str(x.get("tag","")).startswith("portal-products-") and not x.get("percent")]
 if stale:cloud("run","services","update-traffic",SERVICE,"--region",REGION,"--remove-tags",",".join(stale));print("Removed earlier staged tags: "+",".join(stale),flush=True)
 assert routing(service())=={EXPECTED:100}
 cloud("run","deploy",SERVICE,"--image",image_tag,"--region",REGION,"--no-traffic","--tag",TAG)
 candidate=service();candidate_name=candidate["status"]["latestReadyRevisionName"]
 assert candidate_name!=EXPECTED and routing(candidate)=={EXPECTED:100},"Production traffic must not move during staging"
 assert runtime(candidate)==runtime(before),"Unrelated runtime setting changed"
 candidate_url=next(x["url"] for x in candidate["status"]["traffic"] if x.get("tag")==TAG)

 stage="candidate validation"
 assert health(candidate_url)==baseline,"Public configuration changed"
 code,_=status(candidate_url,"/api/products/484bed71-baa3-49bf-b697-eff2e7c3c339/quick-options","PUT",b'{"version":"{}","rows":[]}')
 assert code in (401,307,302),"Option saving must require administrator login (got "+str(code)+")"
 code,_=status(candidate_url,"/api/products/reorder","POST",b'{"productId":"484bed71-baa3-49bf-b697-eff2e7c3c339","targetIndex":0}')
 assert code in (401,307,302),"Reordering must require administrator login (got "+str(code)+")"
 code,_=status(candidate_url,"/api/products?includeHidden=true&listOnly=true&paged=true&group=general&q=%EC%89%AC%EC%A0%A4")
 assert code==401,"Admin product search must require administrator login (got "+str(code)+")"
 code,_=status(candidate_url,"/api/admin/orders")
 assert code==401,"Admin order list must require administrator login (got "+str(code)+")"
 code,_=status(candidate_url,"/api/admin/orders/export?from=2026-12-01&to=2026-12-08&supplier=all")
 assert code==401,"Purchase-order export must require administrator login (got "+str(code)+")"
 code,url=status(candidate_url,"/admin/products")
 assert "/admin/login" in url,"Admin product page must stay behind login"
 with urllib.request.urlopen(candidate_url+"/product/484bed71-baa3-49bf-b697-eff2e7c3c339",timeout=40) as response:assert response.status==200
 with urllib.request.urlopen(candidate_url+"/my-orders",timeout=40) as response:assert response.status==200
 with urllib.request.urlopen(candidate_url+"/api/products/484bed71-baa3-49bf-b697-eff2e7c3c339/configuration",timeout=40) as response:assert "config" in json.load(response)
 YETI={"User-Agent":"Mozilla/5.0 (compatible; Yeti/1.1; +https://naver.me/spd)"}
 with urllib.request.urlopen(urllib.request.Request(candidate_url+"/",headers=YETI),timeout=40) as response:
  assert re.findall(r'<meta property="og:image" content="([^"]+)"',response.read().decode("utf-8"))==["https://xn--oi2bm5bw2c73c.com/og/home.jpg"],"Homepage image must stay fixed"
 # A database-stored image, an http supplier image and a Naver CDN WebP image.
 for pid in ["061590bb-699c-4b54-bde6-5f9a1c040c02","c320f639-471b-4961-bee4-786935cd545c","484bed71-baa3-49bf-b697-eff2e7c3c339"]:
  with urllib.request.urlopen(urllib.request.Request(candidate_url+"/product/"+pid,headers=YETI),timeout=40) as response:
   tags=re.findall(r'<meta property="og:image" content="([^"]+)"',response.read().decode("utf-8"))
  assert tags==["https://xn--oi2bm5bw2c73c.com/og/product/"+pid+".jpg"],"Product image tag: "+json.dumps(tags)
  request=urllib.request.Request(candidate_url+"/og/product/"+pid+".jpg",headers=YETI)
  with urllib.request.urlopen(request,timeout=40) as response:
   assert response.status==200 and response.url.endswith(pid+".jpg"),"Product image must be served directly"
   kind=response.headers.get("Content-Type","");body=response.read()
  assert kind.startswith("image/") and len(body)>1000,"Product image bytes: "+kind
  if pid=="484bed71-baa3-49bf-b697-eff2e7c3c339":assert kind=="image/jpeg","Naver CDN image must come back as JPEG"
  print("Product image "+pid+" "+kind+" "+str(len(body))+" bytes",flush=True)
 code,_=status(candidate_url,"/og/product/00000000-0000-0000-0000-000000000003.jpg")
 assert code==404,"Registry rows must not be served"
 for base in DOMAINS:assert health(base)==baseline,"Production health changed during staging"
 with urllib.request.urlopen(urllib.request.Request(candidate_url+"/",headers=YETI),timeout=40) as response:home=response.read().decode("utf-8")
 assert 'data-private-portal="true"' in home,"Secret entrance must stay the first screen"
 assert home.index('data-private-portal="true"')<home.index('data-portal-products="true"'),"Products must follow the entrance"
 pictures=re.findall(r'<img class="[^"]*" src="(https://xn--oi2bm5bw2c73c\.com/og/product/[0-9a-f-]{36}\.jpg)" alt="([^"]+)"',home)
 links=re.findall(r'href="/product/([0-9a-f-]{36})"',home)
 assert len(pictures)>=4 and len(links)>=len(pictures),"Representative product photos missing: "+str(len(pictures))
 print("Entrance page carries "+str(len(pictures))+" product photos and "+str(len(links))+" product links",flush=True)
 for url,_ in pictures[:4]:
  local=candidate_url+url[len("https://xn--oi2bm5bw2c73c.com"):]
  with urllib.request.urlopen(urllib.request.Request(local,headers=YETI),timeout=40) as response:
   assert response.status==200 and response.headers.get("Content-Type","").startswith("image/") and len(response.read())>1000,"Product photo not served: "+url
 with urllib.request.urlopen(urllib.request.Request(candidate_url+"/",headers=YETI),timeout=40) as response:
  meta=re.findall(r'<meta property="og:image" content="([^"]+)"',response.read().decode("utf-8"))
 assert meta==["https://xn--oi2bm5bw2c73c.com/og/home.jpg"],"Homepage image must stay fixed"
 with urllib.request.urlopen(candidate_url+"/images/one-top-ecogen-detail.jpg",timeout=60) as response:assert response.status==200
 print("Candidate health matches production; option saving, reordering and admin page require login; production untouched",flush=True)
 report={"success":True,"old_revision":EXPECTED,"new_revision":candidate_name,"candidate_url":candidate_url,"tag":TAG,"generation":candidate["metadata"]["generation"],"changed_files":sorted(MANIFEST),"runtime_preserved":True,"public_build_arguments_preserved":True,"traffic_promoted":False,"database_writes":0}
 pathlib.Path("portal-products-stage.json").write_text(json.dumps(report,ensure_ascii=False,indent=2))
 print("STAGING_RESULT "+json.dumps(report,ensure_ascii=False),flush=True)
