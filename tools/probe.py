import json, re, ssl, subprocess, urllib.request, urllib.parse, html, socket
UA = {"User-Agent": "Mozilla/5.0 (compatible; HibeRadari/1.0; +https://github.com/leviathanmind88/hibe-radari)", "Accept": "text/html,*/*;q=0.8"}
_ctx = {}
def ctx_for(host):
    """Sunucu ara sertifikayı göndermiyorsa (eksik zincir) sertifikadaki AIA adresinden ara sertifikayı alır.
    Doğrulama kapanmaz: ara sertifika sistem köküne zincirlenmek zorunda (kısmi zincir kapalı)."""
    if host in _ctx: return _ctx[host]
    pem = ssl.get_server_certificate((host, 443), timeout=30)
    out = subprocess.run(["openssl", "x509", "-noout", "-ext", "authorityInfoAccess"], input=pem.encode(), capture_output=True).stdout.decode()
    m = re.search(r"CA Issuers - URI:(\S+)", out)
    print("   AIA:", m and m.group(1))
    raw = urllib.request.urlopen(urllib.request.Request(m.group(1), headers=UA), timeout=30).read()
    inter = raw.decode() if b"-----BEGIN" in raw else ssl.DER_cert_to_PEM_cert(raw)
    c = ssl.create_default_context()
    c.verify_flags &= ~getattr(ssl, "VERIFY_X509_PARTIAL_CHAIN", 0)
    c.load_verify_locations(cadata=inter)
    _ctx[host] = c
    return c
def get(u):
    host = urllib.parse.urlparse(u).hostname
    for attempt in range(2):
        try:
            c = _ctx.get(host)
            with urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=40, context=c) as r:
                return r.status, r.read().decode("utf-8", "ignore")
        except urllib.error.URLError as e:
            if attempt == 0 and isinstance(getattr(e, "reason", None), ssl.SSLCertVerificationError):
                try: ctx_for(host); continue
                except Exception as e2: return 0, "AIA fail " + repr(e2)[:200]
            return getattr(e, "code", 0), repr(e)[:300]
        except Exception as e:
            return 0, repr(e)[:300]
def text(h):
    h = re.sub(r"<(script|style)[^>]*>.*?</\1>", " ", h, flags=re.S | re.I)
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", h))).strip()
def links(h, pat):
    out = []
    for a, t in re.findall(r'<a[^>]+href="([^"]+)"[^>]*>(.*?)</a>', h, re.S):
        t = text(t)
        if re.search(pat, (a + " " + t).lower()): out.append((a[:150], t[:120]))
    return list(dict.fromkeys(out))
print("##### CFCU")
s, h = get("https://www.cfcu.gov.tr/")
print(s, len(h))
for l in links(h, r"call|çağrı|ilan|hibe|grant|announce|duyuru")[:40]: print("   ", l)
for u in ["https://www.cfcu.gov.tr/calls-for-proposals", "https://www.cfcu.gov.tr/Grant_Schemes", "https://www.cfcu.gov.tr/tenders"]:
    s, h = get(u); print("\n##", u, s, len(h))
    for l in links(h, r"call|grant|scheme|deadline|tender")[:30]: print("   ", l)
print("\n##### ab.gov.tr makale")
s, h = get("https://www.ab.gov.tr/turkiyede-sivil-toplumun-sosyal-girisimcilik-yoluyla-desteklenmesi-projesi-hibe-teklif-cagrilari-yayimlandi_54262.html")
print(s, len(h))
i = h.find("SOSYAL G"); print("CLASSES near title:", re.findall(r'<(div|section|article)[^>]+(class|id)="([^"]+)"', h[max(0, i-3000):i])[-8:])
t = text(h); j = t.find("SOSYAL G"); print("TEXT:", t[j:j+2200])
print("\n##### IKI")
for u in ["https://www.international-climate-initiative.com/en/find-funding/small-grants/small-grants-2026/",
          "https://www.international-climate-initiative.com/en/find-funding/medium-grants/medium-grants-2026/"]:
    s, h = get(u); t = text(h)
    print("##", u, s, "Türkiye/Turkey:", bool(re.search(r"T[üu]rk(iye|ey)", t)))
    for m in re.finditer(r"deadline|eligible countr|municipal|local (government|authorit)", t, re.I):
        print("    …", t[max(0, m.start()-150): m.start()+250])
        break
    k = t.find("eligible countr"); print("   ELIG:", t[k:k+600] if k >= 0 else "-")
print("\n##### NEXT MED")
s, h = get("https://www.interregnextmed.eu/apply-for-funding/third-call-for-proposals/")
t = text(h); print(s, len(t))
for m in list(re.finditer(r"deadline|closed|open", t, re.I))[:5]: print("   …", t[max(0, m.start()-120): m.start()+200])
s, h = get("https://www.interregnextmed.eu/")
print("menu apply links:", links(h, r"apply-for-funding")[:20])
