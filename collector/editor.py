"""Editörün yorumu ve Türkçe kısa bilgi — yapay zekâ kullanmadan, anahtar kelime ve kurallarla.

Bakış açısı: İzmir Büyükşehir Belediyesi (büyükşehir belediyesi, kamu tüzel kişisi, kâr amacı gütmez).

Karar üç değerden biri:
  aday  -> Başvuru sahibi (koordinatör) olmayı hedefleyin      [CANDIDATUS ESSE DEBET]
  ortak -> Ortak olarak girin (önerilen rolle)                  [SOCIUS ESSE DEBET]
  hayir -> Başvurmayın                                           [NON APPLICARE DEBET]

Puanlama: belediyenin lider olabileceğini gösteren işaretler artı, araştırma/sanayi ağırlığı ve
belediyeyle ilgisiz teknik alanlar eksi puan. Her puanın gerekçesi Türkçe olarak saklanır.
"""
from __future__ import annotations

import re

ED_VER = 4

# ---------------------------------------------------------------- tema sözlükleri
# (İngilizce desen, Türkçe desen, Türkçe etiket, belediye görev alanı mı)
THEMES = [
    (r"climate[- ](neutral|change|adaptation|resilien|mitigation|action)|carbon[- ]neutral|net[- ]zero|decarboni[sz]",
     r"iklim|karbon|emisyon azalt|sıfır emisyon", "iklim değişikliği ve uyum", True),
    (r"energy (efficien|transition|communit|poverty|renovation)|renewable|heating|cooling|photovoltaic|building renovation|positive energy",
     r"enerji|güneş|yenilenebilir|verimlilik", "enerji ve binalar", True),
    (r"mobility|public transport|transport(ation)? system|traffic|cycling|walkab|electric vehicle|charging|logistics",
     r"ulaşım|ulaştırma|mobilite|bisiklet|toplu taşıma", "kentsel ulaşım ve hareketlilik", True),
    (r"water (management|supply|scarcity|quality|resilien)|wastewater|flood|drought|stormwater|water[- ]sensitive",
     r"\bsu\b|su yönetim|taşkın|sel\b|kuraklık|atık su|yağmur suyu", "su yönetimi, taşkın ve kuraklık", True),
    (r"ocean|marine|coastal|seas?\b|blue economy|maritime|bays?\b|lagoon",
     r"deniz|kıyı|körfez|mavi ekonomi", "deniz, kıyı ve mavi ekonomi", True),
    (r"\bwaste\b|circular|recycl|re-?use|landfill",
     r"atık|geri dönüşüm|döngüsel", "atık ve döngüsel ekonomi", True),
    (r"nature[- ]based|green (space|infrastructure|area)|biodiversity|urban green|tree planting|ecosystem restoration|urban forest",
     r"yeşil alan|doğa temelli|biyolojik çeşitlilik|biyoçeşitlilik|ağaçlandırma|orman", "yeşil alanlar ve doğa temelli çözümler", True),
    (r"air (quality|pollution)|pollution|noise|emissions?\b",
     r"hava kalitesi|kirlilik|gürültü", "hava kalitesi ve kirlilik", True),
    (r"disaster|earthquake|seismic|risk reduction|emergency|wildfire|heat ?wave|civil protection|preparedness",
     r"afet|deprem|acil durum|yangın|sivil savunma", "afet riski ve kentsel dayanıklılık", True),
    (r"social inclusion|migrant|refugee|elderly|ageing|aging|disabilit|vulnerable|poverty|homeless|gender equality|youth",
     r"sosyal|engelli|özel gereksinim|kadın|göçmen|mülteci|yaşlı|genç|yoksul|dezavantaj", "sosyal içerme ve kırılgan gruplar", True),
    (r"cultural heritage|\bculture\b|tourism|creative|museum|arts?\b",
     r"kültür|miras|turizm|sanat|yaratıcı|müze", "kültür, kültürel miras ve turizm", True),
    (r"digital twin|smart cit|data (space|platform)|artificial intelligence|\bAI\b|digitali[sz]|e-?government|interoperab|cybersecurity|govtech",
     r"dijital|yapay zeka|yapay zekâ|veri|akıllı şehir|e-devlet|yazılım", "dijital dönüşüm ve akıllı şehir", True),
    (r"food system|urban agriculture|agri|farm|food waste",
     r"gıda|tarım|kırsal|çiftçi|hayvancılık", "gıda sistemleri ve tarım", True),
    (r"public health|health ?care|well-?being|mental health",
     r"sağlık|esenlik|ruh sağlığı", "halk sağlığı ve esenlik", True),
    (r"housing|built environment|urban regeneration|spatial planning|land use|urban planning|neighbourhood|district",
     r"konut|kentsel dönüşüm|planlama|mekânsal|mekansal|imar", "konut, planlama ve kentsel dönüşüm", True),
    (r"citizen (engagement|participation|science)|co-creation|participatory|democra|governance",
     r"katılım|yönetişim|demokrasi|vatandaş|katılımcı", "vatandaş katılımı ve yönetişim", True),
    (r"education|skills|training|schools?\b|teachers?|lifelong learning",
     r"eğitim|okul|öğretmen|beceri|mesleki", "eğitim ve beceriler", True),
    (r"start-?ups?|scale-?ups?|\bSMEs?\b|entrepreneur|innovation ecosystem|venture",
     r"girişim|kobi|ihracat|sanayi|işletme", "girişimcilik ve yenilik ekosistemi", False),
]
# Belediyeyle ilgisiz, uzmanlık/teknoloji ağırlıklı alanlar
TECH_RE = re.compile(r"semiconductor|\bchips?\b|quantum|photonic|plasma|fusion|nuclear|clinical (trial|stud)|patients?\b|drug|vaccin|"
                     r"genom|protein|cell therap|biomarker|battery cells?|catalys|aircraft|aviation|satellite|space (systems|sector)|"
                     r"launcher|defen[cs]e|microelectronic|superconduct|high[- ]performance computing|molecul|antimicrobial|"
                     r"pathogen|oncolog|cancer|cardio|neuro", re.I)

