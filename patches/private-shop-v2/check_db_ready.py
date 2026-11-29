import json,urllib.request,sys
url="https://xn--oi2bm5bw2c73c.com/api/shop-design"
with urllib.request.urlopen(url,timeout=30) as response: config=json.load(response)
if not config.get("updatedAt"):
 print("WAITING: DB setting row is not visible through the application yet. Keep the normal shop active.");sys.exit(2)
assert config["mode"] in ["normal","private"] and type(config["revision"]) is int
print("DB setting row is visible. Current mode:",config["mode"],"Revision:",config["revision"])
print("Next: verify authenticated admin read/save/restore. This check does not activate private mode.")
