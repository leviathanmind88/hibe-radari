"""Hibe Radarı toplayıcısı.

Kaynaklar:
  1. AB Funding & Tenders Portalı (SEDIA arama servisi + konu ayrıntıları)
  2. ab-ilan.com (WordPress veri servisi; hibe kategorileri)

Artımlı çalışır: daha önce görülen ilanların ayrıntısını tekrar çekmez,
yalnızca tarih/durum günceller. Son tarihi geçenleri listeden çıkarır.
Sadece Python standart kütüphanesi kullanır.

Çıktılar:
  docs/data/calls.json  – sitenin okuduğu açık çağrılar
  docs/data/meta.json   – son çalıştırma bilgisi ve kayıt
  state/store.json      – toplayıcının hafızası (görülen ilanlar)
"""
from __future__ import annotations

import datetime as dt
import html
import json
import os
import re
import ssl
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import partners  # noqa: E402
import editor  # noqa: E402
import digest  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
STORE = os.path.join(ROOT, "state", "store.json")
OUT_CALLS = os.path.join(ROOT, "docs", "data", "calls.json")
OUT_META = os.path.join(ROOT, "docs", "data", "meta.json")
OUT_PARTNERS = os.path.join(ROOT, "docs", "data", "partners.json")

UA = "Mozilla/5.0 (compatible; HibeRadari/1.0; +https://github.com/leviathanmind88/hibe-radari)"
TODAY = dt.datetime.now(dt.timezone(dt.timedelta(hours=3))).date()  # Türkiye saati
TODAY_S = TODAY.isoformat()
NOW_S = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

# Supabase: veriler ve durum artık herkese açık depoda değil, girişli veritabanında
SB_URL = os.environ.get("SUPABASE_URL", "").rstrip("/")
SB_KEY = os.environ.get("SUPABASE_SECRET_KEY", "")
SB_ON = bool(SB_URL and SB_KEY)


def sb_req(method: str, path: str, body: bytes | None = None, extra: dict | None = None):
    h = {"apikey": SB_KEY, "Content-Type": "application/json", "Accept": "application/json"}
    h.update(extra or {})
    req = urllib.request.Request(SB_URL + "/rest/v1/" + path, data=body, headers=h, method=method)
    for k in range(4):
        try:
            with urllib.request.urlopen(req, timeout=120) as r:
                return r.status, r.read()
        except urllib.error.HTTPError as e:
            if e.code < 500 or k == 3:
                raise RuntimeError(f"Supabase {method} {path}: {e.code} {e.read()[:300]!r}")
        except Exception:  # noqa: BLE001
            if k == 3:
                raise
        time.sleep(3 * (k + 1))


def sb_get(key: str):
    _, b = sb_req("GET", "docs?select=data&key=eq." + urllib.parse.quote(key))
    rows = json.loads(b or b"[]")
    return rows[0]["data"] if rows else None


def sb_put(key: str, obj) -> None:
    body = json.dumps({"key": key, "data": obj, "updated_at": NOW_S}, ensure_ascii=False, separators=(",", ":")).encode()
    sb_req("POST", "docs?on_conflict=key", body, {"Prefer": "resolution=merge-duplicates,return=minimal"})


SEDIA = "https://api.tech.ec.europa.eu/search-api/prod/rest/search?apiKey=SEDIA&text=***&pageSize=100&pageNumber={p}"
TOPIC_JSON = "https://ec.europa.eu/info/funding-tenders/opportunities/data/topicDetails/{id}.json"
TOPIC_URL = "https://ec.europa.eu/info/funding-tenders/opportunities/portal/screen/opportunities/topic-details/{id}"
CASCADE_URL = "https://ec.europa.eu/info/funding-tenders/opportunities/portal/screen/opportunities/competitive-calls-cs/{id}"
ABILAN_API = "https://ab-ilan.com/wp-json/wp/v2/posts"
ABILAN_CATS = [7, 29, 35, 38]          # Proje-Hibe-Fonlar, AB Projeleri, Kalkınma Ajansı Projeleri, Diğer Hibe Duyuruları
ABILAN_DEAD = {3, 14118}               # Yayından Kalkan, Süresi Doldu

PROGRAMMES = {
    "HORIZON": "Ufuk Avrupa (Horizon Europe)", "ERC": "Ufuk Avrupa – ERC", "EURATOM": "Euratom",
    "ERASMUS": "Erasmus+", "ESC": "Avrupa Dayanışma Programı", "DIGITAL": "Dijital Avrupa",
    "SMP": "Tek Pazar Programı", "CREA": "Yaratıcı Avrupa", "CERV": "CERV", "LIFE": "LIFE",
    "EU4H": "AB4Sağlık", "INNOVFUND": "İnovasyon Fonu", "EDF": "Avrupa Savunma Fonu",
    "JUST": "Adalet Programı", "ISF": "İç Güvenlik Fonu", "AMIF": "Göç ve Sığınma Fonu (AMIF)",
    "BMVI": "Sınır Yönetimi (BMVI)", "JTM": "Adil Geçiş Mekanizması", "PPPA": "Pilot Projeler ve Hazırlık Eylemleri",
    "NDICI": "Küresel Avrupa (NDICI)", "EMFAF": "Denizcilik ve Balıkçılık Fonu (EMFAF)", "HUMA": "İnsani Yardım",
    "CEF": "Avrupa'yı Bağlama Fonu (CEF)", "SOCPL": "Sosyal Diyalog", "ESF": "ESF+", "I3": "Bölgelerarası İnovasyon Yatırımları (I3)",
    "UCPM": "AB Sivil Koruma Mekanizması", "RFCS": "Kömür ve Çelik Araştırma Fonu", "EUAF": "Dolandırıcılıkla Mücadele (EUAF)",
    "PERI": "Pericles IV", "RENEWFM": "Yenilenebilir Enerji Finansman Mekanizması", "EUBA": "AB Kurum ve Ajansları",
}
# Türkiye'nin 2021-2027 döneminde katıldığı programlar (AB Başkanlığı listesi)
TR_YES = {"HORIZON", "ERC", "ERASMUS", "ESC", "DIGITAL", "UCPM"}
TR_PARTIAL = {"SMP", "NDICI"}

PUBLIC_RE = re.compile(
    r"\b(public authorit\w*|local (and regional )?authorit\w*|regional authorit\w*|municipal\w*|"
    r"cities\b|city administrations?|public bod(y|ies)|public administrations?|local governments?|"
    r"public sector bod\w*|public buyers?|public procurers?)", re.I)

# Belediye / kamu kurumunun gerçekten rol aldığını gösteren güçlü ifadeler (tek geçen "cities" yetmez)
STRONG_PUB = re.compile(
    r"\b(public authorit\w*|local (and regional )?authorit\w*|regional authorit\w*|municipal\w*|city administrations?|"
    r"public bod(y|ies)|public administrations?|local governments?|public sector (bod\w*|organisations?|organizations?)|"
    r"public buyers?|public procurers?|city authorit\w*|urban authorit\w*|local administrations?)", re.I)
CITY_ROLE = re.compile(
    r"\b(pilot|participating|follower|lighthouse|frontrunner|twin|demonstrat\w*|replicat\w*|front-?runner) "
    r"(cities|municipalities|towns|local authorities)\b|\bcities (should|will|must|shall|are expected)\b", re.I)


def public_signal(text: str) -> bool:
    n = len(STRONG_PUB.findall(text))
    return n >= 2 or bool(CITY_ROLE.search(text)) or (n >= 1 and bool(editor.LEAD_REQ_RE.search(text)))


TR_MONTHS = {"ocak": 1, "şubat": 2, "subat": 2, "mart": 3, "nisan": 4, "mayıs": 5, "mayis": 5, "haziran": 6,
             "temmuz": 7, "ağustos": 8, "agustos": 8, "eylül": 9, "eylul": 9, "ekim": 10, "kasım": 11,
             "kasim": 11, "aralık": 12, "aralik": 12}
EN_MONTHS = {m: i for i, m in enumerate(["january", "february", "march", "april", "may", "june", "july",
                                          "august", "september", "october", "november", "december"], 1)}
DATE_RE = re.compile(
    r"(\d{1,2})\s+(" + "|".join(list(TR_MONTHS) + list(EN_MONTHS)) + r")\s+(\d{4})"
    r"|(\d{1,2})[./](\d{1,2})[./](\d{4})", re.I)
DEADLINE_KW = re.compile(r"son\s+başvuru(\s+tarihi)?|başvuru(lar)?\s+için\s+son\s+tarih|son\s+tarih|başvuru\s+tarihi|"
                         r"deadline|başvurular\s+\d{1,2}\s+\w+\s+\d{4}\s+tarihine\s+kadar", re.I)

APPLICANT_TAGS = [
    ("Belediye", r"belediye|yerel yönetim|mahalli idare|il özel idare"),
    ("Kamu kurumu", r"kamu kurum|kamu idare|kamu kuruluş|mahalli idare birlik"),
    ("Üniversite", r"üniversite|yükseköğretim"),
    ("STK", r"dernek|vakıf|vakıflar|sivil toplum|\bstk"),
    ("Kooperatif / birlik", r"kooperatif|meslek odası|odalar|borsa|birlikler"),
    ("Şirket / KOBİ", r"şirket|işletme|kobi|girişim|firma"),
]
INDIVIDUAL_TITLE = re.compile(r"katılımcı çağrısı|burs|staj|gönüllü|webinar|eğitim kursu|kurs fırsatı|seyahat deste|"
                              r"alımı|alım ilanı|yarışma|fellowship|doktora sonrası", re.I)
MONEY_RE = re.compile(r"(\d[\d.,]*\s*(milyon|milyar|bin)?\s*(TL|₺|avro|euro|EUR|€|dolar|USD|\$))(?![a-zçğıöşü])", re.I)

log: list[str] = []


def say(msg: str) -> None:
    print(msg, flush=True)
    log.append(msg)