OUTCOMES = [
    (r"pilot|demonstrat|real[- ]life|large[- ]scale|test(ed|ing)? (in|on) (real|site)|living lab", "sahada denenmiş çözümler (pilot / gösterim)"),
    (r"polic(y|ies)|regulat|governance|recommendation|decision[- ]mak", "politika ve yönetişim önerileri"),
    (r"network|platform|community of practice|cluster|cooperation|collaborat", "kurumlar arası ağ ve işbirliği"),
    (r"tool(s|kit)?\b|methodolog|models?\b|framework|guidelines?", "araçlar, yöntemler ve rehberler"),
    (r"capacit|skills|training|knowledge transfer", "kapasite geliştirme ve beceriler"),
    (r"replicat|scal(e|ing)[- ]?up|uptake|deployment|roll[- ]out", "yaygınlaştırma ve ölçek büyütme"),
    (r"invest|financ|business model|funding instrument", "yatırım ve finansmana erişim"),
    (r"\bdata\b|digital twin|monitoring|indicator", "veri, izleme ve dijital çözümler"),
    (r"citizen|engagement|awareness|co-creation|stakeholder", "vatandaş ve paydaş katılımı"),
]

MUNI_RE = re.compile(r"\b(cities|city\b|municipalit\w*|local (and regional )?authorit\w*|city administrations?|public authorit\w*|"
                     r"regional authorit\w*|local governments?|urban areas?|metropolitan)", re.I)
LEAD_REQ_RE = re.compile(r"(led by|coordinated by|applicants? (must|should|shall) be|consorti\w+ (must|should|shall) (include|be composed)|"
                         r"eligible (applicants|participants) are).{0,80}(cities|municipal|local authorit|public authorit|local government)", re.I)
PILOT_RE = re.compile(r"pilot (cities|sites?|regions?|areas?)|lighthouse|demonstrat\w* (in|across) .{0,25}(cities|regions|municipal)|"
                      r"living labs?|follower cities|replicat\w* (in|to|across) .{0,20}(cities|regions)|demo[- ]sites?", re.I)
