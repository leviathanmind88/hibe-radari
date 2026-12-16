import sys, re, urllib.parse, urllib.error
sys.path.insert(0, "collector")
import collect
def get(u):
    try:
        return collect.http(u, accept="text/html,application/xml,*/*").decode("utf-8", "replace")
    except Exception as e:
        print(f"\n=== {u} -> ERR {type(e).__name__}: {str(e)[:100]}"); return None
def links(b, u, pat, n=40):
    out=[]
    for h, tx in re.findall(r'<a[^>]+href="([^"#]+)"[^>]*>(.*?)</a>', b, re.I|re.S):
        tx=re.sub(r"<[^>]+>"," ",tx); tx=re.sub(r"\s+"," ",tx).strip()
        if re.search(pat, h+" "+tx, re.I): out.append((urllib.parse.urljoin(u,h)[:120], tx[:90]))
    seen=set(); res=[]
    for x in out:
        if x[0] in seen: continue
        seen.add(x[0]); res.append(x)
    return res[:n]
for u in ["https://www.ua.gov.tr/anasayfa/icerikler/teklif-cagrilari-ve-rehberler/","https://www.ua.gov.tr/haber-ve-duyurular/","https://www.ua.gov.tr/robots.txt"]:
    b=get(u)
    if b is None: continue
    print(f"\n=== {u} OK {len(b)}B")
    if u.endswith("robots.txt"): print(b[:600]); continue
    print("title:", re.findall(r"<title>(.*?)</title>", b, re.S)[:1])
    print("feeds:", re.findall(r'<link[^>]+(?:rss|atom)[^>]*>', b, re.I)[:3])
    for l in links(b,u,r"cagri|çağrı|teklif|haber|duyuru|2026|2027|basvuru|başvuru",45): print("  ",l)
b=get("https://www.tbb.gov.tr/tr")
if b:
    print("\n=== TBB home links with hibe/proje/duyuru")
    for l in links(b,"https://www.tbb.gov.tr/tr",r"hibe|proje|duyuru|fon|ab-|avrupa|cagri|çağrı",40): print("  ",l)
for u in ["https://www.ipa.gov.tr/","https://www.ipa.gov.tr/guncel-hibeler","https://ipa.gov.tr/guncel-hibeler"]:
    b=get(u)
    if b:
        print(f"\n=== {u} OK {len(b)}B"); 
        for l in links(b,u,r"hibe|cagri|çağrı|duyuru|teklif|2026",40): print("  ",l)
b=get("https://ufukavrupa.org.tr/tr/kademeli-cagrilar")
if b:
    print("\n=== ufuk kademeli: metin parçası")
    t=re.sub(r"<script.*?</script>|<style.*?</style>","",b,flags=re.S); t=re.sub(r"<[^>]+>","\n",t); t=re.sub(r"\n\s*\n+","\n",t)
    i=t.find("Kademeli"); print(t[i:i+1800])
    for l in links(b,"https://ufukavrupa.org.tr/tr/kademeli-cagrilar",r"cagri|çağrı|upstream|call|node/",30): print("  ",l)
b=get("https://ortaklasa.iksv.org/en/feed/")
if b:
    print("\n=== ortaklasa feed", len(b))
    for m in re.findall(r"<item>.*?</item>", b, re.S)[:8]:
        print("  ", re.findall(r"<title>(.*?)</title>",m,re.S)[:1], re.findall(r"<pubDate>(.*?)</pubDate>",m)[:1], re.findall(r"<link>(.*?)</link>",m)[:1])
b=get("https://ortaklasa.iksv.org/en/eu-turkiye-cultural-partnership-call/")
if b:
    t=re.sub(r"<script.*?</script>|<style.*?</style>","",b,flags=re.S); t=re.sub(r"<[^>]+>","\n",t); t=re.sub(r"\n\s*\n+","\n",t)
    i=t.find("Deadline"); print("\n=== ortaklasa cagri sayfasi\n", t[max(0,i-600):i+900])
