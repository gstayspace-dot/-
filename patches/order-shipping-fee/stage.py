"""Stage order-shipping-fee: 관리자 직접 주문 can set the delivery fee per 배송처 for that order. Owner request 2026-12-25. Never moves production traffic."""
import copy,hashlib,json,os,pathlib,re,shutil,stat,subprocess,tarfile,tempfile,urllib.error,urllib.request,zipfile
PROJECT="primeval-falcon-491105-i9"; REGION="asia-northeast3"; SERVICE="yeongjinsangsa"
DOMAINS=["https://yeongjinsangsa-865821327055.asia-northeast3.run.app","https://xn--oi2bm5bw2c73c.com"]
PATCH=pathlib.Path("patches/order-shipping-fee")
GSC_FILE="googlec6136b2e1a32e293.html"
EDITS=json.loads((PATCH/"edits.json").read_text(encoding="utf-8"))
NEW_TITLE="리빙라방 | 브랜드 주방용품 폐쇄몰"
NEW_DESC="네오플램·실버스타·테팔·코렐 등 인기 브랜드 주방용품 특가 폐쇄몰 리빙라방. 산리오 정품 최저가도 가입 없이 바로 만나보세요."
INDEXNOW_KEY="9491ab5899826899125f4e2942187b56"
NEW_FILES=["app/admin/orders/ShippingFeeEditor.tsx"]
DIFF_FILES=[]
HK="public/og/sanrio-hellokitty.jpg"
HK_URL="https://xn--oi2bm5bw2c73c.com/og/sanrio-hellokitty.jpg"
REPLACE_FILES=[]
MANIFEST={**EDITS,**{p:None for p in NEW_FILES+REPLACE_FILES+DIFF_FILES}}
assert len(MANIFEST)==6,MANIFEST
TAG="order-shipping-fee-"+os.environ["GITHUB_RUN_ID"][-8:]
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