NATIONAL_RE = re.compile(r"national (authorities|contact points|coordination cent(re|er)s?|competent authorities|ministr)|\bNCCs?\b|"
                         r"member states'? (authorities|ministries)|national funding (agencies|bodies)", re.I)
TECH_TR = re.compile(r"(?<![\wçğıöşü])(antimikrobiyal\w*|klinik|ilaç\w*|aşı(lar|sı|ların)?|genom\w*|yarı ?iletken\w*|kuantum|uzay|"
                     r"savunma sanayi\w*|nükleer|biyomedikal|patojen\w*|kanser\w*)(?![\wçğıöşü])", re.I)
PROC_RE = re.compile(r"public (procurement|buyers?|procurers?)|pre-commercial procurement|\bPCP\b|\bPPI\b", re.I)

ROLE_RULES = [
    (r"pilot|demo[- ]?site|demonstrat|living lab|test[- ]?bed|lighthouse", "Pilot uygulama / gösterim alanı (İzmir'de saha)"),
    (r"follower|replicat", "Takipçi (follower) şehir: çözümü İzmir'e uyarlama"),
    (r"\bdata\b|digital twin|monitoring", "Veri sağlayıcı ve kentsel veri ortağı"),
    (r"polic|governance|regulat", "Politika ve yönetişim ortağı"),
    (r"citizen|engagement|co-creation|participat", "Vatandaş katılımı ve yaygınlaştırma ortağı"),
]


# ---------------------------------------------------------------- kent ölçeği (anahtar kelime + konu birleşimi)
# Çağrı "belediye" demese de kent ölçeğindeyse (mahalle, kentsel tasarım, kritik altyapı, yerel pilot...) gösterilir.
_NOT_URBAN = re.compile(r"(european )?neighbou?rhood (east|south|policy|instrument|enlargement)|neighbou?rhood and enlargement", re.I)
URBAN_EN = re.compile(r"\b(urban|cit(y|ies)|neighbou?rhoods?|municipal\w*|local (authorit\w*|governments?|public|services?|action|actors?|"
                      r"stakeholders?)|territor\w+|built environment|public (space|services?|buildings?|administration|transport)|"
                      r"civil protection|critical infrastructure\w*|regional and local|place-based|city[- ]region\w*|towns?|housing|"
                      r"public (health|safety)|first responders?|disaster\w*|energy communit\w*|social (inclusion|cohesion|care|services?)|"
                      r"independent living|inclusive (cities|communities|societies))\b", re.I)
WEAK_EN = re.compile(r"\b(communit(y|ies)|citizens?|resilien\w+|emergency|local (communit\w*|level|scale)|villages?)\b", re.I)
INDUS_EN = re.compile(r"\b(manufactur\w+|industrial|steel|chemical\w*|materials?|batter\w+|semiconduct\w*|plant (health|pest)|crops?|farm\w*|"
                      r"agricultur\w*|livestock|soil health|biotech\w*|genom\w*|LCA|microbiome|consumer electronics|raw materials|"
                      r"bio-?based|bioeconomy|fisher\w+|aquaculture|forest\w*)\b", re.I)
URBAN_TR = re.compile(r"(?<![\wçğıöşü])(kent\w*|şehir\w*|yerel|mahalle\w*|kamusal|topluluk\w*|vatandaş\w*|altyapı\w*|afet\w*|dayanıklılık|"
                      r"kültür\w*|miras|çevre\w*|iklim\w*|atık\w*|ulaşım\w*|kapsayıcı|toplumsal|sosyal|kamu hizmet\w*|yaşam alan\w*)", re.I)
INDUS_TR = re.compile(r"(?<![\wçğıöşü])(sanayi\w*|imalat\w*|işletme\w*|kobi\w*|girişim\w*|tarım\w*|çiftçi\w*|hayvan\w*|üretici\w*|"
                      r"ihracat\w*|ar-ge|yatırımcı\w*)", re.I)