# ---------------------------------------------------------------- HTTP

_SSL: dict[str, ssl.SSLContext] = {}


def aia_context(host: str) -> ssl.SSLContext:
    """Bazı kamu siteleri (cfcu.gov.tr gibi) ara sertifikayı göndermiyor; tarayıcılar bunu sertifikadaki
    AIA adresinden tamamlar. Burada da aynısı yapılır. Doğrulama kapanmaz: kısmi zincir kapalı olduğundan
    indirilen ara sertifika sistemdeki bir köke zincirlenmek zorunda."""
    if host not in _SSL:
        pem = ssl.get_server_certificate((host, 443), timeout=30)
        out = subprocess.run(["openssl", "x509", "-noout", "-ext", "authorityInfoAccess"],
                             input=pem.encode(), capture_output=True, timeout=30).stdout.decode()
        m = re.search(r"CA Issuers - URI:(\S+)", out)
        if not m:
            raise ssl.SSLError(f"{host}: AIA adresi yok")
        raw = urllib.request.urlopen(urllib.request.Request(m.group(1), headers={"User-Agent": UA}), timeout=30).read()
        inter = raw.decode() if b"-----BEGIN" in raw else ssl.DER_cert_to_PEM_cert(raw)
        c = ssl.create_default_context()
        c.verify_flags &= ~getattr(ssl, "VERIFY_X509_PARTIAL_CHAIN", 0)
        c.load_verify_locations(cadata=inter)
        _SSL[host] = c
    return _SSL[host]


def http(url: str, data: bytes | None = None, ctype: str | None = None, tries: int = 3, accept: str = "application/json") -> bytes:
    h = {"User-Agent": UA, "Accept": accept}
    if ctype:
        h["Content-Type"] = ctype
    host = urllib.parse.urlparse(url).hostname or ""
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, data=data, headers=h), timeout=60,
                                        context=_SSL.get(host)) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code in (404, 400, 403):
                raise
            err = e
        except urllib.error.URLError as e:
            err = e
            if isinstance(e.reason, ssl.SSLCertVerificationError) and host not in _SSL:
                try:
                    aia_context(host)
                    continue
                except Exception as e2:  # noqa: BLE001
                    err = e2
        except Exception as e:  # noqa: BLE001
            err = e
        time.sleep(2 + 3 * i)
    raise err  # type: ignore[possibly-undefined]


def multipart(fields: dict) -> tuple[bytes, str]:
    b = uuid.uuid4().hex
    body = "".join(
        f'--{b}\r\nContent-Disposition: form-data; name="{k}"; filename="blob"\r\n'
        f"Content-Type: application/json\r\n\r\n{json.dumps(v)}\r\n" for k, v in fields.items()
    ) + f"--{b}--\r\n"
    return body.encode(), f"multipart/form-data; boundary={b}"


def plain(s: str | None, n: int | None = None) -> str:
    s = html.unescape(re.sub(r"<[^>]+>", " ", s or ""))
    s = re.sub(r"\s+", " ", s).strip()
    if n and len(s) > n:
        s = s[:n].rsplit(" ", 1)[0] + "…"
    return s


# ---------------------------------------------------------------- AB portalı

def sedia_search(types: list[str]) -> list[dict]:
    query = {"bool": {"must": [{"terms": {"type": types}},
                               {"terms": {"status": ["31094501", "31094502"]}}]}}
    body, ct = multipart({"query": query, "languages": ["en"],
                          "sort": {"order": "ASC", "field": "deadlineDate"}})
    out, page, total = [], 1, None
    while True:
        j = json.loads(http(SEDIA.format(p=page), body, ct))
        total = j.get("totalResults", 0)
        res = j.get("results", [])
        out.extend(res)
        if not res or len(out) >= total or page >= 40:
            break
        page += 1
    return out


def first(md: dict, k: str, default=None):
    v = md.get(k)
    if isinstance(v, list):
        return v[0] if v else default
    return v if v is not None else default


def eu_individual(ident: str, title: str) -> bool:
    if ident.startswith("ERC-"):
        return True
    if re.search(r"MSCA-\d{4}-PF", ident):
        return True
    return bool(re.search(r"postdoctoral fellowship", title, re.I))


def eu_budget(td: dict, ident: str) -> dict:
    out: dict = {}
    try:
        m = (td.get("budgetOverviewJSONItem") or {}).get("budgetTopicActionMap") or {}
        for rows in m.values():
            for r in rows:
                if not str(r.get("action", "")).startswith(ident):
                    continue
                total = sum(float(v) for v in (r.get("budgetYearMap") or {}).values() if str(v).replace(".", "").isdigit())
                if total:
                    out["total"] = out.get("total", 0) + total
                if r.get("expectedGrants"):
                    out["grants"] = r["expectedGrants"]
                if r.get("maxContribution"):
                    out["max"] = r["maxContribution"]
                if r.get("minContribution"):
                    out["min"] = r["minContribution"]
    except Exception:  # noqa: BLE001
        pass
    return out


def fmt_eur(x: float) -> str:
    if x >= 1e6:
        s = f"{x / 1e6:.1f}".replace(".", ",")
        return f"{s[:-2] if s.endswith(',0') else s} milyon €"
    if x >= 1e3:
        return f"{x / 1e3:.0f} bin €"
    return f"{x:.0f} €"


def budget_text(b: dict) -> str:
    parts = []
    if b.get("total"):
        parts.append(f"Konu bütçesi {fmt_eur(b['total'])}")
    if b.get("max"):
        parts.append(f"proje başına en fazla {fmt_eur(float(b['max']))}")
    if b.get("grants"):
        parts.append(f"~{b['grants']} proje")
    return ", ".join(parts)


def apply_editor_eu(item: dict, text: str) -> None:
    full = (text or "") or item.get("summary", "")
    item["explicitExcl"] = bool(editor.EXPLICIT_EXCL.search(full))
    item["scaleOk"], item["scaleWhy"] = editor.scale(item.get("title", ""), full, "en")
    item["fit"], item["fitWhy"] = eu_fit(item)
    item["brief"], item["verdict"] = editor.eu(item, text)
    item["edVer"] = editor.ED_VER


def collect_eu(store: dict, stats: dict) -> None:
    eu = store.setdefault("eu", {})
    seen = store.setdefault("seen", {})
    alive: set[str] = set()
    new = updated = excluded = 0
    details_budget = 600  # tek çalıştırmada en fazla bu kadar yeni konu için ayrıntı çek
    ed_budget = 700       # editör sürümü değişince yeniden işlenecek eski kayıt sayısı

    for types, kind in ((["1"], "topic"), (["8"], "cascade"), (["2"], "external")):
        results = sedia_search(types)
        stats[f"eu_{kind}_raw"] = len(results)
        for r in results:
            md = r.get("metadata", {})
            ident = first(md, "identifier", "")
            title = plain(first(md, "title", ""))
            if not ident or not title:
                continue
            deadlines = sorted({d[:10] for d in md.get("deadlineDate") or [] if d[:10] >= TODAY_S})
            if not deadlines:
                continue  # süresi geçmiş ama "açık" görünen kayıtlar
            if kind == "external":   # EuropeAid (AB dış yardımı): yalnızca Türkiye'ye yönelik çağrılar
                suffix = ident.rsplit("/", 1)[-1].upper()
                scope = title + (" " + json.dumps(md, ensure_ascii=False) if suffix == "MULTI" else "")
                if not (suffix == "TR" or re.search(r"t[üu]rk(iye|ey)|turkiye", scope, re.I)):
                    continue
                key = "ea:" + ident
                alive.add(key)
                item = eu.get(key) or {
                    "id": key, "src": "eu", "kind": "external", "title": title, "code": ident, "call": "",
                    "programme": "AB dış yardımı (EuropeAid)", "prog": "EUROPEAID", "tr": "evet", "prize": False,
                    "tags": ["Türkiye'ye özel"], "summary": plain(first(md, "description", "") or "", 900), "budget": "",
                    "partnerSearch": False, "firstSeen": seen.get(key, TODAY_S), "deadlineModel": "", "start": None,
                    "action": plain(first(md, "contractType", "") or "", 80),
                    "url": first(md, "url", "") or r.get("url", "")}
                item.update({"deadline": deadlines[0], "deadlines": deadlines, "status": "open"})
                apply_editor_eu(item, item["summary"])
                floor_verdict(item, "AB'nin Türkiye'ye özel çağrısı")
                if key not in eu:
                    new += 1
                eu[key] = item
                seen.setdefault(key, TODAY_S)
                continue
            if kind == "topic" and eu_individual(ident, title):
                excluded += 1
                continue
            key = f"eu:{ident}"
            start = (first(md, "startDate", "") or "")[:10] or None
            status = "forthcoming" if first(md, "status") == "31094501" or (start and start > TODAY_S) else "open"
            types_of_action = md.get("typesOfAction") or []
            prefix = ident.split("-")[0].upper() if kind == "topic" else "CASCADE"
            alive.add(key)

            item = eu.get(key)
            if item:
                item.update({"deadline": deadlines[0], "deadlines": deadlines, "start": start, "status": status})
                if kind == "topic" and "callTitle" not in item and details_budget > 0:
                    details_budget -= 1  # eski kayıtlara çağrı başlığını bir kez ekle
                    try:
                        td = json.loads(http(TOPIC_JSON.format(id=ident.lower()))).get("TopicDetails", {})
                        item["callTitle"] = plain(td.get("callTitle"), 200)
                        time.sleep(0.1)
                    except Exception:  # noqa: BLE001
                        item["callTitle"] = ""
                if item.get("edVer") != editor.ED_VER and ed_budget > 0:
                    ed_budget -= 1
                    text = ""
                    if kind == "topic":
                        try:
                            td = json.loads(http(TOPIC_JSON.format(id=ident.lower()))).get("TopicDetails", {})
                            text = plain(td.get("description")) + " " + plain(td.get("conditions"))
                            tg = [t for t in item.get("tags", []) if t != "Kamu / yerel yönetim"]
                            item["tags"] = tg + (["Kamu / yerel yönetim"] if public_signal(text) else [])
                            item.pop("detailError", None)
                            if not item.get("summary"):
                                item["summary"] = plain(td.get("description"), 900)
                            b = eu_budget(td, ident)
                            item.update({"bmax": b.get("max") or 0, "btotal": b.get("total") or 0, "grants": b.get("grants") or 0})
                            time.sleep(0.1)
                        except Exception:  # noqa: BLE001
                            text = item.get("summary", "")
                    apply_editor_eu(item, text)
                updated += 1
                continue

            if kind == "topic":
                url = TOPIC_URL.format(id=ident.lower())
                programme = PROGRAMMES.get(prefix, prefix)
                tr = "evet" if prefix in TR_YES else "kismen" if prefix in TR_PARTIAL else "hayir"
            else:
                m = re.search(r"/(\d+)COMPETITIVE_CALL", first(md, "url", "") or "")
                url = CASCADE_URL.format(id=m.group(1)) if m else first(md, "url", "")
                programme = "Kademeli fon (FSTP)"
                tr = "kontrol"
            item = {
                "id": key, "src": "eu", "kind": kind, "title": title, "code": ident,
                "call": first(md, "callIdentifier", "") or "", "programme": programme, "prog": prefix,
                "start": start, "deadline": deadlines[0], "deadlines": deadlines,
                "deadlineModel": first(md, "deadlineModel", "") or "", "status": status,
                "action": plain(" / ".join(types_of_action), 120), "url": url, "tr": tr,
                "prize": bool(re.search(r"prize", " ".join(types_of_action) + " " + title, re.I)),
                "tags": [], "summary": "", "budget": "", "partnerSearch": False,
                "firstSeen": seen.get(key, TODAY_S),
            }
            if kind == "topic" and details_budget > 0:
                details_budget -= 1
                try:
                    td = json.loads(http(TOPIC_JSON.format(id=ident.lower()))).get("TopicDetails", {})
                    desc = plain(td.get("description"))
                    cond = plain(td.get("conditions"))
                    item["summary"] = plain(td.get("description"), 900)
                    item["callTitle"] = plain(td.get("callTitle"), 200)
                    b = eu_budget(td, ident)
                    item["budget"] = budget_text(b)
                    item["partnerSearch"] = bool(td.get("allowPartnerSearch"))
                    if td.get("sme"):
                        item["tags"].append("KOBİ")
                    if public_signal(desc + " " + cond):
                        item["tags"].append("Kamu / yerel yönetim")
                    if re.search(r"\bconsorti", desc + cond, re.I):
                        item["tags"].append("Konsorsiyum")
                    item.update({"bmax": b.get("max") or 0, "btotal": b.get("total") or 0, "grants": b.get("grants") or 0})
                    item["_text"] = desc + " " + cond
                    time.sleep(0.15)
                except Exception as e:  # noqa: BLE001
                    item["detailError"] = str(e)[:120]
            if item["prize"]:
                item["tags"].append("Ödül")
            if kind == "cascade":
                item["tags"].append("Kademeli fon")
            apply_editor_eu(item, item.pop("_text", item.get("summary", "")))
            eu[key] = item
            seen.setdefault(key, TODAY_S)
            new += 1

    # artık listede olmayan ya da süresi geçenleri çıkar
    for key in list(eu):
        if key not in alive:
            del eu[key]
    stats.update({"eu_new": new, "eu_updated": updated, "eu_excluded_individual": excluded, "eu_open": len(eu)})


