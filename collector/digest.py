"""Sabah e-postası: bugün eklenen uygun çağrılar, takipte yaklaşan tarihler, iç tarihler.

Resend ile gönderilir (RESEND_API_KEY, DIGEST_TO depo sırları).
Notların içeriği e-postaya konmaz; yalnızca başlık ve tarih.
"""
from __future__ import annotations

import datetime as dt
import html
import json
import os
import urllib.error
import urllib.parse
import urllib.request

SITE = "https://leviathanmind88.github.io/hibe-radari/"
AY = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"]
VERD = {"aday": ("Başvuru sahibi olun", "#067647", "#ecfdf3"), "ortak": ("Ortak olun", "#b54708", "#fffaeb"), "hayir": ("Başvurmayın", "#b42318", "#fef3f2")}
STAGE = {"degerlendirme": "Değerlendiriliyor", "iletildi": "Değerlendiriliyor", "hazirlik": "Hazırlanıyor", "basvuruldu": "Başvuruldu", "sonuc": "Sonuçlandı"}


def fmt(s: str | None) -> str:
    if not s:
        return "—"
    d = dt.date.fromisoformat(s[:10])
    return f"{d.day} {AY[d.month - 1]}"


def days(s: str | None, today: dt.date) -> int | None:
    return (dt.date.fromisoformat(s[:10]) - today).days if s else None


def left(n: int | None) -> str:
    return "tarih yok" if n is None else "bugün" if n == 0 else "yarın" if n == 1 else f"{n} gün"


def verdict(it: dict, today: dt.date) -> str:
    v = (it.get("verdict") or {}).get("v", "ortak")
    n = days(it.get("deadline"), today)
    return "ortak" if v == "aday" and n is not None and n < 21 else v


def relevant(it: dict, today_s: str, blocked: set) -> bool:
    if it.get("deadline") and it["deadline"] < today_s:
        return False
    if it.get("regionOk") is False or it.get("fit") == "hayir" or it.get("tr") == "hayir" or it.get("kind") == "cascade" or it.get("prize"):
        return False
    if (it.get("verdict") or {}).get("v") == "hayir":
        return False
    if it.get("soft"):   # konu temelli, belirsiz çağrılar listede görünür ama sabah özetini / bildirim sayısını şişirmez
        return False
    return not ({it.get("org") or it.get("source") or it.get("programme"), it.get("org") or it.get("programme")} & blocked)


def is_new(it: dict, today: dt.date, notified) -> bool:
    """Daha önce haber verilmemiş çağrı. `notified` yoksa (ilk çalışma) yalnızca bugün eklenenler."""
    fs = it.get("firstSeen") or ""
    if notified is None:
        return fs == today.isoformat()
    return it["id"] not in notified and fs >= (today - dt.timedelta(days=3)).isoformat()


