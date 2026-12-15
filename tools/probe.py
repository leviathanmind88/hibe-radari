import json, re, sys, urllib.request, ssl
UA = {"User-Agent": "Mozilla/5.0 (hibe-radari probe)", "Accept": "application/json, text/html;q=0.9"}
def get(u):
    try:
        req = urllib.request.Request(u, headers=UA)
        with urllib.request.urlopen(req, timeout=30, context=ssl.create_default_context()) as r:
            return r.status, r.headers.get("content-type", ""), r.read()
    except Exception as e:
        return getattr(e, "code", 0), "", str(e).encode()
J = ["https://cbc.ab.gov.tr/wp-json/wp/v2/posts?per_page=8&_fields=id,date,link,title,categories",
     "https://cbc.ab.gov.tr/wp-json/wp/v2/categories?per_page=50&_fields=id,name,slug,count",
     "https://siviltoplumsektoru.ab.gov.tr/wp-json/wp/v2/posts?per_page=8&_fields=id,date,link,title,categories",
     "https://siviltoplumsektoru.ab.gov.tr/wp-json/wp/v2/categories?per_page=50&_fields=id,name,slug,count",
     "https://izka.org.tr/wp-json/wp/v2/posts?per_page=8&_fields=id,date,link,title,categories",
     "https://izka.org.tr/wp-json/wp/v2/types",
     "https://izka.org.tr/wp-json/wp/v2/categories?per_page=50&_fields=id,name,slug,count",
     "https://ipa.csb.gov.tr/wp-json/wp/v2/posts?per_page=5&_fields=id,date,link,title",
     "https://interreg.eu/wp-json/wp/v2/types",
     "https://www.ipa.gov.tr/wp-json/wp/v2/posts?per_page=5&_fields=id,date,link,title",
     "https://ipa.gov.tr/wp-json/wp/v2/posts?per_page=5&_fields=id,date,link,title",
     "https://www.ua.gov.tr/wp-json/wp/v2/posts?per_page=3&_fields=id,date,link,title",
     "https://www.stgm.org.tr/wp-json/wp/v2/posts?per_page=3&_fields=id,date,link,title",
     "https://www.sivildusun.net/wp-json/wp/v2/posts?per_page=3&_fields=id,date,link,title",
     ]
H = ["https://www.cfcu.gov.tr/", "https://cfcu.gov.tr/", "https://www.ab.gov.tr/", "https://www.avrupa.info.tr/tr", "https://www.euki.de/en/project-funding/",
     "https://www.international-climate-initiative.com/en/", "https://interreg.eu/call-for-projects/", "https://www.undp.org/tr/turkiye", "https://www.ua.gov.tr/anasayfa/icerikler/teklif-cagrilari-ve-rehberler/",
     "https://interregnextmed.eu/calls-for-proposals/", "https://blacksea-cbc.net/"]
for u in J:
    s, ct, b = get(u)
    print(f"\n=== {u}\n  {s} {ct} {len(b)}")
    try:
        d = json.loads(b)
        if isinstance(d, list):
            for x in d[:12]:
                t = x.get("title", {}); t = t.get("rendered") if isinstance(t, dict) else t
                print("   ", {k: (t if k == "title" else x.get(k)) for k in ("id", "date", "name", "slug", "count", "link", "title", "categories") if k in x})
        else:
            print("   keys:", list(d)[:40])
    except Exception:
        print("  ", b[:200])
for u in H:
    s, ct, b = get(u)
    txt = b.decode("utf-8", "ignore")
    links = set(re.findall(r'href="([^"]+)"[^>]*>([^<]{0,90})</a>', txt))
    kw = [l for l in links if re.search(r"hibe|çağrı|cagri|call|grant|teklif|duyuru|funding|ilan|proposal|rss|feed", (l[0] + l[1]).lower())]
    print(f"\n=== {u}\n  {s} {ct} {len(b)} wp={'wp-content' in txt} rss={re.findall(r'type=\"application/rss\\+xml\"[^>]*href=\"([^\"]+)', txt)[:3]}")
    for l in sorted(kw)[:25]:
        print("   ", l[0][:120], "|", l[1].strip()[:70])
