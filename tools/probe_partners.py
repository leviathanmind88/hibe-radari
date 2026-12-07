"""Deneme: CORDIS Horizon Europe açık verisiyle bir çağrı konusuna benzer geçmiş projeleri ve kurumları bul."""
import csv, io, json, math, re, sys, urllib.request, zipfile, collections, time
UA={"User-Agent":"Mozilla/5.0 HibeRadari"}
t=time.time()
url="https://cordis.europa.eu/data/cordis-HORIZONprojects-csv.zip"
raw=urllib.request.urlopen(urllib.request.Request(url,headers=UA),timeout=300).read()
print("zip MB",round(len(raw)/1e6,1),"indirme sn",round(time.time()-t))
z=zipfile.ZipFile(io.BytesIO(raw)); print([ (i.filename,round(i.file_size/1e6,1)) for i in z.infolist()])
csv.field_size_limit(10**9)
def rows(name):
    n=[f for f in z.namelist() if f.endswith(name)][0]
    txt=z.read(n).decode('utf-8-sig')
    return list(csv.DictReader(io.StringIO(txt),delimiter=';'))
P=rows('project.csv'); O=rows('organization.csv')
print("projects",len(P),"orgs rows",len(O)); print("project cols",list(P[0].keys())); print("org cols",list(O[0].keys()))
tok=lambda s:[w for w in re.findall(r"[a-z]{4,}",s.lower()) if w not in STOP]
STOP=set("this that with will from have been their these projects project topic should expected outcomes outcome scope proposals proposal also such which including into more other within through across support based european europe research innovation activities action actions".split())
docs={p['id']:collections.Counter(tok(p['title']+' '+p['objective'])) for p in P}
df=collections.Counter(w for c in docs.values() for w in c)
N=len(docs); idf={w:math.log(N/(1+n)) for w,n in df.items()}
def vec(c):
    v={w:(1+math.log(f))*idf.get(w,0) for w,f in c.items()}; n=math.sqrt(sum(x*x for x in v.values())) or 1; return {w:x/n for w,x in v.items()}
V={k:vec(c) for k,c in docs.items()}
byproj=collections.defaultdict(list)
for o in O: byproj[o['projectID']].append(o)
query=("European Startup and Scaleup Hubs pilot. Accelerate market expansion for European deep tech startups across EU regions by fostering collaboration and mutual support among European deep tech startup ecosystem actors; interconnect top-tier tech startup and scaleup hubs embedded in research technology and higher education ecosystems; cross-border access to infrastructures, facilities, corporates, investors and talents; strengthen less-connected innovation hubs; boost private and public investment in deep tech ventures")
q=vec(collections.Counter(tok(query)))
sc=sorted(((sum(q.get(w,0)*x for w,x in V[k].items()),k) for k in V),reverse=True)[:25]
pmap={p['id']:p for p in P}
orgs=collections.Counter(); tr=collections.Counter(); pub=collections.Counter()
print("\nEN BENZER PROJELER:")
for s,k in sc[:10]: p=pmap[k]; print(f"  {s:.2f} {p['acronym']} | {p['topics']} | {p['title'][:70]}")
for s,k in sc:
    for o in byproj[k]:
        orgs[(o['name'],o['country'],o['activityType'])]+=1
        if o['country']=='TR': tr[o['name']]+=1
        if o['activityType']=='PUB': pub[(o['name'],o['country'])]+=1
print("\nEN SIK KURUMLAR:",orgs.most_common(12))
print("\nTÜRKİYE'DEN:",tr.most_common(10))
print("\nKAMU KURUMLARI:",pub.most_common(10))
# Türk belediyeleri genel
bel=collections.Counter(o['name'] for o in O if o['country']=='TR' and re.search(r'BELEDIYE|MUNICIPAL',o['name'].upper()))
print("\nHORIZON'DA TÜRK BELEDİYELERİ:",len(bel),bel.most_common(15))
print("toplam sn",round(time.time()-t))
