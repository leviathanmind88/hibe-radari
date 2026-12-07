"""Olası ortaklar: CORDIS Horizon Europe açık verisiyle her Horizon konusu için
benzer geçmiş projeleri ve bu projelerdeki kurumları bulur.

- CORDIS verisi ayda bir indirilir (yaklaşık 38 MB).
- Benzerlik: başlık + özet üzerinden TF-IDF (ters dizinle hızlı).
- Yeni gelen konular için hesaplanır; aylık yenilemede hepsi yeniden hesaplanır.

Çıktı: docs/data/partners.json
"""
from __future__ import annotations

import collections
import csv
import datetime as dt
import io
import json
import math
import os
import re
import urllib.request
import zipfile

CORDIS_ZIP = "https://cordis.europa.eu/data/cordis-HORIZONprojects-csv.zip"
REFRESH_DAYS = 28
TOP_PROJECTS = 25          # kurum listesi için bakılan benzer proje sayısı
MIN_SCORE = 0.08
IBB_RE = re.compile(r"IZMIR\s+BUYUKSEHIR|IZMIR\s+METROPOLITAN", re.I)
STOP = set("""this that with will from have been their these projects project topic should expected outcomes outcome
scope proposals proposal also such which including into more other within through across support based european
europe research innovation activities action actions they them than were where while about between being both each
under over need needs order well make made used using results result provide ensure address develop development
work could would should must there here what when while further level levels area areas approach approaches new""".split())


def tok(s: str) -> list[str]:
    out = []
    for w in re.findall(r"[a-z]{4,}", s.lower()):
        if w in STOP:
            continue
        if w.endswith("ies"):
            w = w[:-3] + "y"
        elif w.endswith("s") and not w.endswith("ss"):
            w = w[:-1]
        out.append(w)
    return out


def load_cordis(http) -> tuple[list[dict], list[dict]]:
    raw = http(CORDIS_ZIP)
    z = zipfile.ZipFile(io.BytesIO(raw))
    csv.field_size_limit(10 ** 9)

    def rows(name):
        n = [f for f in z.namelist() if f.endswith(name)][0]
        return list(csv.DictReader(io.StringIO(z.read(n).decode("utf-8-sig")), delimiter=";"))
    return rows("project.csv"), rows("organization.csv")


class Index:
    def __init__(self, projects: list[dict]):
        self.p = projects
        counts = [collections.Counter(tok(p.get("title", "") + " " + p.get("objective", ""))) for p in projects]
        df = collections.Counter(w for c in counts for w in c)
        n = len(counts)
        self.idf = {w: math.log(n / (1 + k)) for w, k in df.items()}
        self.post: dict[str, list[tuple[int, float]]] = collections.defaultdict(list)
        for i, c in enumerate(counts):
            v = {w: (1 + math.log(f)) * self.idf[w] for w, f in c.items()}
            norm = math.sqrt(sum(x * x for x in v.values())) or 1
            for w, x in v.items():
                self.post[w].append((i, x / norm))
        self.cluster = [((p.get("topics") or "").split("-")[1:2] or [""])[0] for p in projects]

    def query(self, text: str, cluster: str, k: int) -> list[tuple[int, float]]:
        c = collections.Counter(tok(text))
        v = {w: (1 + math.log(f)) * self.idf.get(w, 0) for w, f in c.items()}
        top = sorted(v.items(), key=lambda x: -x[1])[:45]
        norm = math.sqrt(sum(x * x for _, x in top)) or 1
        sc: dict[int, float] = collections.defaultdict(float)
        for w, x in top:
            qw = x / norm
            for i, dw in self.post.get(w, ()):
                sc[i] += qw * dw
        for i in list(sc):
            if cluster and self.cluster[i] == cluster:
                sc[i] += 0.04
        best = sorted(sc.items(), key=lambda x: -x[1])[:k]
        return [(i, s) for i, s in best if s >= MIN_SCORE]


def org_out(name: str, o: dict, n: int) -> dict:
    return {"name": name.strip(), "city": (o.get("city") or "").strip().title(), "country": o.get("country", ""),
            "type": o.get("activityType", ""), "n": n}