with tempfile.TemporaryDirectory(prefix="living-order-shipping-fee-") as td:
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
 assert hashes.get("lib/sms.ts")==hashlib.sha256(pathlib.Path("patches/lookup-sms/lib/sms.ts").read_bytes()).hexdigest(),"Serving source lost the lookup-sms release"
 assert "입력하고 검색을 눌러주세요".encode() in (source/"app/components/AddressSearchInput.tsx").read_bytes(),"Serving source is not the address-quiet release"
 assert b"async function downloadSupplierSheets()" in (source/"app/admin/orders/LegacyOrdersPage.tsx").read_bytes() and (source/"app/api/admin/orders/export/route.ts").read_bytes().replace(b"\r\n",b"\n")==pathlib.Path("patches/supplier-split/app/api/admin/orders/export/route.ts").read_bytes().replace(b"\r\n",b"\n"),"Serving source is not the supplier-split release"
 assert b"supplierFilter" in (source/"app/admin/products/LegacyProductsPage.tsx").read_bytes() and b"brandFilter" in (source/"app/admin/products/LegacyProductsPage.tsx").read_bytes(),"Serving source is not the admin 배송처 filter release"
 assert hashes.get("public/images/one-top-ecogen-detail.jpg")==hashlib.sha256(pathlib.Path("patches/ecogen-detail/public/images/one-top-ecogen-detail.jpg").read_bytes()).hexdigest(),"Serving source lost the ecogen-detail release"
 assert b"PortalProducts" not in (source/"app/page.tsx").read_bytes() and b"PrivatePortal" in (source/"app/page.tsx").read_bytes(),"Serving source is not the portal-remove release"
 assert b"order-sheet-prints" in (source/"app/api/admin/orders/printed/route.ts").read_bytes(),"Serving source is not the order-mark-shared release"
 assert "발주처별 다운로드 saves each file under the 거래처명".encode() in (source/"app/admin/orders/LegacyOrdersPage.tsx").read_bytes(),"Serving source is not the supplier-filename release"
 assert b"keepDisplayNames" in (source/"lib/cart-store.ts").read_bytes(),"Serving source is not the option-display release"
 assert b"sanrioCharacterMatches" in (source/"app/api/catalog/route.ts").read_bytes() and b"data-sanrio-characters" in (source/"app/StorefrontPage.tsx").read_bytes(),"Serving source is not the daangn-sanrio release"
 assert b"quickAddonName" in (source/"lib/quick-options.ts").read_bytes(),"Serving source is not the addon-name release"
 assert b"withBrand" in (source/"app/components/ConfiguredPurchase.tsx").read_bytes(),"Serving source is not the addon-brand release"
 assert b"representativeIsChoice" in (source/"app/components/ConfiguredPurchase.tsx").read_bytes(),"Serving source is not the option-soldout release"
 assert b"enterButtonCover" in (source/"app/components/PrivatePortal.tsx").read_bytes(),"Serving source lost the policy-entry release"
 assert hashes.get("lib/payapp-admin-notice.ts")==hashlib.sha256(pathlib.Path("patches/card-admin-sms/lib/payapp-admin-notice.ts").read_bytes()).hexdigest(),"Serving source lost the card-admin-sms release"
 assert hashes.get("public/og/home.jpg")==hashlib.sha256(pathlib.Path("patches/home-image/public/og/home.jpg").read_bytes()).hexdigest(),"Serving source lost the home-image release"
 assert hashes.get("app/icon.png")==hashlib.sha256(pathlib.Path("patches/site-icon/app/icon.png").read_bytes()).hexdigest(),"Serving source lost the site-icon release"
 assert b"<image:loc>" in (source/"app/sitemap.xml/route.ts").read_bytes() or b"image:image" in (source/"app/sitemap.xml/route.ts").read_bytes(),"Serving source lost the image-seo release"
 if os.environ.get("INSPECT"):
  hits=sorted(p.relative_to(source).as_posix() for p in source.rglob("*.ts*") if "node_modules" not in p.parts and re.search(rb"shippingFee|\xeb\xb0\xb0\xec\x86\xa1\xeb\xb9\x84",p.read_bytes()))
  print("::notice title=candidates::"+", ".join(hits),flush=True)
  import base64,zlib,io
  buf=io.BytesIO()
  with tarfile.open(fileobj=buf,mode="w") as tf:
   for path in os.environ["INSPECT"].split(","):
    if (source/path).is_file():tf.add(source/path,arcname=path)
    else:print("::notice title=missing::"+path,flush=True)
  blob=base64.b64encode(zlib.compress(buf.getvalue(),9)).decode()
  for i in range(0,len(blob),3800):print("::notice title=blob "+str(i//3800)+"::"+blob[i:i+3800],flush=True)
  raise SystemExit(0)
 # Serving source must already carry the naver-seo-og-fix release.
 home=(source/"public/og/home.jpg").read_bytes()
 assert (source/"public/og/home-v2.jpg").read_bytes()==home,"Serving source is not the og-fix release (home-v2.jpg)"
 for path,needle in [("app/page.tsx",'src="/og/home-v2.jpg"'),("app/living-live/page.tsx","canonical"),("lib/structured-data.ts","/og/home-v2.jpg"),("lib/search-product-metadata.ts","/og/home-v2.jpg"),("app/StorefrontPage.tsx","CatalogLoadError"),("app/sitemap.xml/route.ts","/og/home-v2.jpg"),("app/components/SeoCollection.tsx","/api/products/")]:
  assert needle in (source/path).read_text(encoding="utf-8"),"Serving source is not the og-fix release: "+path+" missing "+needle
 assert (source/"public"/(INDEXNOW_KEY+".txt")).read_bytes().strip()==INDEXNOW_KEY.encode(),"Serving source lost the indexnow release"
 HAS_GSC=(source/"public"/GSC_FILE).is_file();assert HAS_GSC,"Serving source lost the gsc-verify release"
 hk=(source/HK).read_bytes() if (source/HK).is_file() else b""
 assert len(hk)==267550 and hashlib.sha1(b"blob 267550\0"+hk).hexdigest()=="6b42036e665253bc214e6c435066f740951eca78","Serving source lost the sanrio-og release"
 assert b"HELLO_KITTY_OG" in (source/"app/sanrio/page.tsx").read_bytes() and b"HELLO_KITTY_OG" in (source/"app/sanrio/[character]/page.tsx").read_bytes(),"Serving source lost the sanrio-og release (pages)"
 assert "브랜드 주방용품 폐쇄몰" in (source/"lib/search-product-metadata.ts").read_text(encoding="utf-8"),"Serving source is not the home search text release"
 assert (source/"app/api/admin/order-products/route.ts").read_bytes().replace(b"\r\n",b"\n")==pathlib.Path("patches/order-options/app/api/admin/order-products/route.ts").read_bytes().replace(b"\r\n",b"\n") and b"data-order-result-count" in (source/"app/admin/orders/OrderEntry.tsx").read_bytes(),"Serving source is not the order-options release"
 assert b"cache: 'no-store'" in (source/"lib/receipt-db.ts").read_bytes(),"Serving source is not the fresh-search release"
 # Exact text edits on the serving files: each old text must appear exactly the expected number of times.
 import difflib
 for path,edits in EDITS.items():
  target=source/path;assert target.is_file(),"Missing "+path
  raw=target.read_bytes();crlf=b"\r\n" in raw
  text=raw.decode("utf-8").replace("\r\n","\n");original=text
  for old,new,count in edits:
   if old=="@@APPEND@@":
    text=text if text.endswith("\n") else text+"\n"
    assert new not in text,"Already appended in "+path
    text+=new;continue
   found=text.count(old)
   # A list means "any of these": the serving file may already carry this wording (metadata was renamed earlier).
   assert found in (count if isinstance(count,list) else [count]),path+": expected "+str(count)+" of "+old+", found "+str(found)
   text=text.replace(old,new)
  diff=[l for l in difflib.unified_diff(original.splitlines(),text.splitlines(),lineterm="",n=0) if l[:1] in "+-" and not l.startswith(("+++","---"))]
  print("::notice title=edit "+path+"::"+" ‖ ".join(diff)[:3000],flush=True)
  target.write_bytes((text.replace("\n","\r\n") if crlf else text).encode("utf-8"))
 for path in REPLACE_FILES:
  assert (source/path).is_file(),"Missing "+path
  (source/path).write_bytes((PATCH/path).read_bytes());print("Replaced "+path,flush=True)
 for path in NEW_FILES:
  assert not (source/path).exists(),"New file already exists: "+path
  (source/path).parent.mkdir(parents=True,exist_ok=True);(source/path).write_bytes((PATCH/path).read_bytes());print("New file "+path,flush=True)
 page=(source/"app/StorefrontPage.tsx").read_text(encoding="utf-8")
 assert page.count("캐릭터별로 보기")==1 and page.count("data-menu-avoid")==2,"Serving source is not the sanrio-char-title release"
 assert "리빙라방에서 상품 사진과 상세정보를 확인하세요" not in (source/"lib/search-product-metadata.ts").read_text(encoding="utf-8"),"Generic product description must be gone"
 assert (source/"app/sanrio/page.tsx").is_file() and b"collectionPaths" in (source/"app/sitemap.xml/route.ts").read_bytes(),"Serving source is not the seo-pages release"
 after={p.relative_to(source).as_posix():hashlib.sha256(p.read_bytes()).hexdigest() for p in source.rglob("*") if p.is_file()}
 assert {p for p in set(hashes)|set(after) if hashes.get(p)!=after.get(p)}==set(MANIFEST)
 assert service()["metadata"]["generation"]==before["metadata"]["generation"],"Concurrent deployment"
 print("Verified serving source; edited: "+",".join(sorted(MANIFEST)),flush=True)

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
 for test in ["patches/order-shipping-fee/test.cjs","patches/fresh-search/test.cjs","patches/order-options/test.cjs","patches/admin-filter/test.cjs","patches/addon-name/test.cjs","patches/addon-brand/test.cjs","patches/option-display/test.cjs","patches/supplier-filename/test.cjs","patches/search-drag/test.cjs","patches/search-move/test.cjs","patches/option-name/test.cjs","patches/lookup-sms/test.cjs","patches/orders-speed/test.cjs","patches/address-korean/popup-test.cjs","patches/product-image/test.cjs","patches/back-exit/test.cjs","patches/bundle-order/test.cjs"]:
  subprocess.run(["node",str(pathlib.Path(test).resolve()),str(check_source)],check=True,timeout=60)
 subprocess.run(["node",str(pathlib.Path("patches/quick-options/test.cjs").resolve()),str(check_source)],check=True,timeout=60)
 subprocess.run(["node","scripts/test-traffic-daangn.cjs"],cwd=check_source,env={**os.environ,"NODE_PATH":str(check_source/"node_modules")},check=True,timeout=60)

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
 image_tag="asia-northeast3-docker.pkg.dev/"+PROJECT+"/cloud-run-source-deploy/"+SERVICE+":order-shipping-fee-"+os.environ["GITHUB_RUN_ID"]
 args=["build","-t",image_tag]
 for key in public_args:args+=["--build-arg",key]
 args+=["."]
 build_config={"steps":[{"name":"gcr.io/cloud-builders/docker","args":args,"env":[key+"="+value for key,value in public_args.items()]}],"images":[image_tag],"options":{"logging":"CLOUD_LOGGING_ONLY"}}
 if original_build.get("serviceAccount"):build_config["serviceAccount"]=original_build["serviceAccount"]
 config_file=root/"cloudbuild.json";config_file.write_text(json.dumps(build_config),encoding="utf-8")
 cloud("builds","submit",str(source),"--config",str(config_file),"--region",REGION)
 assert service()["metadata"]["generation"]==before["metadata"]["generation"],"Concurrent deployment during build"

 stage="deploy staged candidate (no traffic)"
 stale=[x["tag"] for x in service()["status"]["traffic"] if str(x.get("tag","")).startswith("order-shipping-fee-") and not x.get("percent")]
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
 code,_=status(candidate_url,"/api/products?includeHidden=true&listOnly=true&paged=true&group=general&supplier=default")
 assert code==401,"Admin 배송처 filter must require administrator login (got "+str(code)+")"
 code,_=status(candidate_url,"/api/admin/order-products?q=%ED%8F%AC%EC%BC%80%EB%B3%BC")
 assert code==401,"Admin order search must require administrator login (got "+str(code)+")"
 code,_=status(candidate_url,"/api/admin/orders","POST",b'{"shippingFees":{"default":0}}')
 assert code==401,"Admin order entry must require administrator login (got "+str(code)+")"
 code,_=status(candidate_url,"/api/admin/orders")
 assert code==401,"Admin order list must require administrator login (got "+str(code)+")"
 for method,data in (("GET",None),("POST",b'{"orderIds":["00000000-0000-0000-0000-000000000000"]}')):
  code,_=status(candidate_url,"/api/admin/orders/printed",method,data)
  assert code==401,"출력완료 record must require administrator login ("+method+" got "+str(code)+")"
 code,_=status(candidate_url,"/api/admin/orders/export?from=2026-12-01&to=2026-12-08&supplier=all")
 assert code==401,"Purchase-order export must require administrator login (got "+str(code)+")"
 code,url=status(candidate_url,"/admin/products")
 assert "/admin/login" in url,"Admin product page must stay behind login"
 with urllib.request.urlopen(candidate_url+"/product/484bed71-baa3-49bf-b697-eff2e7c3c339",timeout=40) as response:assert response.status==200
 with urllib.request.urlopen(candidate_url+"/my-orders",timeout=40) as response:assert response.status==200
 # A set whose representative is also a sold-out choice must still offer its other choices.
 with urllib.request.urlopen(candidate_url+"/api/products/c320f639-471b-4961-bee4-786935cd545c/configuration",timeout=40) as response:conf=json.load(response)
 open_choices=[c for c in conf["config"]["variants"] if not next((p for p in conf["products"] if p["id"]==c["productId"]),{}).get("isSoldOut") and next((p for p in conf["products"] if p["id"]==c["productId"]),{}).get("quantity",0)>0]
 print("Danish set open choices: "+str(len(open_choices)),flush=True)
 # Option without its own picture now gets the representative's image.
 opt=[c["productId"] for c in conf["config"]["variants"] if c["productId"]!="c320f639-471b-4961-bee4-786935cd545c"][0]
 req=urllib.request.Request(candidate_url+"/api/products/"+opt+"/image",method="GET")
 class NoRedirect(urllib.request.HTTPRedirectHandler):
  def redirect_request(self,*a,**k):return None
 try:
  code=urllib.request.build_opener(NoRedirect).open(req,timeout=40).status
 except urllib.error.HTTPError as e:code=e.code
 assert code in (200,307),"option image still missing: "+str(code)
 print("option image status: "+str(code),flush=True)
 with urllib.request.urlopen(candidate_url+"/api/products/484bed71-baa3-49bf-b697-eff2e7c3c339/configuration",timeout=40) as response:assert "config" in json.load(response)
 YETI={"User-Agent":"Mozilla/5.0 (compatible; Yeti/1.1; +https://naver.me/spd)"}
 with urllib.request.urlopen(urllib.request.Request(candidate_url+"/",headers=YETI),timeout=40) as response:
  assert re.findall(r'<meta property="og:image" content="([^"]+)"',response.read().decode("utf-8"))==["https://xn--oi2bm5bw2c73c.com/og/home-v2.jpg"],"Homepage image must be home-v2"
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
 assert 'data-private-portal="true"' in home and "가입 없이 오늘 특가 바로 열기" in home,"Entrance must stay"
 assert 'data-portal-products' not in home and "PortalProducts_" not in home,"Product photo section must be gone"
 print("Entrance without product photo section verified",flush=True)
 def catalog(base,query):
  with urllib.request.urlopen(base+"/api/catalog?"+query,timeout=60) as response:return json.load(response)
 live_all=catalog(DOMAINS[0],"mode=tab&tab=all");cand_all=catalog(candidate_url,"mode=tab&tab=all")
 sanrio=catalog(candidate_url,"mode=tab&tab=sanrio")
 assert cand_all["total"]==live_all["total"] and cand_all["categories"]==[c for c in live_all["categories"] if c!="산리오MALL"],"전체상품 must stay the same; main categories lose only 산리오MALL"
 assert not any("산리오" in b for b in cand_all["brands"]),"Main brand list must not show 산리오"
 for tab in ["new","best","live"]:
  part=catalog(candidate_url,"mode=tab&tab="+tab)
  assert not any("산리오" in (x.get("category","")+x.get("brand","")) for x in part["products"]),tab+" must not list 산리오MALL products"
 SUBS=["teenieping","lunch","cup","kitchen","bags","keyring","fashion","bath","living","series"];CHARS=["kitty","cinnamoroll","kuromi","mymelody","pochacco","chiikawa","other"]
 counts=sanrio["sanrioCounts"];assert sorted(counts)==sorted(["all"]+SUBS),"Detail chips: "+json.dumps(counts)
 assert counts["all"]==sanrio["total"]==sum(counts[k] for k in SUBS),"Detail filter counts must add up: "+json.dumps(counts)
 for key in SUBS:
  part=catalog(candidate_url,"mode=tab&tab=sanrio&sub="+key);assert part["total"]==counts[key],"Detail filter "+key+" count mismatch"
  bycat=catalog(candidate_url,"mode=category&category=%EC%82%B0%EB%A6%AC%EC%98%A4MALL&sub="+key);assert bycat["total"]<=counts[key]
 chars=sanrio["sanrioCharCounts"];assert sorted(chars)==sorted(["all"]+CHARS) and chars["all"]==sanrio["total"],"Character counts: "+json.dumps(chars)
 for key in CHARS:
  part=catalog(candidate_url,"mode=tab&tab=sanrio&char="+key);assert part["total"]==chars[key],"Character filter "+key+" count mismatch"
 both=catalog(candidate_url,"mode=tab&tab=sanrio&sub=cup&char=kuromi");assert both["total"]<=min(counts["cup"],chars["kuromi"]),"Chip and character must cross-filter"
 assert catalog(candidate_url,"mode=tab&tab=sanrio&char=bogus")["total"]==sanrio["total"],"Unknown character must be ignored"
 assert catalog(candidate_url,"mode=tab&tab=all&char=kuromi")["total"]==cand_all["total"],"Character filter must only apply inside 산리오MALL"
 assert catalog(candidate_url,"mode=tab&tab=all&sub=cup")["total"]==cand_all["total"],"Detail filter must only apply inside 산리오MALL"
 assert catalog(candidate_url,"mode=search&q=%ED%97%AC%EB%A1%9C%ED%82%A4%ED%8B%B0&sub=cup&char=kuromi")["total"]==catalog(DOMAINS[0],"mode=search&q=%ED%97%AC%EB%A1%9C%ED%82%A4%ED%8B%B0")["total"],"Search must ignore the detail and character filters"
 live_sanrio=catalog(DOMAINS[0],"mode=tab&tab=sanrio");assert live_sanrio["total"]==sanrio["total"],"산리오MALL product count must stay"
 live_counts=live_sanrio["sanrioCounts"]
 print("::notice title=산리오 세부 칩::후보 "+json.dumps(counts,ensure_ascii=False)+" / 운영(구 5종) "+json.dumps(live_counts,ensure_ascii=False),flush=True)
 print("::notice title=산리오 캐릭터::"+json.dumps(chars,ensure_ascii=False),flush=True)
 tp=catalog(candidate_url,"mode=tab&tab=sanrio&sub=teenieping")
 assert all(any(w in x["name"].replace(" ","") for w in ["티니핑","캐치티니핑","하츄핑"]) for x in tp["products"]),"티니핑 tab must list only 티니핑 products"
 print("Detail filter counts "+json.dumps(counts),flush=True)
 code,_=status(candidate_url,"/api/admin/suppliers","PATCH",b'{"id":"00000000-0000-0000-0000-000000000000","name":"x","shippingFee":4000,"noFreeShipping":true}')
 assert code==401,"Supplier settings must require administrator login (got "+str(code)+")"
 sample=sanrio["products"][0]["id"] if sanrio["products"] else None
 if sample:
  with urllib.request.urlopen(candidate_url+"/api/products/"+sample+"/shipping",timeout=40) as response:ship=json.load(response)
  assert ship["shippingFee"]==4000,"산리오 shipping fee must be 4,000원: "+json.dumps(ship,ensure_ascii=False)
  print("산리오 sample shipping "+str(ship["shippingFee"])+"원, threshold "+str(ship["freeShippingThreshold"]),flush=True)
 assert not any("산리오" in (x.get("category","")+x.get("brand","")) for x in cand_all["products"]),"전체상품 must not list 산리오MALL products"
 assert all("산리오" in (x.get("category","")+x.get("brand","")) or "sanrio" in x.get("brand","").lower() for x in sanrio["products"]),"산리오MALL must list only 산리오 products"
 best=catalog(candidate_url,"mode=tab&tab=best");assert best["total"]==catalog(DOMAINS[0],"mode=tab&tab=best")["total"],"Best tab must stay"
 print("산리오MALL tab: "+str(sanrio["total"])+" products; 전체상품 "+str(cand_all["total"])+" (live "+str(live_all["total"])+")",flush=True)
 with urllib.request.urlopen(candidate_url+"/policy/terms",timeout=40) as response:assert "바이미니" in response.read().decode("utf-8")
 code,_=status(candidate_url,"/api/payapp/feedback","POST",b"userid=x&linkkey=x&linkval=x")
 assert code in (400,401,503),"PayApp callback must refuse unsigned requests (got "+str(code)+")"
 print("Unsigned PayApp callback refused with "+str(code),flush=True)
 with urllib.request.urlopen(urllib.request.Request(candidate_url+"/og/home.jpg",headers=YETI),timeout=40) as response:old_home=response.read()
 with urllib.request.urlopen(urllib.request.Request(candidate_url+"/og/home-v2.jpg",headers=YETI),timeout=40) as response:assert response.status==200 and response.headers.get("Content-Type","").startswith("image/jpeg") and response.read()==old_home and len(old_home)==474804,"home-v2.jpg must serve the same 1000x1000 JPEG; home.jpg must stay"
 with urllib.request.urlopen(urllib.request.Request(candidate_url+"/",headers=YETI),timeout=40) as response:root_html=response.read().decode("utf-8")
 assert '<noscript><img src="/og/home-v2.jpg"' in root_html,"Home noscript picture"
 assert '"logo":"https://xn--oi2bm5bw2c73c.com/og/home-v2.jpg"' in root_html,"JSON-LD logo v2"
 assert root_html.count('name="naver-site-verification"')>=1 and "cb81e446a4a64b45a415a4a60c511af26dc6cd3d" in root_html and "72e45ecb23f948d1f9bf9dbeb4f0d33f215852e4" in root_html,"Naver ownership tags must stay"
 with urllib.request.urlopen(urllib.request.Request(candidate_url+"/living-live",headers=YETI),timeout=40) as response:live_html=response.read().decode("utf-8")
 assert '<link rel="canonical" href="https://xn--oi2bm5bw2c73c.com/living-live"' in live_html and '<meta property="og:image" content="https://xn--oi2bm5bw2c73c.com/og/home-v2.jpg"' in live_html and '<meta name="twitter:image" content="https://xn--oi2bm5bw2c73c.com/og/home-v2.jpg"' in live_html and 'summary_large_image' in live_html,"/living-live metadata"
 assert "Unexpected end of JSON input" not in live_html and "Unexpected end of JSON input" not in root_html
 with urllib.request.urlopen(urllib.request.Request(candidate_url+"/sitemap.xml",headers=YETI),timeout=60) as response:assert "<image:loc>https://xn--oi2bm5bw2c73c.com/og/home-v2.jpg</image:loc>" in response.read().decode("utf-8"),"Sitemap home image v2"
 print("::notice title=og-fix kept::home-v2.jpg, noscript img, JSON-LD v2, /living-live canonical+og+twitter, sitemap v2, naver verification kept",flush=True)
 with urllib.request.urlopen(candidate_url+"/icon.png",timeout=40) as response:assert response.read()==pathlib.Path("patches/site-icon/app/icon.png").read_bytes(),"Site icon must stay"
 with urllib.request.urlopen(urllib.request.Request(candidate_url+"/sitemap.xml",headers=YETI),timeout=60) as response:assert response.read().decode("utf-8").count("<image:loc>")>100,"Image sitemap must stay"
 import html as htmllib,urllib.parse
 def page(path,agent=YETI):
  with urllib.request.urlopen(urllib.request.Request(candidate_url+path,headers=agent),timeout=60) as response:return response.status,response.read().decode("utf-8")
 def meta(text,pattern):
  found=re.findall(pattern,text);return htmllib.unescape(found[0]) if found else ""
 def product_links(text):return re.findall(r'href="/product/([0-9a-f-]{36})"',text)
 code,body=page("/sanrio")
 first=catalog(candidate_url,"mode=tab&tab=sanrio")
 assert code==200 and "산리오" in meta(body,r"<title>(.*?)</title>") and "산리오MALL 정품 특가" in body,"/sanrio page"
 assert product_links(body)==[x["id"] for x in first["products"]],"/sanrio must list the 산리오MALL tab's first page in the same order"
 assert meta(body,r'<link rel="canonical" href="([^"]+)"')=="https://xn--oi2bm5bw2c73c.com/sanrio" and '"@type":"CollectionPage"' in body,"/sanrio canonical and structured data"
 assert body.count('src="/api/products/')==24 and "/og/product/" not in re.sub(r'<meta[^>]*>|<script[^>]*>.*?</script>','',body,flags=re.S),"Landing pictures must use the storefront image route"
 print("::notice title=/sanrio::"+meta(body,r"<title>(.*?)</title>")+" ‖ "+meta(body,r'<meta name="description" content="([^"]*)"')+" ‖ "+str(len(product_links(body)))+" products",flush=True)
 for char in ["kitty","cinnamoroll","kuromi","mymelody","pochacco","chiikawa"]:
  code,body=page("/sanrio/"+char);want=catalog(candidate_url,"mode=tab&tab=sanrio&char="+char)
  assert code==200 and product_links(body)==[x["id"] for x in want["products"]]+[x["id"] for x in catalog(candidate_url,"mode=tab&tab=sanrio&char="+char+"&offset=24")["products"]][:max(0,min(48,want["total"])-24)],"/sanrio/"+char+" list"
  if char=="chiikawa":assert "산리오 정품" not in meta(body,r'<meta name="description" content="([^"]*)"'),"치이카와 is not called 산리오 정품"
 print("::notice title=/sanrio/kitty::"+meta(page("/sanrio/kitty")[1],r"<title>(.*?)</title>"),flush=True)
 for missing in ["/sanrio/other","/sanrio/nope","/brand/"+urllib.parse.quote("없는브랜드"),"/brand/"+urllib.parse.quote("산리오")]:
  code,_=status(candidate_url,missing);assert code==404,missing+" must be 404 (got "+str(code)+")"
 brands=[b for b in cand_all["brands"] if "산리오" not in b]
 assert brands,"brands"
 for brand in brands:
  code,body=page("/brand/"+urllib.parse.quote(brand));want=catalog(candidate_url,"mode=brand&brand="+urllib.parse.quote(brand))
  assert code==200 and brand+" 주방용품" in body and product_links(body)[:24]==[x["id"] for x in want["products"]],"/brand/"+brand
 code,body=page("/brand/"+urllib.parse.quote("네오플램"))
 print("::notice title=/brand/네오플램::"+meta(body,r"<title>(.*?)</title>")+" ‖ "+meta(body,r'<meta name="description" content="([^"]*)"')+" ‖ brands "+str(len(brands)),flush=True)
 code,sm=page("/sitemap.xml")
 locs=re.findall(r"<loc>([^<]+)</loc>",sm)
 assert "https://xn--oi2bm5bw2c73c.com/sanrio" in locs and "https://xn--oi2bm5bw2c73c.com/sanrio/kitty" in locs and sum(1 for l in locs if "/brand/" in l)==len(brands),"Sitemap must carry the landing pages"
 code,body=page("/product/a0af6395-a67c-40f9-a6fa-a9edf360c713")
 desc=meta(body,r'<meta name="description" content="([^"]*)"');assert "헬로키티" in desc and "상품 사진과 상세정보" not in desc,"Product description: "+desc
 code,body=page("/product/484bed71-baa3-49bf-b697-eff2e7c3c339");desc2=meta(body,r'<meta name="description" content="([^"]*)"')
 code,body=page("/");home_desc=meta(body,r'<meta name="description" content="([^"]*)"');assert "산리오" in home_desc and len(home_desc)<=80,"Home description: "+home_desc
 print("::notice title=descriptions::상품 "+desc+" ‖ "+desc2+" ‖ 홈 "+home_desc,flush=True)
 req=urllib.request.Request(candidate_url+"/"+INDEXNOW_KEY+".txt",headers={"User-Agent":"Mozilla/5.0 (compatible; Yeti/1.1; +https://naver.me/spd)"})
 with urllib.request.urlopen(req,timeout=40) as response:
  assert response.status==200 and response.url.endswith("/"+INDEXNOW_KEY+".txt") and response.read().decode("utf-8").strip()==INDEXNOW_KEY,"IndexNow key file must be served at the site root"
  kind=response.headers.get("Content-Type","")
 assert kind.startswith("text/plain"),"IndexNow key file type: "+kind
 code,_=status(candidate_url,"/navere7486b442576a239ff432eb3df3b6768.html");assert code==200,"Naver HTML verification file must stay"
 print("::notice title=indexnow kept::/"+INDEXNOW_KEY+".txt served as "+kind,flush=True)
 if HAS_GSC:
  code,_=status(candidate_url,"/"+GSC_FILE);assert code==200,"Google verification file must stay"
 # Hello Kitty representative picture
 with urllib.request.urlopen(candidate_url+"/og/sanrio-hellokitty.jpg",timeout=40) as response:
  body=response.read();assert response.status==200 and response.headers.get("Content-Type","").startswith("image/jpeg") and body==hk,"Hello Kitty picture must be served as is"
 def ogcheck(path,want_hk):
  code,body=page(path);assert code==200,path
  og=re.findall(r'<meta property="og:image" content="([^"]+)"',body);tw=re.findall(r'<meta name="twitter:image" content="([^"]+)"',body)
  ns=body.count('<noscript><img src="/og/sanrio-hellokitty.jpg"')
  if want_hk:
   assert og==[HK_URL] and tw==[HK_URL] and ns==1,path+" og "+json.dumps(og)+" tw "+json.dumps(tw)+" noscript "+str(ns)
   assert '<meta property="og:image:width" content="1000"' in body and '<meta property="og:image:height" content="1000"' in body and '<meta property="og:image:type" content="image/jpeg"' in body and '<meta property="og:image:alt" content="리빙라방 산리오몰 헬로키티"' in body,path+" og:image details"
  else:
   assert HK_URL not in body and ns==0 and len(og)==1 and "/og/product/" in og[0],path+" must keep its first product picture: "+json.dumps(og)
  return og
 ogcheck("/sanrio",True);ogcheck("/sanrio/kitty",True)
 for other in ["cinnamoroll","kuromi","mymelody","pochacco","chiikawa"]:
  if status(candidate_url,"/sanrio/"+other)[0]==200:ogcheck("/sanrio/"+other,False)
 code,body=page("/");assert HK_URL not in body,"Home must not change"
 print("::notice title=sanrio-og kept::/sanrio and /sanrio/kitty use "+HK_URL,flush=True)
 import html as h2
 for path in ["/","/living-live"]:
  code,body=page(path);assert code==200,path
  def one(pattern):
   found=[h2.unescape(x) for x in re.findall(pattern,body)];assert len(found)==1,path+" "+pattern+" "+json.dumps(found,ensure_ascii=False);return found[0]
  got={"title":one(r"<title>([^<]*)</title>"),"description":one(r'<meta name="description" content="([^"]*)"'),"og:title":one(r'<meta property="og:title" content="([^"]*)"'),"og:description":one(r'<meta property="og:description" content="([^"]*)"'),"twitter:title":one(r'<meta name="twitter:title" content="([^"]*)"'),"twitter:description":one(r'<meta name="twitter:description" content="([^"]*)"')}
  assert all(got[k]==NEW_TITLE for k in ["title","og:title","twitter:title"]) and all(got[k]==NEW_DESC for k in ["description","og:description","twitter:description"]),path+" "+json.dumps(got,ensure_ascii=False)
  assert one(r'<meta property="og:image" content="([^"]*)"')=="https://xn--oi2bm5bw2c73c.com/og/home-v2.jpg" and one(r'<meta name="twitter:image" content="([^"]*)"')=="https://xn--oi2bm5bw2c73c.com/og/home-v2.jpg",path+" image must stay home-v2"
  print("::notice title=order-shipping-fee "+path+"::"+got["title"]+" ‖ "+got["description"],flush=True)
 assert '<noscript><img src="/og/home-v2.jpg"' in page("/")[1],"Home noscript image must stay"
 print("Candidate health matches production; option saving, reordering and admin page require login; production untouched",flush=True)
 report={"success":True,"old_revision":EXPECTED,"new_revision":candidate_name,"candidate_url":candidate_url,"tag":TAG,"generation":candidate["metadata"]["generation"],"changed_files":sorted(MANIFEST),"runtime_preserved":True,"public_build_arguments_preserved":True,"traffic_promoted":False,"database_writes":0,"sanrio_products":sanrio["total"],"sanrio_counts":counts,"sanrio_char_counts":chars}
 pathlib.Path("order-shipping-fee-stage.json").write_text(json.dumps(report,ensure_ascii=False,indent=2))
 print("STAGING_RESULT "+json.dumps(report,ensure_ascii=False),flush=True)