# ---------------------------------------------------------------- ab-ilan

def parse_date(m: re.Match) -> str | None:
    try:
        if m.group(1):
            mon = m.group(2).lower()
            mon_n = TR_MONTHS.get(mon) or EN_MONTHS.get(mon)
            return dt.date(int(m.group(3)), mon_n, int(m.group(1))).isoformat()
        return dt.date(int(m.group(6)), int(m.group(5)), int(m.group(4))).isoformat()
    except Exception:  # noqa: BLE001
        return None


def find_deadline(text: str) -> str | None:
    found = []
    for kw in DEADLINE_KW.finditer(text):
        window = text[kw.start(): kw.end() + 90]
        m = DATE_RE.search(window)
        if m:
            d = parse_date(m)
            if d:
                found.append(d)
    for kw in re.finditer(r"tarihleri arasında|tarihine kadar|tarihinde sona|tarihine dek", text, re.I):
        window = text[max(0, kw.start() - 60): kw.start()]
        ms = list(DATE_RE.finditer(window))
        if ms:
            d = parse_date(ms[-1])
            if d:
                found.append(d)
    future = sorted(d for d in found if d >= TODAY_S)
    if future:
        return future[0]
    return max(found) if found else None


def official_link(content_html: str) -> str:
    for m in re.finditer(r'<a[^>]+href="(https?://[^"]+)"[^>]*>(.*?)</a>', content_html, re.I | re.S):
        href, label = m.group(1), plain(m.group(2)).lower()
        if "ab-ilan.com" in href:
            continue
        if any(w in label for w in ("tıkla", "başvuru", "ayrıntı", "detay", "bilgi", "rehber")):
            return href
    return ""


def collect_abilan(store: dict, stats: dict) -> None:
    ab = store.setdefault("abilan", {})
    seen = store.setdefault("seen", {})
    since = store.get("abilanLast") or (TODAY - dt.timedelta(days=150)).isoformat() + "T00:00:00"
    new = skipped = 0
    page, newest = 1, since
    while True:
        qs = urllib.parse.urlencode({
            "categories": ",".join(map(str, ABILAN_CATS)), "categories_exclude": ",".join(map(str, ABILAN_DEAD)),
            "after": since, "per_page": 100, "page": page, "orderby": "date", "order": "asc",
            "_fields": "id,date,link,title,categories,content"})
        try:
            posts = json.loads(http(f"{ABILAN_API}?{qs}"))
        except urllib.error.HTTPError as e:
            if e.code == 400 and page > 1:
                break  # sayfa sonu
            raise
        if not posts:
            break
        for p in posts:
            key = f"ab:{p['id']}"
            newest = max(newest, p["date"])
            if key in seen:
                continue
            seen[key] = TODAY_S
            title = plain(p["title"]["rendered"])
            content = p["content"]["rendered"]
            text = plain(content)
            if INDIVIDUAL_TITLE.search(title):
                skipped += 1
                continue
            cats = set(p.get("categories") or [])
            prof = abilan_profile(title, text, cats)
            tags = prof["tags"]
            if not tags and re.search(r"gerçek kişi|bireysel başvuru|öğrenciler", text, re.I):
                skipped += 1
                continue
            deadline = find_deadline(text)
            if deadline and deadline < TODAY_S:
                skipped += 1
                continue
            money = [m.group(1).strip() for m in MONEY_RE.finditer(text)][:2]
            ab[key] = {
                "id": key, "src": "abilan", "kind": "post", "title": title, "code": "",
                "call": "", "programme": "Kalkınma Ajansı" if 35 in cats else "AB (ab-ilan)" if 29 in cats else "Diğer hibe",
                "prog": "KA" if 35 in cats else "ABILAN",
                "start": p["date"][:10], "deadline": deadline, "deadlines": [deadline] if deadline else [],
                "deadlineModel": "", "status": "open", "action": "", "url": p["link"],
                "official": official_link(content), "tr": "evet" if 35 in cats else "kontrol", "prize": False,
                "tags": tags + ([] if deadline else ["Tarih belirsiz"]), "summary": "",
                "budget": " / ".join(dict.fromkeys(money)), "partnerSearch": False, "firstSeen": TODAY_S,
                "region": prof["region"], "regionOk": prof["regionOk"], "org": prof["org"],
                "fit": prof["fit"], "fitWhy": prof["fitWhy"], "profVer": PROF_VER, "soft": bool(prof.get("soft")),
            }
            ab[key]["tr"] = "kontrol" if 29 in cats and 35 not in cats else "evet"
            ab[key]["source"] = editor.source_name(ab[key])
            ab[key]["brief"], ab[key]["verdict"] = editor.ab(ab[key], text)
            new += 1
        if len(posts) < 100:
            break
        page += 1
    store["abilanLast"] = newest

    # kayıtlıların "Süresi Doldu"ya taşınıp taşınmadığını kontrol et
    ids = [k.split(":")[1] for k in ab]
    for i in range(0, len(ids), 100):
        chunk = ids[i:i + 100]
        try:
            qs = urllib.parse.urlencode({"include": ",".join(chunk), "per_page": 100, "_fields": "id,categories"})
            alive = {str(p["id"]): set(p.get("categories") or []) for p in json.loads(http(f"{ABILAN_API}?{qs}"))}
        except Exception:  # noqa: BLE001
            continue
        for pid in chunk:
            if pid not in alive or alive[pid] & ABILAN_DEAD:
                ab.pop(f"ab:{pid}", None)

    # süresi geçenler ve 60 günü geçmiş tarihsizler
    for key, it in list(ab.items()):
        if it["deadline"] and it["deadline"] < TODAY_S:
            del ab[key]
        elif not it["deadline"] and it["start"] < (TODAY - dt.timedelta(days=60)).isoformat():
            del ab[key]
    stats.update({"abilan_new": new, "abilan_skipped": skipped, "abilan_open": len(ab)})



# ---------------------------------------------------------------- resmi kurum siteleri
# İlanı yayımlayan kurumun kendi sitesi: İZKA (WordPress API), AB Başkanlığı duyuruları, CFCU duyuruları,
# Interreg NEXT MED çağrı sayfası. Her çalıştırmada yalnızca yeni duyurular okunur.
IZKA_API = "https://izka.org.tr/wp-json/wp/v2/posts"
ABGOV = "https://www.ab.gov.tr/"
CFCU = "https://www.cfcu.gov.tr"
NEXTMED = "https://www.interregnextmed.eu/"