def build(items: list, tracks: list, prefs: dict, today: dt.date, notified=None) -> tuple[str, str, str]:
    today_s = today.isoformat()
    blocked = set((prefs or {}).get("blocked") or [])
    by_id = {it["id"]: it for it in items}
    tracked = {t["call_id"] for t in tracks if t.get("decision") or t.get("stage")}
    new = [it for it in items if is_new(it, today, notified) and relevant(it, today_s, blocked) and it["id"] not in tracked]
    new.sort(key=lambda it: it.get("deadline") or "9999")
    soon, due = [], []
    for t in tracks:
        if not t.get("stage") or t.get("decision") == "gec" or t.get("stage") == "sonuc":
            continue
        it = by_id.get(t["call_id"])
        snap = t.get("snapshot") or {}
        title = (it or {}).get("title") or snap.get("title") or t["call_id"]
        dl = (it or {}).get("deadline") or snap.get("deadline")
        n = days(dl, today)
        if n is not None and 0 <= n <= 14:
            soon.append((dl, title, STAGE.get(t["stage"], t["stage"]), n))
        d = (t.get("data") or {}).get("due")
        n2 = days(d, today)
        if n2 is not None and 0 <= n2 <= 7:
            due.append((d, title, (t.get("data") or {}).get("dueNote") or "İç tarih", n2))
    soon.sort()
    due.sort()
    open_n = sum(1 for it in items if relevant(it, today_s, blocked) and it["id"] not in tracked)

    parts = []
    if new:
        parts.append(f"{len(new)} yeni çağrı")
    week_from = (today - dt.timedelta(days=6)).isoformat()
    week_n = sum(1 for it in items if (it.get("firstSeen") or "") >= week_from and relevant(it, today_s, blocked) and it["id"] not in tracked)
    if soon:
        parts.append(f"{len(soon)} yaklaşan son tarih")
    if due:
        parts.append(f"{len(due)} iç tarih")
    subject = f"AB Hibe Projeleri · {fmt(today_s)}: " + (", ".join(parts) if parts else "yeni bir şey yok")

    e = html.escape
    def section(title: str, rows: list[str], empty: str) -> str:
        body = "".join(rows) if rows else f'<p style="margin:6px 0 0;color:#667085;font-size:14px">{e(empty)}</p>'
        return f'<h2 style="font-size:15px;margin:22px 0 6px;color:#101828">{e(title)}</h2>{body}'

    def row(main: str, sub: str, right: str, red: bool = False) -> str:
        return (f'<table role="presentation" width="100%" style="border-collapse:collapse;border-bottom:1px solid #eaecf0"><tr>'
                f'<td style="padding:9px 0;font-size:14px;color:#101828">{main}<div style="font-size:12.5px;color:#667085;margin-top:2px">{sub}</div></td>'
                f'<td style="padding:9px 0 9px 12px;font-size:13px;white-space:nowrap;text-align:right;vertical-align:top;color:{"#b42318" if red else "#344054"}">{right}</td></tr></table>')

    def badge(v: str) -> str:
        t, c, b = VERD.get(v, VERD["ortak"])
        return f'<span style="display:inline-block;background:{b};color:{c};font-size:12px;font-weight:600;border-radius:10px;padding:1px 8px">{e(t)}</span>'

    new_rows = [row(f'<a href="{e(it.get("url") or SITE)}" style="color:#101828;text-decoration:none">{e(it["title"])}</a>',
                    f'{e(it.get("org") or it.get("programme") or "")}',
                    f'{e(fmt(it.get("deadline")))}<br><span style="color:#667085">{e(left(days(it.get("deadline"), today)))}</span>')
                for it in new[:15]]
    if len(new) > 15:
        new_rows.append(f'<p style="font-size:13px;color:#667085">… ve {len(new) - 15} tane daha panelde.</p>')
    soon_rows = [row(e(t), e(st), f'{e(fmt(d))}<br>{e(left(n))}', n <= 7) for d, t, st, n in soon]
    due_rows = [row(e(t), e(note), f'{e(fmt(d))}<br>{e(left(n))}', n <= 2) for d, t, note, n in due]

    html_body = f"""<!doctype html><html><body style="margin:0;background:#f5f6f8;font-family:Segoe UI,Arial,sans-serif">
<div style="max-width:620px;margin:0 auto;padding:24px 16px">
<div style="background:#fff;border:1px solid #e4e7ec;border-radius:12px;padding:22px 24px">
<div style="font-size:13px;color:#667085">AB Hibe Projeleri</div>
<h1 style="font-size:20px;margin:4px 0 2px;color:#101828">Günaydın, {e(fmt(today_s))} özeti</h1>
<p style="margin:0;color:#667085;font-size:14px">Karar bekleyen uygun çağrı: <b style="color:#101828">{open_n}</b> · son 7 günde eklenen: <b style="color:#101828">{week_n}</b></p>
{section("Bugün eklenen uygun çağrılar", new_rows, "Bugün yeni uygun çağrı eklenmedi.")}
{section("Takibinizde 14 gün içinde kapananlar", soon_rows, "Takibinizde yakın son tarih yok.")}
{section("Önümüzdeki 7 gündeki iç tarihleriniz", due_rows, "Yaklaşan iç tarih yok.")}
<p style="margin:24px 0 0"><a href="{SITE}" style="display:inline-block;background:#0b5cad;color:#fff;text-decoration:none;font-weight:600;font-size:14px;padding:10px 18px;border-radius:8px">Paneli aç</a></p>
</div>
<p style="font-size:12px;color:#98a2b3;text-align:center;margin-top:14px">Bu e-posta her sabahki otomatik taramadan sonra gönderilir. “Yeni” sitede de aynı anlama gelir: son 7 günde eklenen. Notlarınızın içeriği e-postaya eklenmez.</p>
</div></body></html>"""

    txt = [subject, "", f"Karar bekleyen uygun çağrı: {open_n} · son 7 günde eklenen: {week_n}", "", "BUGÜN EKLENEN UYGUN ÇAĞRILAR"]
    txt += [f"- {it['title']} (son tarih {fmt(it.get('deadline'))})" for it in new[:15]] or ["- yok"]
    txt += ["", "TAKİBİNİZDE 14 GÜN İÇİNDE KAPANANLAR"] + ([f"- {fmt(d)} ({left(n)}): {t} [{st}]" for d, t, st, n in soon] or ["- yok"])
    txt += ["", "ÖNÜMÜZDEKİ 7 GÜNDEKİ İÇ TARİHLER"] + ([f"- {fmt(d)} ({left(n)}): {note} — {t}" for d, t, note, n in due] or ["- yok"])
    txt += ["", "Paneli aç: " + SITE]
    return subject, html_body, "\n".join(txt)


