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

print("##### CFCU announcements")
for u in ["https://www.cfcu.gov.tr/announcements", "https://www.cfcu.gov.tr/announcements?page=1", "https://www.cfcu.gov.tr/grant-page"]:
    s_, h = get(u); print("\n##", u, s_, len(h))
    for l in links(h, r"announcement/|grant|call|scheme|proposal|hibe|çağrı")[:45]: print("   ", l)
s_, h = get("https://www.cfcu.gov.tr/announcements")
ids = sorted({int(x) for x in re.findall(r"/announcement/(\d+)", h)})
print("ids", ids[:5], ids[-5:])
# ilk "call" geçen duyurunun yapısı
for a, t in links(h, r"call for proposal|grant|hibe|teklif"):
    s_, hh = get("https://www.cfcu.gov.tr" + a if a.startswith("/") else a)
    j = hh.find(t[:30]) if t else -1
    print("\n## ARTICLE", a, t, s_)
    print("   classes:", re.findall(r'class="([^"]*(?:field|body|content|date|node)[^"]*)"', hh)[:25])
    tt = text(hh); k = tt.rfind(t[:25]) if t else 0
    print("   TEXT:", tt[k:k+1500])
    break
print("\n##### ab.gov.tr makale yapısı")
s_, h = get("https://www.ab.gov.tr/turkiyede-sivil-toplumun-sosyal-girisimcilik-yoluyla-desteklenmesi-projesi-hibe-teklif-cagrilari-yayimlandi_54262.html")
pos = [m.start() for m in re.finditer("SOSYAL G", h)]
print("positions", pos)
k = pos[-1] if pos else 0
print(h[k-1500:k+2500])