PROG_TITLE = re.compile(r"destek program|hibe|teklif çağrı|mali destek|teknik destek|sogep|fizibilite|"
                        r"grant scheme|grant programme|call for proposals|call for project", re.I)
NOT_CALL = re.compile(r"sonuç|bilgilendirme|toplantı|değerlendirici|webinar|tamamland|ödül|tören|imza|burs|uzman|"
                      r"personel|sınav|sıkça sorulan|finansman anlaşma|danışma|results?\b|ceremony|meeting|info ?day|"
                      r"recruitment|exam|scholarship|contract notice|tender|licen[cs]e|amendment|closed", re.I)
FIRM_ONLY = re.compile(r"işletme|girişim(ci|ler)|kobi|yatırım|hamle|enhancer|accelerate|üretimde yeşil", re.I)
EN_PUBLIC = re.compile(r"municipalit|local authorit|local government|local administration|public bod|public authorit|"
                       r"public institution|regional authorit", re.I)


def trl(t: str) -> str:
    """Türkçe küçük harf (I→ı, İ→i); uzunluk korunur."""
    return t.replace("I", "ı").replace("İ", "i").lower()


def hit(rx: re.Pattern, t: str) -> bool:
    return bool(rx.search(t) or rx.search(trl(t)))


TITLE_NEWS = re.compile(
    r"(\s+için)?\s*[-–:|,]?\s*(başvuru(lar)?(ı)?\s+(açıldı|başladı|başlıyor|devam ediyor|sürüyor|alınıyor)|"
    r"ilan edildi|yayımlandı|yayınlandı|açıldı|başladı|sizi bekliyor|bekliyor|duyurusu)\s*[!.]*\s*$")


def clean_title(t: str) -> str:
    """Haber kalıbını başlıktan atar: '… Programı Başvuruları Başladı!' → '… Programı'."""
    t = re.sub(r"\s+", " ", t).strip().strip('"“”')
    if t.count('"') % 2:
        t = t.replace('"', "")
    for _ in range(2):
        m = TITLE_NEWS.search(trl(t))
        if not m or m.start() < 12:
            break
        t = t[:m.start()].rstrip(" -–:|,")
    return t


def html_text(h: str) -> str:
    h = re.sub(r"<(script|style)[^>]*>.*?</\1>", " ", h, flags=re.S | re.I)
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", h))).strip()


def page_links(h: str, rx: str) -> list[tuple[str, str]]:
    out = []
    for a, t in re.findall(r'<a[^>]+href="([^"]+)"[^>]*>(.*?)</a>', h, re.S):
        m = re.search(rx, a)
        t = html_text(t)
        if m and t:
            out.append((a, t))
    return list(dict.fromkeys(out))


def src_izka(known: set) -> list[dict]:
    since = (TODAY - dt.timedelta(days=150)).isoformat() + "T00:00:00"
    qs = urllib.parse.urlencode({"after": since, "per_page": 100, "orderby": "date", "order": "desc",
                                 "_fields": "id,date,link,title,content"})
    out = []
    for p in json.loads(http(f"{IZKA_API}?{qs}")):
        title = plain(p["title"]["rendered"])
        if not hit(PROG_TITLE, title) or hit(NOT_CALL, title):
            continue
        out.append({"key": f"izka:{p['id']}", "org": "İzmir KA (İZKA)", "prog": "IZKA", "title": title,
                    "url": p["link"], "date": p["date"][:10], "text": plain(p["content"]["rendered"]),
                    "official": official_link(p["content"]["rendered"]), "lang": "tr"})
    return out


def src_abgov(known: set) -> list[dict]:
    out = []
    h = http(ABGOV + "duyurular_42.html", accept="text/html").decode("utf-8", "ignore")
    for a, title in page_links(h, r"_(\d+)\.html$"):
        pid = re.search(r"_(\d+)\.html$", a).group(1)
        key = f"abgov:{pid}"
        if key in known or not hit(PROG_TITLE, title) or hit(NOT_CALL, title):
            continue
        url = urllib.parse.urljoin(ABGOV, a)
        try:
            ph = http(url, accept="text/html").decode("utf-8", "ignore")
        except Exception:  # noqa: BLE001
            continue
        i = ph.find('id="printBody"')
        body = ph[i: i + 20000] if i >= 0 else ""
        for end in ("<!--/CONTENT", "<!-- /CONTENT", 'id="footer"', 'class="footer'):
            j = body.find(end)
            if j > 0:
                body = body[:j]
        m = re.search(r"Güncelleme:\s*(\d{2})/(\d{2})/(\d{4})", ph)
        date = f"{m.group(3)}-{m.group(2)}-{m.group(1)}" if m else TODAY_S
        out.append({"key": key, "org": "AB Başkanlığı", "prog": "ABGOV", "title": title, "url": url, "date": date,
                    "text": html_text(body), "official": official_link(body), "lang": "tr"})
        time.sleep(0.3)
    return out


def src_cfcu(known: set) -> list[dict]:
    out = []
    for page in ("/announcements", "/announcements?page=1"):
        h = http(CFCU + page, accept="text/html").decode("utf-8", "ignore")
        for a, title in page_links(h, r"^/announcement/(\d+)$"):
            key = "cfcu:" + a.rsplit("/", 1)[1]
            if key in known or not hit(PROG_TITLE, title) or hit(NOT_CALL, title):
                continue
            try:
                ph = http(CFCU + a, accept="text/html").decode("utf-8", "ignore")
            except Exception:  # noqa: BLE001
                continue
            i = ph.find("field-name-body")
            body = ph[i: i + 20000] if i >= 0 else ph
            m = re.search(r"(\d{2})[./](\d{2})[./](\d{4})", html_text(ph[:i] if i > 0 else ""))
            date = f"{m.group(3)}-{m.group(2)}-{m.group(1)}" if m else TODAY_S
            out.append({"key": key, "org": "CFCU (Merkezi Finans ve İhale Birimi)", "prog": "CFCU", "title": title,
                        "url": CFCU + a, "date": date if date <= TODAY_S else TODAY_S, "text": html_text(body),
                        "official": "", "lang": "en"})
            time.sleep(0.3)
    return out


def src_nextmed(known: set) -> list[dict]:
    """İzmir, Interreg NEXT MED programının uygun bölgesinde. Menüde 'CLOSED' yazmayan çağrı sayfası açılırsa alınır."""
    out = []
    h = http(NEXTMED, accept="text/html").decode("utf-8", "ignore")
    for a, title in page_links(h, r"/apply-for-funding/[^/]+/?$"):
        if re.search(r"closed", title, re.I):
            continue
        key = "nextmed:" + a.rstrip("/").rsplit("/", 1)[1]
        try:
            text = html_text(http(a, accept="text/html").decode("utf-8", "ignore"))
        except Exception:  # noqa: BLE001
            continue
        k = text.find(title[:30])
        out.append({"key": key, "org": "Interreg NEXT MED", "prog": "NEXTMED", "title": "Interreg NEXT MED – " + title,
                    "url": a, "date": TODAY_S, "text": text[k if k > 0 else 0:][:8000], "official": "", "lang": "en",
                    "fit": ("evet", "Program kamu kurumlarına ve yerel yönetimlere açık; İzmir uygun bölgede")})
    return out


def floor_verdict(item: dict, label: str) -> None:
    """Uygunluğu belirsiz (kontrol) resmi çağrılar metin puanı yüzünden gizlenmesin; ortak olarak gösterilir."""
    v = item.get("verdict") or {}
    if item.get("fit") != "hayir" and item.get("regionOk") is not False and v.get("v") == "hayir":
        why = [w for w in v.get("why", []) if not w.startswith("Sonuç")]
        item["verdict"] = {"v": "ortak", "score": v.get("score", 0), "role": "Ortak / paydaş kurum",
                           "why": why + [f"Sonuç: {label}; uygunluğu rehberden kontrol edip karar verin."]}


def official_item(e: dict, seen: dict) -> dict | None:
    title, text = e["title"], e["text"]
    prof = abilan_profile(title, text, set())
    if e["prog"] == "IZKA":
        prof.update({"org": e["org"], "region": "İzmir", "regionOk": True})
        if prof["fit"] == "hayir" and prof["fitWhy"].startswith("İlanda belediye ya da kamu kurumu ne"):
            prof["fit"], prof["fitWhy"] = "kontrol", "İZKA çağrısı: başvuru sahiplerini rehberden kontrol edin"
    if e["lang"] == "en":
        pub = EN_PUBLIC.search(text)
        prof.update({"tags": ["Kamu / yerel yönetim"] if pub else [], "region": prof.get("region") or "Türkiye",
                     "regionOk": True, "fit": "evet" if pub else "kontrol",
                     "fitWhy": "Duyuru kamu kurumlarını / yerel yönetimleri anıyor" if pub
                     else "Duyuruda başvuru sahipleri yazmıyor; rehberi kontrol edin"})
    if e.get("fit"):
        prof["fit"], prof["fitWhy"] = e["fit"]
    if hit(FIRM_ONLY, title) and not re.search(r"belediye|kamu kurum|yerel yönetim|municipal|local authorit", text, re.I):
        prof["fit"], prof["fitWhy"] = "hayir", "Başlığa göre işletmelere / girişimcilere yönelik program"
    deadline = find_deadline(text)
    if deadline and deadline < TODAY_S:
        return None
    if not deadline and e["date"] < (TODAY - dt.timedelta(days=60)).isoformat():
        return None
    money = [m.group(1).strip() for m in MONEY_RE.finditer(text)][:2]
    it = {
        "id": e["key"], "src": "resmi", "kind": "post", "title": clean_title(title), "rawTitle": title, "code": "",
        "call": "", "programme": e["org"], "prog": e["prog"], "start": e["date"], "deadline": deadline,
        "deadlines": [deadline] if deadline else [], "deadlineModel": "", "status": "open", "action": "",
        "url": e["url"], "official": e.get("official") or "", "tr": "evet", "prize": False,
        "tags": prof["tags"] + ([] if deadline else ["Tarih belirsiz"]), "summary": text[:900],
        "budget": " / ".join(dict.fromkeys(money)), "partnerSearch": False, "firstSeen": seen.get(e["key"], TODAY_S),
        "region": prof["region"], "regionOk": prof["regionOk"], "org": e["org"],
        "fit": prof["fit"], "fitWhy": prof["fitWhy"], "profVer": PROF_VER,
    }
    if e.get("soft"):
        it["soft"] = True
    it["source"] = editor.source_name(it)
    it["brief"], it["verdict"] = editor.ab(it, text)
    floor_verdict(it, f"{e['org']} tarafından duyurulan çağrı")
    return it