def send(items: list, sb_req, today: dt.date, say, notified=None) -> None:
    key = os.environ.get("RESEND_API_KEY", "")
    to = os.environ.get("DIGEST_TO", "")
    uid = os.environ.get("DIGEST_USER_ID", "")
    if not (uid and to and key):
        say("e-posta: ayarlı değil, atlandı")
        return
    q = "eq." + urllib.parse.quote(uid)
    _, b = sb_req("GET", f"tracks?select=*&user_id={q}")
    tracks = json.loads(b or b"[]")
    _, b = sb_req("GET", f"prefs?select=data&user_id={q}")
    rows = json.loads(b or b"[]")
    prefs = rows[0]["data"] if rows else {}
    subject, html_body, txt = build(items, tracks, prefs, today, notified)
    body = json.dumps({"from": "AB Hibe Projeleri <onboarding@resend.dev>", "to": [to], "subject": subject, "html": html_body, "text": txt}).encode()
    req = urllib.request.Request("https://api.resend.com/emails", data=body, method="POST",
                                 headers={"Authorization": "Bearer " + key, "Content-Type": "application/json", "User-Agent": "ab-hibe-projeleri/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            r.read()
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"Resend {e.code}: {e.read()[:300]!r}")
    say("e-posta: Resend ile gönderildi — " + subject)


def push(items: list, sb_req, today: dt.date, say, test: bool = False, notified=None) -> None:
    """Telefon / tarayıcı bildirimi: yalnızca bugün eklenen uygun çağrı SAYISI (ad ya da not içeriği yok)."""
    seed = os.environ.get("SUPABASE_SECRET_KEY", "")
    if not seed:
        return
    import webpush  # cryptography gerektirir
    key = webpush.vapid_key(seed)
    today_s = today.isoformat()
    _, b = sb_req("GET", "prefs?select=user_id,data")
    for row in json.loads(b or b"[]"):
        prefs = row.get("data") or {}
        subs = prefs.get("pushSubs") or []
        if not subs:
            continue
        q = "eq." + urllib.parse.quote(row["user_id"])
        blocked = set(prefs.get("blocked") or [])
        _, tb = sb_req("GET", f"tracks?select=call_id,decision,stage&user_id={q}")
        tracked = {t["call_id"] for t in json.loads(tb or b"[]") if t.get("decision") or t.get("stage")}
        n = sum(1 for it in items if is_new(it, today, notified) and relevant(it, today_s, blocked) and it["id"] not in tracked)
        if test:
            data = {"title": "AB Hibe Projeleri", "body": "Deneme bildirimi: bildirimler çalışıyor", "url": "./#/ayarlar", "tag": "deneme"}
        elif n:
            data = {"title": "AB Hibe Projeleri", "body": f"Bugün {n} yeni uygun çağrı eklendi", "url": "./#/",
                    "badge": n, "tag": "yeni-" + today_s}
        else:
            say("bildirim: bugün yeni uygun çağrı yok, gönderilmedi")
            continue
        keep, ok = [], 0
        for s_ in subs:
            try:
                code = webpush.send(s_, data, key)
            except Exception as e:  # noqa: BLE001
                code = -1
                say(f"bildirim: {s_.get('device', '?')} HATA {type(e).__name__}: {str(e)[:120]}")
            if code in (404, 410):
                say(f"bildirim: {s_.get('device', '?')} aboneliği artık geçersiz, silindi")
                continue
            if code not in (200, 201, 202):
                say(f"bildirim: {s_.get('device', '?')} yanıt {code}")
            ok += code in (200, 201, 202)
            keep.append(s_)
        if len(keep) != len(subs):
            prefs["pushSubs"] = keep
            sb_req("PATCH", f"prefs?user_id={q}", json.dumps({"data": prefs}).encode(), {"Prefer": "return=minimal"})
        say(f"bildirim: {ok}/{len(subs)} cihaza gönderildi" + ("" if test else f" ({n} yeni çağrı)"))