EXPLICIT_EXCL = re.compile(
    r"(belediye\w*|kamu (kurum|kuruluş|idare)\w*|yerel yönetim\w*)[^.;\n]{0,40}(başvuramaz\w*|başvuru yapamaz\w*|başvuru yapılamaz|"
    r"uygun (değildir|değil)|kapsam dışı\w*|hariçtir|dışında tutul\w*)|(belediye\w*|kamu (kurum|kuruluş)\w*)\s+hariç|"
    r"(public (bodies|authorit\w+|institutions|sector)|municipalit\w+|local authorit\w+|governmental)[^.;\n]{0,50}"
    r"(are not eligible|is not eligible|not eligible|ineligible|cannot apply|may not apply|are excluded|are not allowed)", re.I)


def scale(title: str, text: str, lang: str = "en") -> tuple[bool, str]:
    """(kent ölçeğinde mi, gerekçe). Sıfır yapay zekâ: ağırlıklı anahtar kelime sayımı."""
    head = (text or "")[:1200]
    full = _NOT_URBAN.sub(" ", title + " " + head)
    if TECH_RE.search(full) and len(TECH_RE.findall(full)) >= 2 or TECH_TR.search(full):
        return False, ""
    urb, ind = (URBAN_EN, INDUS_EN) if lang == "en" else (URBAN_TR, INDUS_TR)
    t = _NOT_URBAN.sub(" ", title)
    h = _NOT_URBAN.sub(" ", head)
    u_t, n_t = len(urb.findall(t)), len(ind.findall(t))
    u_s, n_s = len(urb.findall(h)), len(ind.findall(h))
    weak = len(WEAK_EN.findall(t + " " + h)) if lang == "en" else 0
    score = 2 * u_t + u_s + min(weak, 3) * 0.5 - 2 * n_t - n_s
    if lang == "en":
        ok = (u_t >= 1 or u_s >= 2) and score >= 3
    else:
        ok = (u_t >= 1 or u_s >= 3) and score >= 3
    if not ok:
        return False, ""
    terms = [m.group(0).lower() for m in urb.finditer(t + " " + head)]
    top = [w for w, _ in sorted(((w, terms.count(w)) for w in dict.fromkeys(terms)), key=lambda x: -x[1])[:3]]
    return True, "kent ölçeğinde konu (" + ", ".join(top) + ")"


_AMT = re.compile(r"(\d[\d.,]*)\s*(milyon|milyar|bin)?\s*(avro|euro|EUR|€|dolar|USD|\$)(?![a-zçğıöşü])", re.I)


def foreign_amounts(text: str) -> list[float]:
    out = []
    for m in _AMT.finditer(text or ""):
        raw = m.group(1).strip(".,")
        # "5.000" / "5,000" binlik ayracı; "1,25" ondalık
        if re.fullmatch(r"\d{1,3}([.,]\d{3})+", raw):
            n = float(re.sub(r"[.,]", "", raw))
        else:
            try:
                n = float(raw.replace(",", "."))
            except ValueError:
                continue
        n *= {"bin": 1e3, "milyon": 1e6, "milyar": 1e9}.get((m.group(2) or "").lower(), 1)
        out.append(n)
    return out


def themes(text: str, lang: str = "en") -> tuple[list[str], list[str]]:
    """(tüm temalar, belediye görev alanındaki temalar)"""
    found = []
    muni = []
    for en, tr, label, m in THEMES:
        n = len(re.findall(en if lang == "en" else tr, text, re.I))
        if n:
            found.append((n, label, m))
    found.sort(key=lambda x: -x[0])
    return [l for _, l, _ in found], [l for _, l, m in found if m]


def outcomes(text: str) -> list[str]:
    sc = [(len(re.findall(rx, text, re.I)), label) for rx, label in OUTCOMES]
    return [l for n, l in sorted(sc, key=lambda x: -x[0]) if n][:4]


