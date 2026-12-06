import sys
t=open(sys.argv[1],encoding="utf-8").read()
esc=lambda x:x.replace("%","%25").replace("","").replace("
","%0A")
for i in range(0,min(len(t),36000),3500):print("::notice title=part"+str(i//3500)+"::"+esc(t[i:i+3500]))
