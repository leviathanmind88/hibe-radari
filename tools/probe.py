"""Kaynak testi: AB Funding & Tenders arama servisi ve ab-ilan.com WordPress API.

Sonuçları probe-output/ klasörüne yazar ve özetini ekrana basar.
"""
import json
import os
import sys
import urllib.request
import urllib.error
import uuid

OUT = "probe-output"
os.makedirs(OUT, exist_ok=True)
UA = "Mozilla/5.0 (HibeRadari probe)"
summary = {}


def multipart(fields):
    b = uuid.uuid4().hex
    parts = []
    for name, value in fields.items():
        parts.append(
            f'--{b}\r\nContent-Disposition: form-data; name="{name}"; filename="blob"\r\n'
            f"Content-Type: application/json\r\n\r\n{json.dumps(value)}\r\n"
        )
    parts.append(f"--{b}--\r\n")
    return "".join(parts).encode(), f"multipart/form-data; boundary={b}"


def http(url, data=None, headers=None, method=None):
    h = {"User-Agent": UA, "Origin": "https://example.pages.dev"}
    h.update(headers or {})
    req = urllib.request.Request(url, data=data, headers=h, method=method)
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return r.status, dict(r.headers), r.read()
    except urllib.error.HTTPError as e:
        return e.code, dict(e.headers), e.read()


# 1) AB arama servisi: açık + yakında açılacak hibe konuları
sedia = "https://api.tech.ec.europa.eu/search-api/prod/rest/search?apiKey=SEDIA&text=***&pageSize=100&pageNumber=1"
query = {"bool": {"must": [
    {"terms": {"type": ["1", "8"]}},
    {"terms": {"status": ["31094501", "31094502"]}},
]}}
body, ctype = multipart({
    "query": query,
    "languages": ["en"],
    "sort": {"order": "ASC", "field": "deadlineDate"},
})
st, hd, raw = http(sedia, body, {"Content-Type": ctype}, "POST")
s = {"status": st, "cors": hd.get("Access-Control-Allow-Origin") or hd.get("access-control-allow-origin")}
try:
    j = json.loads(raw)
    s["totalResults"] = j.get("totalResults")
    res = j.get("results", [])
    s["returned"] = len(res)
    if res:
        md = res[0].get("metadata", {})
        s["metadata_fields"] = sorted(md.keys())
        s["first"] = {k: md.get(k) for k in [
            "identifier", "title", "callIdentifier", "status", "startDate", "deadlineDate",
            "deadlineModel", "frameworkProgramme", "typesOfAction", "type", "budgetOverview",
        ] if k in md}
        s["first"]["budgetOverview"] = str(s["first"].get("budgetOverview", ""))[:300]
    json.dump(j, open(f"{OUT}/sedia.json", "w"), ensure_ascii=False, indent=1)
except Exception as e:  # noqa: BLE001
    s["error"] = repr(e)
    s["raw"] = raw[:500].decode("utf-8", "replace")
summary["sedia"] = s

# 2) Bir konunun ayrıntısı (uygunluk metni burada)
ident = (s.get("first") or {}).get("identifier")
if isinstance(ident, list):
    ident = ident[0]
if ident:
    st, hd, raw = http(f"https://ec.europa.eu/info/funding-tenders/opportunities/data/topicDetails/{ident.lower()}.json")
    t = {"status": st, "cors": hd.get("Access-Control-Allow-Origin")}
    try:
        j = json.loads(raw)
        td = j.get("TopicDetails", j)
        t["keys"] = sorted(td.keys())[:60]
        json.dump(j, open(f"{OUT}/topic.json", "w"), ensure_ascii=False, indent=1)
    except Exception as e:  # noqa: BLE001
        t["error"] = repr(e)
    summary["topicDetails"] = t

# 3) ab-ilan.com WordPress API
st, hd, raw = http("https://ab-ilan.com/wp-json/wp/v2/categories?per_page=100&_fields=id,name,slug,parent,count")
a = {"categories_status": st, "cors": hd.get("Access-Control-Allow-Origin")}
try:
    cats = json.loads(raw)
    a["categories"] = [c for c in cats if c.get("count", 0) > 0]
except Exception as e:  # noqa: BLE001
    a["error"] = repr(e)
st, hd, raw = http("https://ab-ilan.com/wp-json/wp/v2/posts?per_page=5&_fields=id,date,link,title,categories,excerpt")
a["posts_status"] = st
try:
    a["posts"] = [{"date": p["date"], "title": p["title"]["rendered"], "cats": p["categories"]} for p in json.loads(raw)]
except Exception as e:  # noqa: BLE001
    a["posts_error"] = repr(e)
summary["abilan"] = a

json.dump(summary, open(f"{OUT}/summary.json", "w"), ensure_ascii=False, indent=1)
print(json.dumps(summary, ensure_ascii=False, indent=1))
sys.exit(0)