# Aynı çağrı birden çok yerde duyurulabiliyor (İZKA'nın kendi sitesi + ab-ilan, ab-ilan'da iki ayrı ilan…).
# Başlıktaki ayırt edici kelimeler (Türkçe ekler için ilk 5 harf), kurum ve son tarih birlikte karşılaştırılır.
CALL_STOP = ("izmir kalkınma ajansı ajans izka yılı mali destek program programı hibe çağrı çağrısı teklif proje "
             "projesi başvuru ilan edildi açıldı başladı yayımlandı yayınlandı için ile olan kapsamında duyuru "
             "the and for call calls grant scheme proposals under türkiye avrupa birliği son gün tarih uzatıldı "
             "bekliyor fırsat yeni dönem").split()
# kurum ve yer adları ayırt edici değil ("Doğu Anadolu KA Fizibilite" ≠ "Doğu Anadolu KA Teknik Destek")
PLACE_WORDS = ("doğu batı kuzey güney orta kuzeydoğu anadolu karadeniz akdeniz marmara ege trakya ahiler dicle fırat "
               "ipekyolu karacadağ mevlana serhat zafer çukurova bebka").split()
STOP_STEMS: set = set()   # ilk kullanımda doldurulur (il adları aşağıda tanımlı)


def call_words(t: str) -> set:
    """Başlığın ayırt edici kelimeleri; Türkçe ekler yüzünden ilk 4 harf karşılaştırılır (korunması / koruma → koru)."""
    if not STOP_STEMS:
        STOP_STEMS.update({w[:4] for w in CALL_STOP + PLACE_WORDS} | {trl(p_)[:4] for p_ in PROVINCES})
    out = set()
    for w in re.findall(r"[0-9a-zçğıöşüâîû]+", trl(t)):
        if w.isdigit():
            if len(w) == 4:
                out.add(w)   # yıl: "2025 Yılı …" ile "2026 Yılı …" ayrı çağrılar
            continue
        if len(w) >= 3 and w[:4] not in STOP_STEMS:
            out.add(w[:4])
    return out


def norm_url(u: str) -> str:
    u = re.sub(r"^https?://(www\.)?", "", (u or "").strip().lower())
    return re.sub(r"[?#].*$", "", u).rstrip("/")


def same_call(a: dict, b: dict) -> str:
    """Aynı çağrıysa nedenini döndürür, değilse ''."""
    if a.get("prog") == "UA" or b.get("prog") == "UA":
        return ""   # Ulusal Ajans kayıtları tek sayfayı paylaşır; her kod ayrı çağrıdır
    ua = {norm_url(a.get("url")), norm_url(a.get("official"))} - {""}
    ub = {norm_url(b.get("url")), norm_url(b.get("official"))} - {""}
    if ua & ub:
        return "aynı bağlantı"
    if a.get("org") and b.get("org") and a["org"] != b["org"]:
        return ""   # farklı ajans / kurum: aynı adlı ama ayrı programlar
    wa, wb = call_words(a.get("rawTitle") or a["title"]), call_words(b.get("rawTitle") or b["title"])
    inter = len(wa & wb)
    if not inter:
        return ""
    jac = inter / len(wa | wb)
    cont = inter / min(len(wa), len(wb))
    org_a, org_b = a.get("org") or a.get("source"), b.get("org") or b.get("source")
    same_org = bool(org_a) and org_a == org_b
    same_dl = bool(a.get("deadline")) and a.get("deadline") == b.get("deadline")
    if inter >= 2 and jac >= 0.6:
        return f"başlık benzer ({jac:.2f})"
    if inter >= 2 and cont >= 0.75 and (same_dl or (same_org and min(len(wa), len(wb)) >= 3)):
        return f"başlık içeriyor ({cont:.2f}), " + ("aynı kurum" if same_org else "aynı son tarih")
    if same_org and same_dl and cont >= 0.5:
        return "aynı kurum ve son tarih"
    return ""


def dedupe_posts(eu_items: list, posts: list, tracked: set) -> list:
    """Öncelik: takip edilen > kurumun kendi sitesi > ab-ilan; aynı öncelikte en yeni ilan kalır.
    Elenen ilanın bağlantısı kalan kaydın 'alsoAt' alanına eklenir."""
    eu_codes = {(it.get("code") or "").lower(): it["id"] for it in eu_items if it.get("code")}
    rank = {"resmi": 0, "abilan": 1}
    kept: list = []
    groups: dict = {}
    members: dict = {}
    for it in sorted(posts, key=lambda x: (x["id"] not in tracked, rank.get(x.get("src"), 2),
                                           -int(re.sub(r"\D", "", x.get("start") or "") or 0))):
        it.pop("alsoAt", None)
        m = re.search(r"topic-details/([a-z0-9\-_.]+)", (it.get("official") or "").lower())
        if m and m.group(1) in eu_codes and it["id"] not in tracked:
            it["dupOf"] = eu_codes[m.group(1)]
            say(f"tekrar: {it['id']} → {it['dupOf']} (AB portalındaki konu)")
            continue
        # kalan kayıtla ya da ona bağlanmış bir tekrarla eşleşiyorsa aynı kümeye girer
        hit_ = next(((k, why) for k in kept for m in [k] + members.get(k["id"], [])
                     for why in [same_call(m, it)] if why), None)
        if hit_ and it["id"] not in tracked:
            k, why = hit_
            it["dupOf"] = k["id"]
            members.setdefault(k["id"], []).append(it)
            groups.setdefault(k["id"], []).append({"src": it.get("src"), "org": it.get("org") or it.get("source") or "",
                                                   "url": it.get("url"), "title": it["title"]})
            say(f"tekrar: {it['id']} → {k['id']} ({why}) | {it['title'][:70]} ≈ {k['title'][:70]}")
            continue
        it.pop("dupOf", None)
        kept.append(it)
    for k in kept:
        if k["id"] in groups:
            k["alsoAt"] = groups[k["id"]]
    return kept


# ---------------------------------------------------------------- Türkiye Ulusal Ajansı (Erasmus+ / ESC ülke merkezli çağrılar)
UA_CALLS = "https://www.ua.gov.tr/anasayfa/icerikler/teklif-cagrilari-ve-rehberler/"
UA_CODE = re.compile(r"^(KA\d{3}(?:-[A-Z]{3})?|ESC\d{2}(?:-[A-Z0-9]+)?)$")


def src_ua(known: set) -> list[dict]:
    """Ulusal Ajans'ın yıllık tablosu: program kodu, proje türü, son başvuru tarihleri (AB portalında yoktur)."""
    h = http(UA_CALLS, accept="text/html").decode("utf-8", "ignore")
    h = re.sub(r"<(script|style)[^>]*>.*?</\1>", " ", h, flags=re.S | re.I)
    t = html.unescape(re.sub(r"<[^>]+>", "\n", re.sub(r"</t[dh]>", " | ", h)))
    toks = [x.strip() for x in re.split(r"\||\n", t) if x.strip()]
    ym = re.search(r"(20\d\d)\s+YILI\s+ERASMUS", t)
    year = ym.group(1) if ym else str(TODAY.year + 1)
    out = []
    i = 0
    while i < len(toks):
        code = toks[i]
        if not UA_CODE.match(code):
            i += 1
            continue
        title, dates = "", []
        j = i + 1
        while j < len(toks) and j < i + 6 and not UA_CODE.match(toks[j]):
            if DATE_RE.search(toks[j]):
                dates += [parse_date(m) for m in DATE_RE.finditer(toks[j])]
                j += 1
                break
            title = (title + " " + toks[j]).strip() if not title or len(title) < 200 else title
            j += 1
        i = j
        dates = sorted(d for d in dates if d)
        up = [d for d in dates if d >= TODAY_S]
        if not up or not title:
            continue
        title = re.sub(r"\(.*?\)", "", title).strip()
        if re.match(r"KA(130|131|171)", code):   # yalnızca yükseköğretim kurumlarının hareketlilik / akreditasyonu
            continue
        partner = re.match(r"KA2(10|20)|KA15[2-5]|ESC(30|31|51)", code)
        later = [d for d in up[1:]]
        text = (f"Erasmus+ / Avrupa Dayanışma ülke merkezli çağrı {code}: {title}. Son başvuru tarihi: {fmt_tr(up[0])}. "
                + (f"Sonraki tur: {', '.join(fmt_tr(d) for d in later)}. " if later else "")
                + "Başvurular Türkiye Ulusal Ajansı'na yapılır; başvuru sahibi koşullarını program rehberinden kontrol edin.")
        fit = ("evet", "Ülke merkezli Erasmus+ / Avrupa Dayanışma projesi: belediyeler başvuru sahibi ya da ortak olabilir") if partner \
            else ("kontrol", "Akreditasyon / hareketlilik faaliyeti; kurumunuzun kapsamını program rehberinden kontrol edin")
        out.append({"key": f"ua:{code}-{year}", "org": "Türkiye Ulusal Ajansı", "prog": "UA",
                    "title": f"{code} · {title} ({year} çağrısı)", "url": UA_CALLS, "date": TODAY_S, "text": text,
                    "official": UA_CALLS, "lang": "tr", "fit": fit, "soft": not partner})
    return out


