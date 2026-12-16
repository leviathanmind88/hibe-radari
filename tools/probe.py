import re, ssl, sys, urllib.request, urllib.error, urllib.parse
UA = "HibeRadari/1.0 (+https://leviathanmind88.github.io/hibe-radari/; kisisel hibe takibi)"
URLS = [
 "https://www.ua.gov.tr/anasayfa/icerikler/teklif-cagrilari-ve-rehberler/",
 "https://www.ua.gov.tr/haber-ve-duyurular/",
 "https://ua.gov.tr/robots.txt",
 "https://ortaklasa.iksv.org/en/sub-grant-programme-2026/",
 "https://ortaklasa.iksv.org/en",
 "https://ortaklasa.iksv.org/robots.txt",
 "https://www.tr.emb-japan.go.jp/itpr_tr/00_000209.html",
 "https://www.tr.emb-japan.go.jp/",
 "https://www.tbb.gov.tr/",
 "https://www.tbb.gov.tr/duyurular",
 "https://ipa.gov.tr/",
 "https://ipa.gov.tr/robots.txt",
 "https://ipa.csb.gov.tr/",
 "https://ufukavrupa.org.tr/tr/kademeli-cagrilar",
 "https://ufukavrupa.org.tr/robots.txt",
 "https://www.stgm.org.tr/en/grant-announcements",
]
for u in URLS:
    try:
        req = urllib.request.Request(u, headers={"User-Agent": UA, "Accept": "text/html,*/*"})
        with urllib.request.urlopen(req, timeout=30) as r:
            b = r.read(400000).decode("utf-8", "replace")
            print(f"\n=== {u} -> {r.status} {r.headers.get('content-type')} {len(b)}B final={r.geturl()}")
            if u.endswith("robots.txt"):
                print(b[:700]); continue
            t = re.search(r"<title>(.*?)</title>", b, re.S | re.I)
            print("title:", (t.group(1).strip()[:100] if t else None))
            print("feeds:", re.findall(r'<link[^>]+(?:rss|atom)[^>]*>', b, re.I)[:3])
            hs = re.findall(r'<a[^>]+href="([^"#]+)"[^>]*>([^<]{12,120})</a>', b, re.I)
            print("links:", len(hs))
            for h, tx in hs[:18]: print("  ", urllib.parse.urljoin(u, h)[:110], "|", re.sub(r"\s+"," ",tx)[:70])
    except urllib.error.HTTPError as e:
        print(f"\n=== {u} -> HTTP {e.code}")
    except Exception as e:
        print(f"\n=== {u} -> ERR {type(e).__name__}: {str(e)[:120]}")