def compute(items: list[dict], http, say) -> dict:
    P, O = load_cordis(http)
    say(f"partners: CORDIS {len(P)} proje, {len(O)} kurum katılımı")
    idx = Index(P)
    pid_pos = {p["id"]: i for i, p in enumerate(P)}
    by_proj: dict[str, list[dict]] = collections.defaultdict(list)
    for o in O:
        by_proj[o["projectID"]].append(o)

    ibb_projects = sorted({o["projectID"] for o in O if IBB_RE.search(o.get("name", ""))})
    ibb_ids = {o["organisationID"] for pid in ibb_projects for o in by_proj[pid] if IBB_RE.search(o.get("name", ""))}
    ibb_partners: dict[str, set] = collections.defaultdict(set)
    for pid in ibb_projects:
        for o in by_proj[pid]:
            if o["organisationID"] not in ibb_ids:
                ibb_partners[o["organisationID"]].add(P[pid_pos[pid]]["acronym"] if pid in pid_pos else pid)

    out: dict[str, dict] = {}
    for it in items:
        text = " ".join([it.get("title", ""), it.get("callTitle", ""), it.get("summary", "")])
        cluster = (it.get("code", "").split("-")[1:2] or [""])[0]
        hits = idx.query(text, cluster, TOP_PROJECTS)
        if not hits:
            out[it["id"]] = {"projects": []}
            continue
        projects = []
        for i, s in hits[:5]:
            p = P[i]
            projects.append({"id": p["id"], "acr": p["acronym"], "title": p["title"][:160], "topic": p.get("topics", ""),
                             "start": (p.get("startDate") or "")[:4], "score": round(s, 2)})
        tr, pub, coord, ibb = collections.Counter(), collections.Counter(), collections.Counter(), collections.Counter()
        meta: dict[str, dict] = {}
        for i, _ in hits:
            for o in by_proj.get(P[i]["id"], []):
                oid = o["organisationID"]
                if oid in ibb_ids:
                    continue
                meta.setdefault(oid, o)
                if o.get("country") == "TR":
                    tr[oid] += 1
                elif o.get("activityType") == "PUB":
                    pub[oid] += 1
                if o.get("role") == "coordinator":
                    coord[oid] += 1
                if oid in ibb_partners:
                    ibb[oid] += 1

        def lst(pairs):
            return [{**org_out(meta[k]["name"], meta[k], v), "_k": k} for k, v in pairs]
        tr_pairs = sorted(tr.items(), key=lambda kv: (0 if (meta[kv[0]].get("nutsCode") or "").startswith("TR31") else 1, -kv[1]))[:10]
        tr_list = lst(tr_pairs)
        for t in tr_list:
            t["izmir"] = (meta[t["_k"]].get("nutsCode") or "").startswith("TR31")
        ibb_list = lst(ibb.most_common(8))
        for e in ibb_list:
            e["with"] = sorted(ibb_partners[e["_k"]])[:3]
        pub_list, coord_list = lst(pub.most_common(8)), lst(coord.most_common(6))
        for L in (tr_list, ibb_list, pub_list, coord_list):
            for e in L:
                e.pop("_k", None)
        out[it["id"]] = {"projects": projects, "tr": tr_list, "pub": pub_list, "coord": coord_list, "ibb": ibb_list}

    ibb_info = [{"id": pid, "acr": P[pid_pos[pid]]["acronym"], "title": P[pid_pos[pid]]["title"][:140],
                 "start": (P[pid_pos[pid]].get("startDate") or "")[:4]} for pid in ibb_projects if pid in pid_pos]
    return {"items": out, "ibbProjects": ibb_info, "nProjects": len(P)}


def update(store: dict, all_items: list[dict], out_path: str, http, say, today: str) -> dict:
    """Gerekiyorsa CORDIS'i indirir, eksik konular için hesaplar, partners.json yazar."""
    horizon = [it for it in all_items if it.get("prog") == "HORIZON" and it.get("kind") == "topic"]
    meta = store.setdefault("partnersMeta", {})
    old = {}
    if os.path.exists(out_path):
        try:
            old = json.load(open(out_path, encoding="utf-8"))
        except Exception:  # noqa: BLE001
            old = {}
    done = old.get("items", {})
    last = meta.get("cordisDate")
    refresh = not last or (dt.date.fromisoformat(today) - dt.date.fromisoformat(last)).days >= REFRESH_DAYS \
        or os.environ.get("PARTNERS_REFRESH") == "1"
    need = horizon if refresh else [it for it in horizon if it["id"] not in done]
    stats = {"horizon": len(horizon), "computed": 0, "refresh": bool(refresh)}
    if need:
        res = compute(need, http, say)
        if refresh:
            done = {}
            meta["cordisDate"] = today
        done.update(res["items"])
        old["ibbProjects"] = res["ibbProjects"]
        old["nProjects"] = res["nProjects"]
        stats["computed"] = len(need)
    alive = {it["id"] for it in horizon}
    done = {k: v for k, v in done.items() if k in alive}
    data = {"generated": today, "cordisDate": meta.get("cordisDate"), "nProjects": old.get("nProjects"),
            "ibbProjects": old.get("ibbProjects", []), "items": done}
    json.dump(data, open(out_path, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    return stats