def fmt_tr(d: str) -> str:
    y, m, dd = d.split("-")
    names = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"]
    return f"{int(dd)} {names[int(m) - 1]} {y}"


# ---------------------------------------------------------------- Ortaklaşa (İKSV: kültür, belediye + STK ortaklığı)
ORTAK = "https://ortaklasa.iksv.org"


def src_ortaklasa(known: set) -> list[dict]:
    out = []
    home = http(ORTAK + "/en/", accept="text/html").decode("utf-8", "ignore")
    pages = [a for a, _ in page_links(home, r"/en/(eu-turkiye-cultural-partnership-call|sub-grant-programme-20(2[7-9]|[3-9]\d)|[a-z-]*call-for-proposals[a-z-]*)/?$")]
    pages += [ORTAK + "/en/eu-turkiye-cultural-partnership-call/", ORTAK + "/en/sub-grant-programme-2026/"]
    for a in dict.fromkeys(urllib.parse.urljoin(ORTAK, x) for x in pages):
        try:
            ph = http(a, accept="text/html").decode("utf-8", "ignore")
        except Exception:  # noqa: BLE001
            continue
        t = html_text(ph)
        tt = re.search(r"<title>(.*?)</title>", ph, re.S)
        title = html.unescape(tt.group(1)).split("|")[0].strip() if tt else a
        m = re.search(r"Submission deadline:?\s*(\d{1,2}\s+[A-Za-z]+\s+\d{4})", t)
        if not m:
            continue
        dm = DATE_RE.search(m.group(1))
        d = parse_date(dm) if dm else None
        if not d or d < TODAY_S:
            continue
        money = re.search(r"(?:total of )?EUR\s*([\d,\.]+)", t)
        text = (f"Ortaklaşa (İKSV, AB desteğiyle) hibe çağrısı: {title}. Son başvuru tarihi: {fmt_tr(d)}. "
                + (f"Toplam bütçe {money.group(1)} avro. " if money else "")
                + "Kültür-sanat alanında çalışan bir STK ile bir Türkiye belediyesinin birlikte başvurduğu ortaklık çağrısı.")
        out.append({"key": "ortaklasa:" + re.sub(r"[^a-z0-9]+", "-", a.lower().rstrip("/").split("/")[-1]),
                    "org": "Ortaklaşa (İKSV)", "prog": "ORTAKLASA", "title": "Ortaklaşa · " + title, "url": a, "date": TODAY_S,
                    "text": text, "official": a, "lang": "tr",
                    "fit": ("ortak", "Başvuruda Türkiye'den bir belediyenin katılımı şart; İBB katılımcı belediye olabilir"), "soft": False})
    return out


# ---------------------------------------------------------------- ALDA (aylık seçilmiş uluslararası çağrı listesi)
ALDA_API = "https://www.alda-europe.eu/wp-json/wp/v2/call?per_page=40&_fields=date,link,title,content"
ALDA_LOC_OK = re.compile(r"t[üu]rk|turkey|europe|\bEU\b|european union|worldwide|all countries|global(?! gateway)|international", re.I)


def src_alda(known: set) -> list[dict]:
    """ALDA'nın 'Calls for proposals' listesi: yalnızca konumu Türkiye'yi / Avrupa'yı / dünyayı kapsayanlar alınır."""
    rows = json.loads(http(ALDA_API, accept="application/json").decode("utf-8", "ignore"))
    out = []
    for r in rows:
        title = html.unescape(re.sub(r"<[^>]+>", "", r["title"]["rendered"])).strip()
        text = html_text(r["content"]["rendered"])
        lm = re.search(r"Location:\s*(.*?)\s*(?:Objective:|$)", text)
        loc = lm.group(1) if lm else ""
        if not ALDA_LOC_OK.search(loc):
            continue
        out.append({"key": "alda:" + re.sub(r"[^a-z0-9]+", "-", r["link"].lower().rstrip("/").split("/")[-1])[:80],
                    "org": "ALDA", "prog": "ALDA", "title": title, "url": r["link"], "date": r["date"][:10],
                    "text": f"{title}. {text}", "official": r["link"], "lang": "en"})
    return out


OFFICIAL_SOURCES = (("izka", src_izka), ("abgov", src_abgov), ("cfcu", src_cfcu), ("nextmed", src_nextmed),
                    ("ua", src_ua), ("ortaklasa", src_ortaklasa), ("alda", src_alda))


def collect_official(store: dict, stats: dict, errors: dict) -> None:
    off = store.setdefault("resmi", {})
    seen = store.setdefault("seen", {})
    for name, fn in OFFICIAL_SOURCES:
        known = {k for k in seen if k.startswith(name + ":")}
        try:
            t = time.time()
            got = fn(known)
            new = 0
            for e in got:
                if e["key"] in known and e["key"] not in off and name != "izka":
                    continue
                it = official_item(e, seen)
                seen.setdefault(e["key"], TODAY_S)
                if it:
                    if e["key"] not in off:
                        new += 1
                    off[e["key"]] = it
            stats[f"{name}_new"] = new
            say(f"{name}: tamam ({time.time() - t:.0f} sn, {len(got)} çağrı duyurusu, {new} yeni)")
        except Exception as e:  # noqa: BLE001
            errors[name] = f"{type(e).__name__}: {e}"[:300]
            say(f"{name}: HATA {errors[name]}")
    for key, it in list(off.items()):
        if it["deadline"] and it["deadline"] < TODAY_S:
            del off[key]
        elif not it["deadline"] and (it.get("start") or TODAY_S) < (TODAY - dt.timedelta(days=60)).isoformat():
            del off[key]
    stats["resmi_open"] = len(off)


# ---------------------------------------------------------------- İBB uygunluğu
# 26 kalkınma ajansı: (eşleşme deseni, ad, bölge). Sadece İZKA İzmir'i kapsar.
AGENCIES = [
    (r"izmir kalkınma ajans|\bİZKA\b", "İzmir KA (İZKA)", "İzmir"),
    (r"ahiler kalkınma|\bAHİKA\b", "Ahiler KA", "Aksaray, Kırıkkale, Kırşehir, Nevşehir, Niğde"),
    (r"ankara kalkınma ajans", "Ankara KA", "Ankara"),
    (r"batı akdeniz kalkınma|\bBAKA\b", "Batı Akdeniz KA", "Antalya, Isparta, Burdur"),
    (r"batı karadeniz kalkınma|\bBAKKA\b", "Batı Karadeniz KA", "Zonguldak, Karabük, Bartın"),
    (r"bursa eskişehir bilecik|\bBEBKA\b", "BEBKA", "Bursa, Eskişehir, Bilecik"),
    (r"çukurova kalkınma|\bÇKA\b", "Çukurova KA", "Adana, Mersin"),
    (r"dicle kalkınma|\bDİKA\b", "Dicle KA", "Mardin, Batman, Şırnak, Siirt"),
    (r"doğu akdeniz kalkınma|\bDOĞAKA\b", "Doğu Akdeniz KA", "Hatay, Kahramanmaraş, Osmaniye"),
    (r"doğu anadolu kalkınma|\bDAKA\b", "Doğu Anadolu KA", "Van, Muş, Bitlis, Hakkari"),
    (r"doğu karadeniz kalkınma|\bDOKA\b", "Doğu Karadeniz KA", "Trabzon, Ordu, Giresun, Rize, Artvin, Gümüşhane"),
    (r"fırat kalkınma|\bFKA\b", "Fırat KA", "Malatya, Elazığ, Bingöl, Tunceli"),
    (r"güney ege kalkınma|\bGEKA\b", "Güney Ege KA", "Aydın, Denizli, Muğla"),
    (r"güney marmara kalkınma|\bGMKA\b", "Güney Marmara KA", "Balıkesir, Çanakkale"),
    (r"ipekyolu kalkınma|\bİKA\b", "İpekyolu KA", "Gaziantep, Adıyaman, Kilis"),
    (r"istanbul kalkınma ajans|\bİSTKA\b", "İstanbul KA", "İstanbul"),
    (r"karacadağ kalkınma|\bKKA\b", "Karacadağ KA", "Şanlıurfa, Diyarbakır"),
    (r"kuzey anadolu kalkınma|\bKUZKA\b", "Kuzey Anadolu KA", "Kastamonu, Çankırı, Sinop"),
    (r"kuzeydoğu anadolu kalkınma|\bKUDAKA\b", "Kuzeydoğu Anadolu KA", "Erzurum, Erzincan, Bayburt"),
    (r"marmara kalkınma|\bMARKA\b", "Marmara KA", "Kocaeli, Sakarya, Düzce, Bolu, Yalova"),
    (r"mevlana kalkınma|\bMEVKA\b", "Mevlana KA", "Konya, Karaman"),
    (r"orta anadolu kalkınma|\bORAN\b", "Orta Anadolu KA", "Kayseri, Sivas, Yozgat"),
    (r"orta karadeniz kalkınma|\bOKA\b", "Orta Karadeniz KA", "Samsun, Tokat, Çorum, Amasya"),
    (r"serhat kalkınma|\bSERKA\b", "Serhat KA", "Kars, Ağrı, Iğdır, Ardahan"),
    (r"trakya kalkınma|\bTRAKYAKA\b", "Trakya KA", "Tekirdağ, Edirne, Kırklareli"),
    (r"zafer kalkınma|\bZEKA\b", "Zafer KA", "Kütahya, Afyonkarahisar, Manisa, Uşak"),
]
PROVINCES = ("Adana Adıyaman Afyonkarahisar Ağrı Aksaray Amasya Ankara Antalya Ardahan Artvin Aydın Balıkesir Bartın "
             "Batman Bayburt Bilecik Bingöl Bitlis Bolu Burdur Bursa Çanakkale Çankırı Çorum Denizli Diyarbakır Düzce "
             "Edirne Elazığ Erzincan Erzurum Eskişehir Gaziantep Giresun Gümüşhane Hakkari Hatay Iğdır Isparta İstanbul "
             "Kahramanmaraş Karabük Karaman Kars Kastamonu Kayseri Kilis Kırıkkale Kırklareli Kırşehir Kocaeli Konya "
             "Kütahya Malatya Manisa Mardin Mersin Muğla Muş Nevşehir Niğde Ordu Osmaniye Rize Sakarya Samsun Şanlıurfa "
             "Siirt Sinop Sivas Şırnak Tekirdağ Tokat Trabzon Tunceli Uşak Van Yalova Yozgat Zonguldak").split()
