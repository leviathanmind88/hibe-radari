"""Kaynak testi 2: ayrıntı yapıları (bütçe, koşullar, kademeli fon, ab-ilan metni)."""
import datetime as dt
import html
import json
import re
import urllib.request
import urllib.error
import uuid

UA = "Mozilla/5.0 (HibeRadari probe)"
TODAY = dt.date.today().isoformat()


def multipart(fields):
    b = uuid.uuid4().hex
    out = "".join(
        f'--{b}\r\nContent-Disposition: form-data; name="{k}"; filename="blob"\r\nContent-Type: application/json\r\n\r\n{json.dumps(v)}\r\n'
        for k, v in fields.items()) + f"--{b}--\r\n"
    return out.encode(), f"multipart/form-data; boundary={b}"


def get(url, data=None, ctype=None):
    h = {"User-Agent": UA}
    if ctype:
        h["Content-Type"] = ctype
    try:
        with urllib.request.urlopen(urllib.request.Request(url, data=data, headers=h), timeout=60) as r:
            return r.status, r.read()
    except urllib.error.HTTPError as e:
        return e.code, e.read()


def text(s, n):
    s = html.unescape(re.sub(r"<[^>]+>", " ", s or ""))
    return re.sub(r"\s+", " ", s).strip()[:n]


def search(types, page=1):
    body, ct = multipart({"query": {"bool": {"must": [{"terms": {"type": types}}, {"terms": {"status": ["31094501", "31094502"]}}]}},
                          "languages": ["en"], "sort": {"order": "ASC", "field": "deadlineDate"}})
    st, raw = get(f"https://api.tech.ec.europa.eu/search-api/prod/rest/search?apiKey=SEDIA&text=***&pageSize=100&pageNumber={page}", body, ct)
    return json.loads(raw)


def fut(md):
    return [d[:10] for d in md.get("deadlineDate", []) if d[:10] >= TODAY]


j = search(["1"], 3)
pick = None
counts = {}
for r in j["results"]:
    md = r["metadata"]
    ident = md["identifier"][0]
    counts[ident.split("-")[0]] = counts.get(ident.split("-")[0], 0) + 1
    if not pick and ident.startswith("HORIZON") and fut(md):
        pick = ident
print("TYPE1 total", j["totalResults"], "page3 prefixes", counts)
print("PICK", pick)
st, raw = get(f"https://ec.europa.eu/info/funding-tenders/opportunities/data/topicDetails/{pick.lower()}.json")
td = json.loads(raw)["TopicDetails"]
print("conditions:", text(td.get("conditions"), 1200))
print("description:", text(td.get("description"), 400))
print("budgetOverviewJSONItem:", json.dumps(td.get("budgetOverviewJSONItem"))[:1500])
print("allowPartnerSearch:", td.get("allowPartnerSearch"), "sme:", td.get("sme"), "tags:", td.get("tags"), "keywords:", td.get("keywords"))
print("actions:", json.dumps(td.get("actions"))[:800])

j8 = search(["8"])
print("TYPE8 total", j8["totalResults"])
if j8["results"]:
    md = j8["results"][0]["metadata"]
    print("TYPE8 sample:", json.dumps({k: md.get(k) for k in ["identifier", "title", "url", "startDate", "deadlineDate", "frameworkProgramme", "callIdentifier", "typesOfAction", "esST_URL"]})[:1200])

# Tüm sayfa önekleri
allp = {}
total = j["totalResults"]
for p in range(1, (total + 99) // 100 + 1):
    for r in search(["1"], p)["results"]:
        md = r["metadata"]
        pre = md["identifier"][0].split("-")[0]
        key = pre + (" (gelecek)" if fut(md) else " (eski)")
        allp[key] = allp.get(key, 0) + 1
print("PREFIX COUNTS:", json.dumps(dict(sorted(allp.items(), key=lambda x: -x[1]))))

st, raw = get("https://ab-ilan.com/wp-json/wp/v2/posts?categories=29,35,38&categories_exclude=14118,3&per_page=6&_fields=id,date,link,title,categories,content")
for p in json.loads(raw):
    print("ABILAN", p["date"], p["title"]["rendered"], p["categories"])
    t = text(p["content"]["rendered"], 4000)
    for m in re.finditer(r"(?i)(son başvuru|başvuru tarih|deadline|son tarih|kimler başvur|uygun başvuru)", t):
        print("   ...", t[max(0, m.start() - 60): m.start() + 160])