def action_tr(action: str, code: str) -> tuple[str, str]:
    a = (action or "") + " " + (code or "")
    lump = " (götürü bütçe)" if re.search(r"lump ?sum", a, re.I) else ""
    if re.search(r"research and innovation|\bRIA\b", a, re.I):
        return "bir Araştırma ve Yenilik Eylemi (RIA)" + lump, "%100"
    if re.search(r"coordination and support|\bCSA\b", a, re.I):
        return "bir Koordinasyon ve Destek Eylemi (CSA)" + lump, "%100"
    if re.search(r"innovation action|\bIA\b", a, re.I):
        return "bir Yenilik Eylemi (IA)" + lump, "kâr amacı gütmeyen kurumlar (belediyeler dahil) için %100, diğerleri için %70"
    if re.search(r"cofund", a, re.I):
        return "bir ortak finansman (Cofund) eylemi", ""
    if re.search(r"\bPCP\b|\bPPI\b|procurement", a, re.I):
        return "bir kamu alımı eylemi (PCP/PPI)", ""
    if re.search(r"ERASMUS", code or "", re.I):
        return "bir Erasmus+ projesi", ""
    if action:
        return f"bir {action} çağrısı", ""
    return "bir hibe çağrısı", ""


# ---------------------------------------------------------------- AB çağrıları
def eu(item: dict, text: str) -> tuple[list[str], dict]:
    """(Türkçe kısa bilgi satırları, karar)"""
    code = (item.get("code") or "").upper()
    action = item.get("action") or ""
    full = " ".join([item.get("title", ""), item.get("callTitle", ""), text or ""])
    th, th_muni = themes(full, "en")
    oc = outcomes(full)
    act, rate = action_tr(action, code)

    brief = [f"Ne: {item.get('programme', '')} kapsamında {act}."]
    model = (item.get("deadlineModel") or "").lower()
    if "two" in model:
        brief[0] += " İki aşamalı başvuru (önce kısa öneri)."
    elif "multiple" in model:
        brief[0] += " Birden fazla kesim tarihi var."
    brief.append("Konu: " + (", ".join(th[:4]) + "." if th else "uzmanlık/teknoloji alanına özgü; belediye temalarıyla doğrudan örtüşmüyor."))
    if oc:
        brief.append("Beklenen: " + ", ".join(oc) + ".")
    if item.get("budget"):
        brief.append("Ölçek: " + item["budget"] + ".")
    if rate:
        brief.append("Destek oranı: " + rate + ".")
    if "Konsorsiyum" in (item.get("tags") or []):
        brief.append("Konsorsiyum şartı var; farklı ülkelerden ortaklar gerekir.")

    # --- puanlama
    score, why = 0, []
    muni_n = len(MUNI_RE.findall(full))
    tech_n = len(TECH_RE.findall(full))
    if item.get("tr") == "hayir":
        return brief, {"v": "hayir", "score": -9, "why": ["Türkiye bu programa katılmıyor; Türk kurumları fon alamaz."], "role": ""}
    if item.get("fit") == "hayir":
        return brief, {"v": "hayir", "score": -9, "why": [item.get("fitWhy") or "Belediyeler bu çağrıya uygun başvuru sahibi değil."], "role": ""}
    if muni_n:
        pts = min(3, muni_n)
        score += pts
        why.append(f"+{pts} Metinde şehirlerden / yerel ve kamu yönetimlerinden {muni_n} kez söz ediliyor.")
    if LEAD_REQ_RE.search(full):
        score += 3
        why.append("+3 Başvurunun ya da konsorsiyumun yerel/kamu yönetimlerini içermesi açıkça isteniyor.")
    if PILOT_RE.search(full):
        score += 2
        why.append("+2 Pilot şehir / gösterim alanı / yaşayan laboratuvar bekleniyor.")
    if PROC_RE.search(full):
        score += 2
        why.append("+2 Kamu alıcılarının yer aldığı alım odaklı bir eylem.")
    if re.search(r"-MISS-", code) and re.search(r"CIT|CLIMA|ADAPT|OCEAN|SOIL|CROSS", code):
        score += 2
        why.append("+2 AB Misyonu (şehirler, iklim uyumu, okyanus, toprak): yerel yönetimler merkezde.")
    if re.search(r"coordination and support|\bCSA\b", action, re.I):
        score += 1
        why.append("+1 Koordinasyon ve destek eylemi: araştırma kapasitesi şartı düşük, ağ ve yaygınlaştırma odaklı.")
    if re.search(r"-KA1\d\d|-KA2\d\d", code) or item.get("prog") == "ESC":
        score += 2
        why.append("+2 Belediyelerin sıkça doğrudan başvurduğu bir Erasmus+ / Dayanışma eylemi.")
    if len(th_muni) >= 2:
        score += 1
        why.append("+1 Birden çok belediye görev alanıyla örtüşüyor: " + ", ".join(th_muni[:3]) + ".")
    elif th_muni:
        why.append("±0 Belediye görev alanıyla örtüşen tema: " + th_muni[0] + ".")
    if re.search(r"research and innovation|\bRIA\b", action, re.I):
        score -= 2
        why.append("−2 Araştırma ağırlıklı (RIA): koordinatörlük genellikle üniversite ve araştırma kurumlarında.")
    elif re.search(r"innovation action", action, re.I):
        score -= 1
        why.append("−1 Yenilik eylemi: teknoloji ortakları gerekir; belediye çoğunlukla pilot alan olur.")
    bmax = item.get("bmax") or 0
    if bmax >= 8e6:
        score -= 1
        why.append("−1 Proje başına bütçe çok büyük; büyük ve deneyimli konsorsiyumlar öne çıkar.")
    if item.get("grants") == 1:
        score -= 1
        why.append("−1 Yalnızca 1 proje desteklenecek; rekabet çok yüksek.")
    if tech_n:
        pts = min(4, tech_n)
        score -= pts
        why.append(f"−{pts} Belediyeyle ilgisi zayıf uzmanlık/teknoloji alanı ({tech_n} işaret).")
    if NATIONAL_RE.search(full):
        score -= 2
        why.append("−2 Ulusal düzey kurumlara (bakanlık, ulusal ajans, ulusal temas noktası) yönelik.")
    if item.get("kind") == "cascade":
        score -= 1
        why.append("−1 Kademeli fon: genellikle KOBİ ve girişimlere yönelik.")

    if score >= 4 and muni_n:
        v = "aday"
    elif (th_muni or muni_n) and not (tech_n >= 2 and not muni_n):
        v = "ortak"
    else:
        v = "hayir"
        if not th_muni and not muni_n:
            why.append("Belediye görev alanlarıyla örtüşen bir tema bulunamadı.")
    why.append({"aday": f"Sonuç ({score:+d} puan): metin yerel yönetimleri anıyor ve lider olmayı destekleyen işaretler güçlü → başvuru sahibi (koordinatör) olmayı hedefleyin.",
                "ortak": f"Sonuç ({score:+d} puan): konu belediyeyi ilgilendiriyor ama liderlik için işaretler yetersiz → deneyimli bir koordinatörün konsorsiyumuna ortak olarak girin.",
                "hayir": f"Sonuç ({score:+d} puan): belediye için uygun bir rol görünmüyor → zaman harcamayın."}[v])
    role = ""
    if v == "ortak":
        role = "Uygulayıcı / son kullanıcı ortağı"
        for rx, r in ROLE_RULES:
            if re.search(rx, full, re.I):
                role = r
                break
    return brief, {"v": v, "score": score, "why": why, "role": role}