PROV_RE = re.compile(r"(?<![\wçğıöşüÇĞİÖŞÜ])(" + "|".join(PROVINCES) + r")(?![a-zçğıöşü])")
APPLICANT_SECTION = re.compile(r"kimler başvurabilir|uygun başvuru sahipleri|başvuru sahipleri|kimler yararlanabilir|"
                               r"başvuru yapabilecek|yararlanıcılar|hedef kitle", re.I)
# Kişi adına (proje yürütücüsü / araştırmacı) başvurulan TÜBİTAK programları
TUBITAK_INDIV = re.compile(r"\b(400[4-8]|22\d\d|1001|1002|1003|1005|3001|3005|3501|25\d\d)\b")
INDIV_TEXT = re.compile(r"proje yürütücüsü", re.I)
INDIV_TEXT2 = re.compile(r"T\.?\s?C\.? vatandaşı|ikamet eden|araştırmacılar?\b", re.I)
# Başvuru cümlesinde yalnızca okul / üniversite / öğrenci / araştırmacı sayılıyorsa
ELIG_SENT = re.compile(r"başvur\w*\s+(açık|açıktır|yapabil\w*|uygun\w*)|başvurabil\w*|başvuru yapabil\w*|"
                       r"yararlanabil\w*|başvuru sahib\w*|hedef kitle\w*|destek verilecek kurum\w*", re.I)
EDU_ACTOR = re.compile(r"üniversite|lise|okul|öğrenci|öğretmen|akademisyen|araştırmacı|yükseköğretim|"
                       r"meslek yüksekokul|eğitim kurum|fakülte|enstitü", re.I)
INST_ACTOR = re.compile(r"belediye|yerel yönetim|yerel idare|mahalli idare|kamu kurum|kamu kuruluş|kamu idare|"
                        r"tüzel kişi|kâr amacı|kar amacı|sivil toplum|\bSTK|dernek|kooperatif|birlik|kalkınma ajans|"
                        r"il özel idare|kuruluşlar", re.I)

def edu_only(text: str) -> bool:
    sents = [x for x in re.split(r"(?<=[.!?])\s+|\n+", text) if ELIG_SENT.search(x)]
    return bool(sents) and any(EDU_ACTOR.search(x) for x in sents) and not any(INST_ACTOR.search(x) for x in sents)

PARTNER_RE = re.compile(r"\bortak(lar|lık|ları)?\b|iştirakçi|konsorsiyum", re.I)
PUBLIC_TAGS = {"Belediye", "Kamu kurumu", "Kamu / yerel yönetim"}
PROF_VER = 14  # kurallar değişince artırılır; ab-ilan kayıtları bir kez yeniden işlenir


def applicant_tags(text: str) -> tuple[list[str], bool, str]:
    m = APPLICANT_SECTION.search(text)
    part = text[m.start(): m.start() + 700] if m else text
    return [name for name, rx in APPLICANT_TAGS if re.search(rx, part, re.I)], bool(m), part


def abilan_profile(title: str, text: str, cats: set) -> dict:
    """Bölge ve İBB uygunluğu (ab-ilan ilanları için)."""
    head = title + " " + text[:600]
    region, region_ok, org = "", True, ""
    for rx, name, reg in AGENCIES:
        nm, _, abbr = rx.partition("|")
        if re.search(nm, head, re.I) or (abbr and re.search(abbr, head)):
            org, region = name, reg
            region_ok = reg == "İzmir"
            break
    if not org and 35 in cats:
        region, region_ok = "Kalkınma ajansı (bölge belirlenemedi)", True
    if not org:
        provs = [p for p in PROV_RE.findall(title) if p != "İzmir"]
        if provs and "İzmir" not in title:
            region, region_ok = ", ".join(dict.fromkeys(provs)), False
        elif re.search(r"türkiye genel|81 il|tüm iller|ülke genel", text, re.I):
            region = "Türkiye geneli"
    tags, has_section, part = applicant_tags(text)
    if edu_only(text):
        return {"tags": tags, "region": region, "regionOk": region_ok, "org": org, "fit": "hayir",
                "fitWhy": "Başvuru yalnızca okul / üniversite / öğrenci / araştırmacılara açık; belediye başvuramıyor"}
    if INDIVIDUAL_TITLE.search(title):
        return {"tags": tags, "region": region, "regionOk": region_ok, "org": org, "fit": "hayir",
                "fitWhy": "Bireysel katılım / burs / seyahat desteği; kurum başvurusu değil"}
    if re.search(r"TÜBİTAK", title + " " + text[:400]) and TUBITAK_INDIV.search(title):
        return {"tags": tags, "region": region, "regionOk": region_ok, "org": org, "fit": "hayir",
                "fitWhy": "Kişi adına başvurulan TÜBİTAK programı (proje yürütücüsü / araştırmacı / bursiyer); kurum başvuru sahibi olamaz"}
    if INDIV_TEXT.search(text) and INDIV_TEXT2.search(text) and not (PUBLIC_TAGS & set(tags)) \
            and not re.search(r"kurum(lar)?(ın)? (adına )?başvur|tüzel kişi", text, re.I):
        return {"tags": tags, "region": region, "regionOk": region_ok, "org": org, "fit": "hayir",
                "fitWhy": "Başvuru kişi adına (proje yürütücüsü) yapılıyor; belediye başvuru sahibi olamaz"}
    if tags and PUBLIC_TAGS & set(tags):
        fit, why = "evet", "Başvuru sahipleri arasında belediye veya kamu kurumu var"
    elif PARTNER_RE.search(text) and re.search(r"belediye|kamu kurum|yerel yönetim", text, re.I):
        fit, why = "ortak", "Kamu kurumları ortak olarak yer alabiliyor"
    elif re.search(r"tüzel kişi", part, re.I):
        fit, why = "kontrol", "Tüzel kişilere açık; kamu kurumlarının uygunluğunu rehberden kontrol edin"
    elif tags and has_section:
        fit, why = "hayir", "Yalnızca " + ", ".join(tags) + " başvurabiliyor"
    else:
        fit, why = "kontrol", "İlanda başvuru sahipleri belirtilmemiş; resmi rehberi kontrol edin"
    if fit == "kontrol" and re.search(r"KOBİ|KOSGEB|girişimci|girişimlere|işletmelere|startup", title, re.I) \
            and not re.search(r"belediye|kamu kurum|yerel yönetim|tüzel kişi", text, re.I):
        fit, why = "hayir", "Başlığa göre işletmelere / girişimlere yönelik"
    if editor.EXPLICIT_EXCL.search(text):
        fit, why = "hayir", "İlan, belediye / kamu kurumlarının başvuramayacağını açıkça belirtiyor"
    # Belediye adı geçmiyorsa karar konuya, ölçeğe ve paraya göre verilir (yorum katmadan)
    soft = False
    if fit == "kontrol" and not re.search(r"Erasmus\+|Avrupa Dayanışma", title):
        ok, sw = editor.scale(title, text, "tr")
        amts = editor.foreign_amounts(text)
        if not ok:
            fit, why = "hayir", "Belediye anılmıyor ve konu kent ölçeğinde görünmüyor"
        elif amts and max(amts) < 10000:
            fit, why = "hayir", f"Küçük tutarlı çağrı (en çok {max(amts):,.0f}); kişisel / bireysel destek olasılığı yüksek".replace(",", ".")
        else:
            fit, why, soft = "kontrol", f"Belediye adı geçmiyor ama {sw}; başvuru sahibi koşulunu ilandan kontrol edin", True
    if org.startswith("İzmir KA") and fit == "hayir":
        fit, why = "kontrol", "İZKA çağrısı: " + why.lower() + " — rehberden kontrol edin"
    return {"tags": tags, "region": region, "regionOk": region_ok, "org": org, "fit": fit, "fitWhy": why, "soft": soft and not org}


def eu_fit(it: dict) -> tuple[str, str]:
    it.pop("soft", None)
    code = (it.get("code") or "").upper()
    tags = set(it.get("tags") or [])
    if "CANCELLED" in code or "CANCELED" in code:
        return "hayir", "Bu konu Komisyon tarafından iptal edildi"
    if it.get("explicitExcl"):
        return "hayir", "Çağrı metni kamu kurumlarının / belediyelerin başvuramayacağını açıkça belirtiyor"
    if it.get("kind") == "cascade":
        return "kontrol", "Kademeli fon: çoğunlukla KOBİ ve girişimlere yönelik, koşulları kontrol edin"
    if it.get("kind") == "external":
        if re.search(r"twinning", it.get("title", "") + " " + (it.get("action") or ""), re.I):
            return "hayir", "Eşleştirme (Twinning): AB üye devletlerinin kamu idareleri başvurur"
        return "kontrol", "AB'nin Türkiye'ye özel teklif çağrısı; uygun başvuru sahiplerini rehberden kontrol edin"
    if "EIC" in code and "ACCELERATOR" in code:
        return "hayir", "Tek bir KOBİ'nin başvurduğu destek"
    if code.startswith("ERASMUS-JMO"):
        return "hayir", "Jean Monnet: yükseköğretim ve AB çalışmaları kurumlarına yönelik"
    if "EMJM" in code or "CBHE" in code or "TEACH-ACA" in code:
        if PUBLIC_TAGS & tags:
            return "ortak", "Yükseköğretim konsorsiyumu; metin kamu kurumlarını ortak olarak anıyor"
        return "hayir", "Yükseköğretim konsorsiyumu; belediye / kamu kurumu anılmıyor"
    if re.search(r"-KA1\d\d|-KA2\d\d", code) or it.get("prog") == "ESC":
        return "evet", "Kamu kurumları ve belediyeler doğrudan başvurabiliyor"
    if PUBLIC_TAGS & tags:
        return "evet", "Çağrı metni kamu kurumlarını / yerel yönetimleri açıkça hedefliyor"
    if it.get("detailError") or not it.get("summary"):
        return "kontrol", "Çağrı ayrıntısı okunamadı; uygunluk koşullarını çağrı belgesinden kontrol edin"
    if it.get("scaleOk"):
        it["soft"] = True
        return "kontrol", ("Belediye adı geçmiyor ama " + (it.get("scaleWhy") or "konu kent ölçeğinde")
                           + "; başvuru sahibi koşulunu çağrı belgesinden kontrol edin")
    return "hayir", "Çağrı metninde belediye, yerel yönetim ya da kamu kurumu geçmiyor; konu da kent ölçeğinde görünmüyor"


