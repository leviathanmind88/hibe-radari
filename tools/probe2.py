import sys, re, urllib.parse
sys.path.insert(0, "collector")
import collect
def get(u):
    try: return collect.http(u, accept="text/html,application/xml,*/*").decode("utf-8", "replace")
    except Exception as e: print(f"\n=== {u} -> ERR {type(e).__name__}: {str(e)[:100]}"); return None
def text(b):
    t=re.sub(r"<script.*?</script>|<style.*?</style>|<nav.*?</nav>|<header.*?</header>|<footer.*?</footer>","",b,flags=re.S|re.I)
    t=re.sub(r"<[^>]+>","\n",t); t=re.sub(r"&nbsp;"," ",t); return re.sub(r"\n\s*\n+","\n",t)
def links(b,u,pat,n=60):
    seen=set();res=[]
    for h,tx in re.findall(r'<a[^>]+href="([^"#]+)"[^>]*>(.*?)</a>',b,re.I|re.S):
        tx=re.sub(r"\s+"," ",re.sub(r"<[^>]+>"," ",tx)).strip(); f=urllib.parse.urljoin(u,h)
        if re.search(pat,f+" "+tx,re.I) and f not in seen: seen.add(f); res.append((f[:120],tx[:100]))
    return res[:n]
b=get("https://www.tbb.gov.tr/tr/acik-hibe-ve-destek-programlari")
if b:
    print("\n=== TBB acik hibe", len(b)); t=text(b); i=t.find("Açık Hibe"); print(t[i:i+2500])
    for l in links(b,"https://www.tbb.gov.tr/tr/acik-hibe-ve-destek-programlari",r"acik-hibe|hibe|program",30): print("  ",l)
b=get("https://www.ua.gov.tr/programlar/firsatlar/")
if b:
    print("\n=== UA firsatlar", len(b)); 
    for l in links(b,"https://www.ua.gov.tr/programlar/firsatlar/",r"firsatlar/[a-z0-9-]+",40): print("  ",l)
b=get("https://www.ua.gov.tr/programlar/firsatlar/ka150-you-akreditasyon-basvurulari/")
if b: print("\n=== UA detay"); print(text(b)[:1800])
b=get("https://ortaklasa.iksv.org/en/eu-turkiye-cultural-partnership-call/")
if b:
    t=text(b); print("\n=== ortaklasa call page"); 
    for m in re.finditer(r"(?i)(deadline|last (date|day)|application period|opens? on|closing)",t):
        print("  ..",t[max(0,m.start()-120):m.start()+200].replace("\n"," | "));
        break
    i=t.find("Who Can Apply"); print(t[max(0,i-1200):i+600])
b=get("https://www.tbb.gov.tr/tr/duyurular")
if b:
    print("\n=== TBB duyurular", len(b))
    for l in links(b,"https://www.tbb.gov.tr/tr/duyurular",r"/duyurular/",20): print("  ",l)