# ---------------------------------------------------------------- ab-ilan (Türkçe ilanlar)
SOURCES = [("tubitak.gov.tr", "TÜBİTAK"), ("kosgeb.gov.tr", "KOSGEB"), ("ua.gov.tr", "Türkiye Ulusal Ajansı"),
           ("eit.europa.eu", "EIT"), ("youth.europa.eu", "Avrupa Komisyonu"), ("erasmus-plus.ec.europa.eu", "Avrupa Komisyonu"),
           ("ec.europa.eu", "Avrupa Komisyonu"), ("iksv.org", "İKSV"), ("emb-japan.go.jp", "Japonya Büyükelçiliği"),
           ("govtech.istanbul", "GovTech İstanbul (İSTKA)"), ("cfcu.gov.tr", "CFCU"), ("ab.gov.tr", "AB Başkanlığı"),
           ("avrupa.info.tr", "AB Türkiye Delegasyonu"), ("undp.org", "UNDP"), ("culture-civic", "CultureCIVIC"),
           ("womentecheurope", "Women TechEU (EIC)"), ("enhancerpro", "ENHANCER PRO projesi"), ("typeform.com", "")]


def source_name(item: dict) -> str:
    if item.get("org"):
        return item["org"]
    url = (item.get("official") or "").lower()
    for dom, name in SOURCES:
        if dom in url:
            return name
    m = re.match(r"https?://(www\.)?([^/]+)", url)
    return m.group(2) if m else ""