def refresh_abilan_profiles(ab: dict) -> int:
    """Uygunluk alanı olmayan eski ab-ilan kayıtlarını bir kez yeniden işler."""
    todo = [k.split(":")[1] for k, v in ab.items() if v.get("profVer") != PROF_VER]
    done = 0
    for i in range(0, len(todo), 50):
        chunk = todo[i:i + 50]
        qs = urllib.parse.urlencode({"include": ",".join(chunk), "per_page": 50, "_fields": "id,title,categories,content"})
        for p in json.loads(http(f"{ABILAN_API}?{qs}")):
            it = ab.get(f"ab:{p['id']}")
            if not it:
                continue
            title = plain(p["title"]["rendered"])
            prof = abilan_profile(title, plain(p["content"]["rendered"]), set(p.get("categories") or []))
            prof.pop("tags_section", None)
            text = plain(p["content"]["rendered"])
            if not it.get("deadline"):
                dl = find_deadline(text)
                if dl and dl >= TODAY_S:
                    it["deadline"], it["deadlines"] = dl, [dl]
            it.pop("soft", None)
            it.update(prof)
            it["tags"] = prof["tags"] + ([] if it.get("deadline") else ["Tarih belirsiz"])
            it["profVer"] = PROF_VER
            it["tr"] = "kontrol" if it.get("programme") == "AB (ab-ilan)" else "evet"
            it["source"] = editor.source_name(it)
            it["brief"], it["verdict"] = editor.ab(it, text)
            done += 1
    return done


# ---------------------------------------------------------------- ana akış

def main() -> int:
    os.makedirs(os.path.dirname(STORE), exist_ok=True)
    os.makedirs(os.path.dirname(OUT_CALLS), exist_ok=True)
    if SB_ON:   # önceki durumu veritabanından al (yoksa depodaki eski dosyalarla başla)
        for key, path in (("store", STORE), ("meta", OUT_META), ("partners", OUT_PARTNERS)):
            d = sb_get(key)
            if d is not None:
                json.dump(d, open(path, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
                say(f"supabase: {key} alındı")
    store = json.load(open(STORE, encoding="utf-8")) if os.path.exists(STORE) else {}
    stats: dict = {}
    errors: dict = {}
    for name, fn in (("eu", collect_eu), ("abilan", collect_abilan)):
        try:
            t = time.time()
            fn(store, stats)
            say(f"{name}: tamam ({time.time() - t:.0f} sn)")
        except Exception as e:  # noqa: BLE001
            errors[name] = f"{type(e).__name__}: {e}"[:300]
            say(f"{name}: HATA {errors[name]}")

    collect_official(store, stats, errors)
    for it in store.get("eu", {}).values():
        it["fit"], it["fitWhy"] = eu_fit(it)
        it.setdefault("region", "")
        it.setdefault("regionOk", True)
    try:
        n = refresh_abilan_profiles(store.get("abilan", {}))
        if n:
            say(f"abilan: {n} eski kayıt yeniden etiketlendi")
    except Exception as e:  # noqa: BLE001
        errors["abilan_profile"] = str(e)[:200]
    # ab-ilan: aynı resmi bağlantıyı paylaşan ilanlardan yalnızca en yenisi
    seen_off: dict[str, dict] = {}
    for it in sorted(store.get("abilan", {}).values(), key=lambda x: x.get("start") or "", reverse=True):
        off = (it.get("official") or "").rstrip("/")
        if off and off in seen_off:
            it["dupOf"] = seen_off[off]["id"]
        else:
            it.pop("dupOf", None)
            if off:
                seen_off[off] = it
    abil = [it for it in store.get("abilan", {}).values() if not it.get("dupOf")]
    for it in abil:   # haber kalıbını başlıktan at ("… Başvuruları Başladı!")
        it.setdefault("rawTitle", it["title"])
        it["title"] = clean_title(it["rawTitle"])
    resmi = list(store.get("resmi", {}).values())
    tracked: set = set()
    followed: set = set()
    if SB_ON:   # kullanıcıların takip ettiği / not aldığı kayıtlar tekrar ayıklamasında asla gizlenmez
        try:
            _, b = sb_req("GET", "tracks?select=call_id,decision,stage")
            trows = json.loads(b or b"[]")
            tracked = {r["call_id"] for r in trows}
            followed = {r["call_id"] for r in trows if r.get("stage") or r.get("decision") not in (None, "", "gec")}
        except Exception as e:  # noqa: BLE001
            say(f"tekrar: takip listesi okunamadı ({e})")
    posts = dedupe_posts(list(store.get("eu", {}).values()), resmi + abil, tracked)
    stats["tekrar_ayiklanan"] = len(resmi) + len(abil) - len(posts)
    items = list(store.get("eu", {}).values()) + posts
    wrong = [it for it in items if it["id"] in followed and (it.get("fit") == "hayir" or (it.get("verdict") or {}).get("v") == "hayir")]
    stats["takipte_ama_gizli"] = len(wrong)
    for it in wrong:
        say(f"  TAKİPTE AMA GİZLİ: {it['title'][:80]} | {it.get('fitWhy', '')[:90]}")
    stats["konu_temelli_kontrol"] = sum(1 for it in items if it.get("soft") and (it.get("deadline") or "9999") >= TODAY_S)
    for it in items:
        if it.get("soft") and (it.get("deadline") or "9999") >= TODAY_S and it.get("regionOk") is not False:
            say(f"  konu temelli: {it['title'][:90]} | {it.get('fitWhy', '')[:110]}")
    try:
        t = time.time()
        ps = partners.update(store, items, OUT_PARTNERS, lambda u: http(u, tries=2), say, TODAY_S)
        stats.update({"partners_" + k: v for k, v in ps.items()})
        say(f"partners: tamam ({time.time() - t:.0f} sn) {ps}")
    except Exception as e:  # noqa: BLE001
        errors["partners"] = f"{type(e).__name__}: {e}"[:300]
        say(f"partners: HATA {errors['partners']}")
    items.sort(key=lambda x: (x.get("deadline") or "9999", x["title"]))
    json.dump(store, open(STORE, "w", encoding="utf-8"), ensure_ascii=False, indent=0, sort_keys=True)
    json.dump({"generated": NOW_S, "items": items}, open(OUT_CALLS, "w", encoding="utf-8"),
              ensure_ascii=False, separators=(",", ":"))

    meta = json.load(open(OUT_META, encoding="utf-8")) if os.path.exists(OUT_META) else {}
    runs = meta.get("runs", [])
    runs.append({"at": NOW_S, "stats": stats, "errors": errors})
    meta = {"lastRun": NOW_S, "stats": stats, "errors": errors, "runs": runs[-30:]}
    if SB_ON:
        try:   # tarayıcının bildirim aboneliği için açık anahtar (gizli değil)
            import webpush
            meta["vapidPublic"] = webpush.vapid_public(SB_KEY)
        except Exception as e:  # noqa: BLE001
            say(f"bildirim: anahtar üretilemedi ({type(e).__name__}: {e})")
    json.dump(meta, open(OUT_META, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    say(json.dumps(stats, ensure_ascii=False))
    if SB_ON:
        sb_put("store", store)
        sb_put("calls", {"generated": NOW_S, "items": items})
        sb_put("meta", meta)
        if os.path.exists(OUT_PARTNERS):
            sb_put("partners", json.load(open(OUT_PARTNERS, encoding="utf-8")))
        say("supabase: veriler yazıldı")
        # haber verilmiş çağrılar: elle yapılan taramalarda bulunanlar ertesi sabah özetinde yine yer alır
        notified = None
        try:
            nd = sb_get("bildirilen")
            if nd and nd.get("ids") is not None:
                notified = set(nd["ids"])
        except Exception as e:  # noqa: BLE001
            say(f"bildirilen okunamadı: {e}")
        sent = False
        if os.environ.get("SEND_DIGEST") == "true":
            try:
                digest.send(items, sb_req, TODAY, say, notified)
                sent = True
            except Exception as e:  # noqa: BLE001
                say(f"e-posta: HATA {type(e).__name__}: {str(e)[:200]}")
        push_test = os.environ.get("PUSH_TEST") == "true"
        if os.environ.get("SEND_DIGEST") == "true" or push_test:
            try:
                digest.push(items, sb_req, TODAY, say, test=push_test, notified=notified)
            except Exception as e:  # noqa: BLE001
                say(f"bildirim: HATA {type(e).__name__}: {str(e)[:200]}")
        if sent:   # artık hepsine haber verildi; sonraki özet yalnızca bundan sonrakileri içerir
            sb_put("bildirilen", {"at": NOW_S, "ids": sorted(it["id"] for it in items)})
    return 1 if "eu" in errors and "abilan" in errors else 0


if __name__ == "__main__":
    sys.exit(main())
