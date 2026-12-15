import json, re, urllib.request, html, uuid
UA = {"User-Agent": "hibe-radari/1.0 (+https://github.com/leviathanmind88/hibe-radari)", "Accept": "text/html,application/json;q=0.9,*/*;q=0.8"}
def get(u, data=None, h=None):
    try:
        req = urllib.request.Request(u, data=data, headers={**UA, **(h or {})})
        with urllib.request.urlopen(req, timeout=40) as r:
            return r.status, r.headers.get("content-type", ""), r.read()
    except Exception as e:
        return getattr(e, "code", 0), "", repr(e)[:300].encode()
def links(txt, pat):
    out = []
    for h_, t in re.findall(r'<a[^>]+href="([^"]+)"[^>]*>(.*?)</a>', txt, re.S):
        t = re.sub(r"<[^>]+>|\s+", " ", html.unescape(t)).strip()
        if re.search(pat, (h_ + " " + t).lower()):
            out.append((h_[:140], t[:110]))
    return list(dict.fromkeys(out))
print("##### SEDIA type 2")
q = {"bool": {"must": [{"terms": {"type": ["2"]}}, {"terms": {"status": ["31094501", "31094502"]}}]}}
b = uuid.uuid4().hex
body = b"".join(f'--{b}\r\nContent-Disposition: form-data; name="{k}"; filename="blob"\r\nContent-Type: application/json\r\n\r\n{json.dumps(v)}\r\n'.encode() for k, v in {"query": q, "languages": ["en"], "sort": {"field": "sortStatus", "order": "ASC"}}.items()) + f"--{b}--\r\n".encode()
s, ct, raw = get("https://api.tech.ec.europa.eu/search-api/prod/rest/search?apiKey=SEDIA&text=***&pageSize=100&pageNumber=1", body, {"Content-Type": f"multipart/form-data; boundary={b}", "Accept": "application/json"})
print(s, len(raw))
try:
    j = json.loads(raw); res = j.get("results", []); print("total", j.get("totalResults"))
    if res: print("keys:", sorted(res[0].get("metadata", {}).keys()))
    for r in res[:100]:
        md = r.get("metadata", {}); f = lambda k: (md.get(k) or [""])[0]
        blob = json.dumps(md).lower()
        tr = "TR" if re.search(r"t[üu]rk|turkey|t[üu]rkiye|ipa", blob) else "  "
        print(tr, f("identifier")[:40], "|", f("title")[:90], "|", (md.get("deadlineDate") or [""])[0][:10], "|", f("frameworkProgramme"), "|", r.get("url", "")[:90])
except Exception as e:
    print("ERR", e, raw[:300])
for u, pat in [("https://www.ab.gov.tr/guncel-hibeler_50801.html", r"hibe|çağrı|program|teklif|\.pdf"),
               ("https://www.ab.gov.tr/duyurular_42.html", r"hibe|çağrı|teklif|program"),
               ("https://www.cfcu.gov.tr/", r"call|çağrı|ilan|hibe|grant"),
               ("https://www.interregnextmed.eu/", r"call|proposal"),
               ("https://www.international-climate-initiative.com/en/find-funding/", r"call|grant|deadline|open"),
               ("https://interreg.eu/calls-for-projects/", r"call-for-project")]:
    s, ct, raw = get(u)
    txt = raw.decode("utf-8", "ignore")
    print(f"\n##### {u}\n  {s} {ct} {len(raw)}")
    if s != 200:
        print("  ", raw[:300]); continue
    for l in links(txt, pat)[:40]:
        print("   ", l[0], "|", l[1])
print("\n##### İZKA destek")
s, ct, raw = get("https://izka.org.tr/wp-json/wp/v2/posts?per_page=100&search=destek%20program%C4%B1&_fields=id,date,link,title,categories")
for x in json.loads(raw)[:30]:
    print("   ", x["date"][:10], x["categories"], "|", html.unescape(x["title"]["rendered"])[:120])
s, ct, raw = get("https://izka.org.tr/wp-json/wp/v2/posts/15904?_fields=content")
t = re.sub(r"<[^>]+>", " ", json.loads(raw)["content"]["rendered"]); t = re.sub(r"\s+", " ", html.unescape(t))
print("   CONTENT:", t[:1800])