def ab(item: dict, text: str) -> tuple[list[str], dict]:
    full = (item.get("title", "") + " " + (text or ""))
    th, th_muni = themes(full, "tr")
    who = [t for t in (item.get("tags") or []) if t != "Tarih belirsiz"]
    src = source_name(item)
    brief = [f"Ne: {src} tarafından ilan edilen destek programı." if src else "Ne: ab-ilan.com'da duyurulan destek programı (ilan eden kurum için resmi kaynağa bakın)."]
    if who:
        brief.append("Kimler başvurabilir: " + ", ".join(who) + ".")
    brief.append("Konu: " + (", ".join(th[:4]) + "." if th else "ilan metninden çıkarılamadı."))
    if item.get("budget"):
        brief.append("Bütçe: " + item["budget"] + ".")
    if item.get("region"):
        brief.append("Bölge: " + item["region"] + ".")
    if PARTNER_TR.search(full):
        brief.append("Ortaklı başvuru mümkün görünüyor.")

    fit = item.get("fit")
    score, why = 0, []
    if item.get("regionOk") is False:
        return brief, {"v": "hayir", "score": -9, "why": ["Program İzmir dışındaki bir bölgeye yönelik."], "role": ""}
    if fit == "hayir":
        return brief, {"v": "hayir", "score": -9, "why": [item.get("fitWhy") or "Belediyeler uygun başvuru sahibi değil."], "role": ""}
    if fit == "evet":
        score += 3
        why.append("+3 Başvuru sahipleri arasında belediye / kamu kurumu sayılmış.")
    elif fit == "ortak":
        score += 1
        why.append("+1 Kamu kurumları ortak olarak yer alabiliyor.")
    if (item.get("org") or "").startswith("İzmir KA"):
        score += 2
        why.append("+2 İzmir Kalkınma Ajansı çağrısı: doğrudan İzmir'e yönelik.")
    if th_muni:
        score += min(2, len(th_muni))
        why.append(f"+{min(2, len(th_muni))} Belediye görev alanıyla örtüşüyor: " + ", ".join(th_muni[:3]) + ".")
    tn = len(TECH_TR.findall(full)) + len(TECH_RE.findall(full))
    if tn:
        pts = min(4, 2 + tn)
        score -= pts
        why.append(f"−{pts} Belediyeyle ilgisi zayıf uzmanlık/araştırma alanı.")
    if re.search(r"ar-?ge|araştırma projes|bilimsel araştırma", full, re.I) and not re.search(r"belediye", full, re.I):
        score -= 1
        why.append("−1 Araştırma projesi niteliğinde; lider genellikle üniversite / araştırma kurumu.")
    if re.search(r"kobi|işletme|girişim|ihracat|sanayi", item.get("title", ""), re.I):
        score -= 2
        why.append("−2 Başlığa göre işletme / girişim odaklı.")
    if score >= 4:
        v = "aday"
    elif score >= 1:
        v = "ortak"
    else:
        v = "hayir"
    why.append({"aday": f"Sonuç ({score:+d} puan): belediye doğrudan başvurabilir ve konu örtüşüyor → başvuru sahibi olun.",
                "ortak": f"Sonuç ({score:+d} puan): uygunluk ya da konu örtüşmesi sınırlı → ortak / paydaş olarak değerlendirin, rehberi kontrol edin.",
                "hayir": f"Sonuç ({score:+d} puan): belediye için uygun görünmüyor."}[v])
    role = "Ortak / paydaş kurum" if v == "ortak" else ""
    return brief, {"v": v, "score": score, "why": why, "role": role}


PARTNER_TR = re.compile(r"\bortak(lar|lık|ları)?\b|iştirakçi|konsorsiyum", re.I)
