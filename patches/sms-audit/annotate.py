import sys
t = chr(10).join(l for l in open(sys.argv[1], encoding="utf-8").read().splitlines() if "::" not in l)
def esc(x):
    return x.replace("%", "%25").replace(chr(13), "").replace(chr(10), "%0A")
for i in range(0, min(len(t), 36000), 3500):
    print("::notice title=part" + str(i // 3500) + "::" + esc(t[i:i + 3500]))
