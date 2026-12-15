// Hibe Radarı – uygulama (veri, filtreler, zaman çizelgesi, dükkânlar, fener)
if (window.top !== window.self) { document.documentElement.innerHTML = ''; throw new Error('çerçeve içinde açılamaz'); }
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const okUrl = u => /^https:\/\//i.test(String(u || '')) ? String(u) : '';
const AY = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const AYK = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
const COL = { HORIZON: '#3fd6a0', ERC: '#3fd6a0', ERASMUS: '#c8e05a', ESC: '#ff9f43', DIGITAL: '#46e6ef', CASCADE: '#8aa3a8', KA: '#ff5a3c', ABILAN: '#ffc04a' };
const colOf = it => COL[it.prog] || (it.tr === 'hayir' ? '#6f6a88' : '#9bb7ff');
const TRL = { evet: 'Türkiye katılıyor', kismen: 'Türkiye kısmen katılıyor', kontrol: 'Türkiye uygunluğunu kontrol edin', hayir: 'Türkiye bu programa katılmıyor' };
const FIT = { evet: ['İBB başvurabilir', 'ok'], ortak: ['İBB ortak olabilir', 'ok'], kontrol: ['İBB için kontrol edin', 'warn'], hayir: ['İBB için uygun değil', 'no'] };
const SEDIA = 'https://api.tech.ec.europa.eu/search-api/prod/rest/search?apiKey=SEDIA&text=***&pageSize=100&pageNumber=';
const KEY = 'hibeRadari.v1';
const VER = '20261214d';
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ---------- tarih
const pad = n => String(n).padStart(2, '0');
const ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const pd = s => { if (!/^\d{4}-\d{2}-\d{2}/.test(s || '')) return null; const [y, m, d] = s.slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); };
const TODAY = (() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); })();
const TODAY_S = ymd(TODAY);
const days = s => { const d = pd(s); return d ? Math.round((d - TODAY) / 864e5) : null; };
const fmt = s => { const d = pd(s); return d ? d.getDate() + ' ' + AY[d.getMonth()] + ' ' + d.getFullYear() : '—'; };
const left = n => n == null ? 'tarih belirsiz' : n < 0 ? 'kapandı' : n === 0 ? 'bugün son gün' : n === 1 ? 'yarın' : n + ' gün';

// ---------- durum (tarayıcıda)
let S = { fav: {}, rev: {}, hid: {}, notes: {}, blk: {}, lastCheck: null, prof: 'ibb' };
try { S = { ...S, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; S.blk = S.blk || {}; } catch (e) { }
const prevCheck = S.lastCheck;
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast('Tarayıcı kaydetmeye izin vermiyor'); } };
const toast = t => { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(e._t); e._t = setTimeout(() => e.classList.remove('on'), 2600); };
const isNew = it => !S.rev[it.id] && (!prevCheck || String(it.firstSeen || '') > prevCheck);
const blkKey = it => it.org || it.programme;

let ITEMS = [], META = null, ROWS = [], SEL = null, LIVE = [], PAGE = 'calls', VIEW = null, city = null;
$('#fProf').value = S.prof === 'all' ? 'all' : 'ibb';

// ---------- veri
async function loadData(bust) {
  const q = bust ? '?t=' + Date.now() : '';
  const [c, m] = await Promise.all([fetch('data/calls.json' + q).then(r => r.json()), fetch('data/meta.json' + q).then(r => r.json()).catch(() => null)]);
  const base = c.items || []; ITEMS = base.concat(LIVE.filter(l => !base.some(i => i.id === l.id))); META = m;
  const progs = [...new Set(ITEMS.map(i => i.programme).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'tr'));
  const cur = $('#fProg').value; $('#fProg').innerHTML = '<option value="">Tüm programlar</option>' + progs.map(p => `<option>${esc(p)}</option>`).join(''); $('#fProg').value = progs.includes(cur) ? cur : '';
  renderAll();
}

// ---------- editörün yorumu
const VERD = { aday: { t: 'Başvuru sahibi olun', latin: 'CANDIDATUS ESSE DEBET', c: 'v-aday' }, ortak: { t: 'Ortak olarak girin', latin: 'SOCIUS ESSE DEBET', c: 'v-ortak' }, hayir: { t: 'Başvurmayın', latin: 'NON APPLICARE DEBET', c: 'v-hayir' } };
function verdictOf(it) {
  const v = it.verdict; if (!v) return { v: 'ortak', why: ['Canlı taramada bulundu; editör değerlendirmesi sabahki taramayla gelecek.'], role: '', score: 0, live: true };
  const n = days(it.deadline);
  if (v.v === 'aday' && n != null && n < 21) return { ...v, v: 'ortak', why: [...v.why.filter(w => !w.startsWith('Sonuç')), `Sonuç: puan başvuru sahipliği için yeterli (${v.score > 0 ? '+' : ''}${v.score}) ama son tarihe ${n} gün var; koordinatörlük hazırlığına süre yetmez → ortak olarak girin.`], role: v.role || 'Uygulayıcı / pilot alan ortağı' };
  return v;
}
const VRANK = { aday: 0, ortak: 1, hayir: 2 };

// ---------- profil + filtre
function profileOk(it) {
  if ($('#fProf').value !== 'ibb') return true;
  if (it.regionOk === false) return false;
  if (it.fit === 'hayir') return false;
  return true;
}
function matchQ(it, q) {
  if (!q) return true;
  const h = [it.title, it.code, it.call, it.callTitle, it.programme, it.org, it.region, (it.tags || []).join(' '), it.summary].join(' ').toLocaleLowerCase('tr');
  return q.split(/\s+/).every(w => h.includes(w));
}
function callItems() {
  const q = $('#q').value.trim().toLocaleLowerCase('tr'), src = $('#fSrc').value, pr = $('#fProg').value;
  const lead = $('#fLead').checked, showNo = $('#fNo').checked, soon = $('#fSoon').checked, cas = $('#fCascade').checked, nontr = $('#fNonTR').checked, prize = $('#fPrize').checked, hid = $('#fHidden').checked;
  return ITEMS.filter(it => {
    if (it.deadline && it.deadline < TODAY_S) return false;
    const hidden = S.hid[it.id] || S.blk[blkKey(it)];
    if (hid ? !hidden : hidden) return false;
    if (!profileOk(it)) return false;
    if (src && it.src !== src) return false;
    if (pr && it.programme !== pr) return false;
    if (!nontr && it.tr === 'hayir') return false;
    if (!prize && it.prize) return false;
    if (!cas && it.kind === 'cascade') return false;
    if (!soon && it.status === 'forthcoming') return false;
    const vv = verdictOf(it).v;
    if (lead && vv !== 'aday') return false;
    if (!showNo && vv === 'hayir' && $('#fProf').value === 'ibb' && !(nontr && it.tr === 'hayir') && !(prize && it.prize) && !(cas && it.kind === 'cascade')) return false;
    if (S.rev[it.id] || S.fav[it.id]) return false;
    return matchQ(it, q);
  });
}
function favItems() {
  const q = $('#q').value.trim().toLocaleLowerCase('tr');
  return ITEMS.filter(it => S.fav[it.id] && (!it.deadline || it.deadline >= TODAY_S) && matchQ(it, q));
}
const visibleItems = () => PAGE === 'favs' ? favItems() : callItems();
const FITRANK = { evet: 0, ortak: 1, kontrol: 2, hayir: 3 };
function buildRows(items) {
  const group = PAGE === 'calls' && $('#fGroup').checked, map = new Map(), rows = [];
  for (const it of items) {
    if (group && it.src === 'eu' && it.kind === 'topic' && it.call) {
      if (!map.has(it.call)) { const g = { type: 'g', id: 'g:' + it.call, items: [] }; map.set(it.call, g); rows.push(g); }
      map.get(it.call).items.push(it);
    } else rows.push({ type: 'i', id: it.id, items: [it] });
  }
  for (const r of rows) {
    const its = r.items;
    if (r.type === 'g' && its.length === 1) { r.type = 'i'; r.id = its[0].id; }
    const a = its[0];
    r.title = r.type === 'g' ? (a.callTitle || a.call) : a.title;
    r.sub = r.type === 'g' ? `${a.programme} · ${a.call} · ${its.length} konu` : [a.org || a.source || a.programme, a.code || a.region].filter(Boolean).join(' · ');
    r.start = its.map(i => i.start).filter(Boolean).sort()[0] || null;
    r.deadline = its.map(i => i.deadline).filter(Boolean).sort()[0] || null;
    r.soon = its.every(i => i.status === 'forthcoming');
    r.rev = its.every(i => S.rev[i.id]);
    r.isNew = its.some(isNew);
    r.c = colOf(a);
    r.fit = its.map(i => i.fit || 'kontrol').sort((x, y) => FITRANK[x] - FITRANK[y])[0];
    r.v = its.map(i => verdictOf(i).v).sort((x, y) => VRANK[x] - VRANK[y])[0];
    r.firstSeen = its.map(i => i.firstSeen || '').sort().pop();
  }
  const s = $('#fSort').value;
  rows.sort(s === 'new' ? (a, b) => String(b.firstSeen).localeCompare(a.firstSeen) || cmpDl(a, b) : s === 'start' ? (a, b) => String(a.start || '').localeCompare(b.start || '') || cmpDl(a, b) : cmpDl);
  return rows;
}
const cmpDl = (a, b) => String(a.deadline || '9999').localeCompare(b.deadline || '9999') || a.title.localeCompare(b.title, 'tr');

// ---------- zaman çizelgesi
function renderTL() {
  const items = visibleItems(); ROWS = buildRows(items);
  const nNew = items.filter(isNew).length;
  $('#count').textContent = `${ROWS.length} satır · ${items.length} çağrı${nNew && PAGE === 'calls' ? ' · ' + nNew + ' yeni' : ''}`;
  const el = $('#tl');
  if (!ITEMS.length) { el.innerHTML = '<div class="tl-empty">HENÜZ VERİ YOK</div>'; return; }
  if (!ROWS.length) { el.innerHTML = PAGE === 'favs' ? '<div class="tl-empty">FAVORİ YOK · Çağrılar dükkânında bir çağrının ayrıntısında “☆ Favoriye ekle”ye basın.</div>' : '<div class="tl-empty">BU FİLTRELERE UYAN ÇAĞRI YOK</div>'; return; }
  const ws = new Date(TODAY); ws.setDate(ws.getDate() - 45);
  const dls = ROWS.map(r => r.deadline).filter(Boolean).sort();
  let we = pd(dls[Math.floor(dls.length * .9)] || '') || new Date(TODAY.getTime() + 180 * 864e5);
  const lo = new Date(TODAY.getTime() + 120 * 864e5), cap = new Date(TODAY); cap.setMonth(cap.getMonth() + 12);
  if (we < lo) we = lo; if (we > cap) we = cap; we = new Date(we.getTime() + 25 * 864e5);
  const narrow = innerWidth < 780; let mi = 0;
  const span = (we - ws) / 864e5; const pct = d => ((d - ws) / 864e5) / span * 100;
  let ticks = '', grid = '';
  for (let m = new Date(ws.getFullYear(), ws.getMonth() + 1, 1); m < we; m = new Date(m.getFullYear(), m.getMonth() + 1, 1)) {
    const p = pct(m).toFixed(3); if (!narrow || mi++ % 2 === 0) ticks += `<span class="tick" style="left:${p}%">${m.getMonth() === 0 ? AYK[0] + " '" + String(m.getFullYear()).slice(2) : AYK[m.getMonth()]}</span>`; grid += `<span class="grid-tick" style="left:${p}%"></span>`;
  }
  const tp = pct(TODAY).toFixed(3);
  let h = `<div class="axis"><div class="lab">${ROWS.length} SATIR</div><div class="track">${ticks}<span class="today" style="left:${tp}%"></span></div></div>`;
  h += ROWS.map(r => {
    const n = days(r.deadline); let bar;
    if (r.deadline) {
      const s = pd(r.start) || TODAY, e = pd(r.deadline); const sp = Math.min(97, Math.max(0, pct(s))), over = pct(e) > 100, ep = Math.min(100, pct(e) + .25);
      const w = Math.max(.4, ep - sp); let label = r.soon ? 'açılış ' + fmt(r.start).replace(/ \d{4}$/, '') : left(n); if (over) label += ' → ' + fmt(r.deadline);
      const inside = w > 9 || over;
      bar = `<span class="bar${r.soon ? ' soon' : ''}${pct(s) < 0 ? ' clipL' : ''}${n != null && n <= 7 ? ' urgent' : ''}" style="--c:${r.c};left:${sp.toFixed(3)}%;width:${w.toFixed(3)}%">${inside ? esc(label) : ''}</span>` + (inside ? '' : `<span class="bar-out" style="left:calc(${ep.toFixed(3)}% + 6px)">${esc(label)}</span>`);
    } else {
      const s = pd(r.start) || TODAY; const sp = Math.max(0, pct(s));
      bar = `<span class="nodate" style="--c:${r.c};left:${sp.toFixed(3)}%;width:6%"></span><span class="bar-out" style="left:calc(${(sp + 6).toFixed(3)}% + 6px)">tarih belirsiz</span>`;
    }
    return `<div class="tl-row${SEL === r.id ? ' sel' : ''}" role="listitem" tabindex="0" data-id="${esc(r.id)}">
      <div class="lab"><b title="${esc(r.title)}">${r.v === 'aday' ? '<span class="chip aday" title="Editör: başvuru sahibi olun">aday</span>' : ''}${r.isNew && PAGE === 'calls' ? '<span class="chip new">yeni</span>' : ''}${esc(r.title)}</b><span>${esc(r.sub)}</span></div>
      <div class="track">${grid}<span class="today" style="left:${tp}%"></span>${bar}</div></div>`;
  }).join('');
  el.innerHTML = h;
}
$('#tl').addEventListener('click', e => { const r = e.target.closest('.tl-row'); if (r) select(r.dataset.id); });
$('#tl').addEventListener('keydown', e => { if (e.key === 'Enter') { const r = e.target.closest('.tl-row'); if (r) select(r.dataset.id); } });
function renderLegend() {
  const L = [['Horizon', COL.HORIZON], ['Erasmus+', COL.ERASMUS], ['Dayanışma', COL.ESC], ['Dijital Avrupa', COL.DIGITAL], ['Kademeli fon', COL.CASCADE], ['Kalkınma ajansı', COL.KA], ['ab-ilan', COL.ABILAN], ['Diğer AB', '#9bb7ff']];
  $('#legend').innerHTML = L.map(([n, c]) => `<span style="color:${c}"><i style="background:${c}"></i><span style="color:var(--mute)">${n}</span></span>`).join('');
}

// ---------- detay
function findRow(id) { return ROWS.find(r => r.id === id) || (() => { const it = ITEMS.find(i => i.id === id); return it ? buildRows([it])[0] : null; })(); }
function select(id) {
  SEL = id; $$('.tl-row.sel').forEach(e => e.classList.remove('sel'));
  const row = document.querySelector(`.tl-row[data-id="${CSS.escape(id)}"]`); if (row) row.classList.add('sel');
  renderDetail();
  const d = $('#detail'); const rc = d.getBoundingClientRect(); if (rc.top > innerHeight - 80 || rc.top < 0) d.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
}
function renderDetail() {
  const d = $('#detail'); const r = SEL && findRow(SEL);
  if (!r) { d.className = 'panel accent detail empty'; d.textContent = PAGE === 'favs' ? 'Ayrıntı ve olası ortaklar için zaman çizelgesinden bir favori seçin.' : 'Ayrıntılarını görmek için zaman çizelgesinden bir çağrı seçin.'; return; }
  d.className = 'panel accent detail';
  const its = r.items, a = its[0], n = days(r.deadline), u = n != null && n <= 7 ? 'u7' : n != null && n <= 30 ? 'u30' : '';
  const allRev = its.every(i => S.rev[i.id]), allHid = its.every(i => S.hid[i.id]);
  const single = r.type === 'i'; const bk = blkKey(a);
  const tags = [...new Set(its.flatMap(i => i.tags || []))];
  const fit = FIT[single ? (a.fit || 'kontrol') : r.fit] || FIT.kontrol;
  const favOn = single && S.fav[a.id];
  let acts = single ? `<button class="btn${favOn ? ' fav-on' : ''}" data-act="fav">${favOn ? '★ Favoriden çıkar' : '☆ Favoriye ekle'}</button>` : '';
  if (PAGE === 'calls') acts += `<button class="btn${allRev ? ' on' : ''}" data-act="rev">${allRev ? '✓ İncelendi' : 'İncelendi say'}</button>
    <button class="btn" data-act="hid">${allHid ? 'Gizlemeyi kaldır' : 'Gizle'}</button>
    <button class="btn" data-act="blk" title="${esc(bk)}">${S.blk[bk] ? 'Bu kaynağı tekrar göster' : 'Bu kaynağı hiç gösterme'}</button>`;
  let h = `<div class="d-top"><h2>${esc(r.title)}</h2><div class="d-acts">${acts}</div></div>
    <div class="pills"><span class="pill ${fit[1]}">${fit[0]}</span><span class="pill">${esc(a.org || a.source || a.programme)}</span>${single && a.code ? `<span class="pill">${esc(a.code)}</span>` : ''}${!single ? `<span class="pill">${esc(a.call)}</span><span class="pill">${its.length} konu</span>` : ''}
    ${a.region ? `<span class="pill ${a.regionOk === false ? 'no' : ''}">Bölge: ${esc(a.region)}</span>` : ''}
    <span class="pill ${a.tr === 'hayir' ? 'no' : a.tr === 'evet' ? '' : 'warn'}">${esc(TRL[a.tr] || '')}</span>${r.soon ? '<span class="pill">Henüz açılmadı</span>' : ''}${tags.map(t => `<span class="pill">${esc(t)}</span>`).join('')}${a.live ? '<span class="pill warn">Canlı tarama – ayrıntı sabah gelir</span>' : ''}</div>
    ${single && a.fitWhy ? `<p class="fitwhy">${esc(a.fitWhy)}</p>` : ''}
    <div class="facts">
      <div><b>Kalan</b><span class="big ${u}">${esc(left(n))}</span></div>
      <div><b>Son başvuru</b>${esc(fmt(r.deadline))}${single && a.deadlines && a.deadlines.length > 1 ? `<div class="small muted">Diğer kesim tarihleri: ${a.deadlines.slice(1).map(fmt).map(esc).join(', ')}</div>` : ''}</div>
      <div><b>Açılış</b>${esc(fmt(r.start))}</div>
      ${single ? `<div><b>Bütçe</b>${esc(a.budget || '—')}</div><div><b>Eylem türü</b>${esc(a.action || '—')}</div>` : ''}
      ${single && a.src === 'eu' ? `<div><b>Ortak arama</b>${a.partnerSearch ? 'Portalda ortak arayanlar listesi açık' : '—'}</div>` : ''}
      <div><b>Radara giriş</b>${esc(fmt(a.firstSeen))}</div>
    </div>`;
  let A = '', B = '';
  if (single) {
    if (a.summary) A += `<p class="summary">${esc(a.summary)}</p>`;
    A += `<div class="links">${okUrl(a.url) ? `<a href="${esc(a.url)}" target="_blank" rel="noopener">${a.src === 'eu' ? 'Portalda aç ↗' : 'ab-ilan ilanını aç ↗'}</a>` : ''}${okUrl(a.official) ? `<a href="${esc(a.official)}" target="_blank" rel="noopener">Resmi kaynak ↗</a>` : ''}</div>`;
  } else {
    A += `<table class="topics"><thead><tr><th>Konu</th><th>Son tarih</th><th>Bütçe</th><th></th></tr></thead><tbody>${its.slice().sort((x, y) => String(x.deadline).localeCompare(y.deadline)).map(t => `<tr>
      <td class="t"><a href="${esc(okUrl(t.url))}" target="_blank" rel="noopener">${esc(t.title)}</a><div class="small muted">${esc(t.code)} · <b class="vt ${VERD[verdictOf(t).v].c}">${esc(VERD[verdictOf(t).v].t)}</b> · ${esc((FIT[t.fit] || FIT.kontrol)[0])}${(t.tags || []).length ? ' · ' + esc(t.tags.join(', ')) : ''}</div></td>
      <td class="n">${esc(fmt(t.deadline))}<div class="small muted">${esc(left(days(t.deadline)))}</div></td>
      <td class="small">${esc(t.budget || '—')}</td>
      <td class="n"><button class="btn" data-fav="${esc(t.id)}" title="Favoriye ekle">${S.fav[t.id] ? '★' : '☆'}</button> <button class="btn" data-sel="${esc(t.id)}">Ayrıntı</button></td></tr>`).join('')}</tbody></table>`;
  }
  A += `<div class="notes" style="margin-top:12px"><label for="note">Notlarım (bu tarayıcıda saklanır)</label><textarea id="note" placeholder="Olası ortaklar, ilgili daire başkanlığı, fikirler…">${esc(S.notes[r.id] || '')}</textarea></div>`;
  if (single) {
    if ((a.brief || []).length) B += `<div class="box"><h4>Kısa bilgi</h4><ul>${a.brief.map(l => { const k = l.indexOf(':'); return k > 0 && k < 22 ? `<li><b>${esc(l.slice(0, k))}:</b>${esc(l.slice(k + 1))}</li>` : `<li>${esc(l)}</li>`; }).join('')}</ul></div>`;
    const vd = verdictOf(a), V = VERD[vd.v];
    B += `<div class="box editor ${V.c}"><h4>Editörün yorumu</h4>
      <button class="verdict" data-latin="${V.latin}" title="Kararı göster">${esc(V.t)} ▸</button>
      ${vd.role ? `<p class="role"><b>Önerilen rol:</b> ${esc(vd.role)}</p>` : ''}
      <ul>${(vd.why || []).map(w => `<li>${esc(w)}</li>`).join('')}</ul>
      <p class="small muted">Yapay zekâ kullanılmadan, anahtar kelime ve kurallarla otomatik üretilmiştir. Son kararı çağrı belgesini okuyarak verin.</p></div>`;
  } else {
    const cnt = { aday: 0, ortak: 0, hayir: 0 }; its.forEach(t => cnt[verdictOf(t).v]++); const best = VERD[r.v];
    B += `<div class="box editor ${best.c}"><h4>Editörün yorumu</h4><button class="verdict" data-latin="${best.latin}">${esc(best.t)} ▸</button>
      <p class="small">Bu çağrıdaki ${its.length} konunun ${cnt.aday}'inde başvuru sahibi, ${cnt.ortak}'inde ortaklık öneriliyor${cnt.hayir ? `, ${cnt.hayir}'i uygun görünmüyor` : ''}. Ayrıntı için konulardan birinin “Ayrıntı” düğmesine basın.</p></div>`;
  }
  const isH = single && a.src === 'eu' && a.prog === 'HORIZON';
  if (PAGE === 'favs') {
    let side;
    if (isH) side = '<p class="muted small">Olası ortaklar yükleniyor…</p>';
    else side = `<p class="muted small">Olası ortak listesi yalnızca Horizon çağrılarında otomatik doluyor (CORDIS verisi). Bu çağrı için ortakları elle araştırın.</p>${single && a.src === 'eu' && okUrl(a.url) ? `<p><a href="${esc(a.url)}" target="_blank" rel="noopener">Portalda ortak arayanlar ↗</a></p>` : ''}`;
    h += `<div class="d-grid with-side"><div>${A}${B}</div><aside class="side" aria-label="Olası ortaklar"><h3>Olası ortaklar</h3><div id="pside">${side}</div></aside></div>`;
  } else {
    h += `<div class="d-grid"><div>${A}</div><div>${B}</div></div>`;
  }
  d.innerHTML = h;
  if (PAGE === 'favs' && isH) { const want = SEL; loadPartners().then(P => { if (SEL !== want) return; const el = $('#pside'); if (el) el.innerHTML = partnersHtml(a, P); }).catch(() => { const el = $('#pside'); if (el) el.innerHTML = '<p class="muted small">Ortak verisi yüklenemedi.</p>'; }); }
}

// ---------- olası ortaklar (CORDIS)
let PARTNERS = null;
function loadPartners() { if (!PARTNERS) PARTNERS = fetch('data/partners.json').then(r => { if (!r.ok) throw 0; return r.json(); }).catch(e => { PARTNERS = null; throw e; }); return PARTNERS; }
const OTYPE = { PUB: 'Kamu', HES: 'Üniversite', REC: 'Araştırma', PRC: 'Şirket', OTH: 'Diğer' };
const nice = n => { n = String(n || '').trim(); if (n !== n.toUpperCase()) return n; return n.split(/\s+/).map(w => w.length <= 3 ? w : w[0] + w.slice(1).toLocaleLowerCase('en')).join(' '); };
function orgLi(o, extra) {
  return `<li><b>${esc(nice(o.name))}</b>${o.izmir ? ' <span class="izm">İZMİR</span>' : ''}<span class="small muted"> · ${esc([o.city, o.country].filter(Boolean).join(', '))} · ${esc(OTYPE[o.type] || o.type || '')}${o.n > 1 ? ' · ' + o.n + ' benzer proje' : ''}${extra ? ' · ' + esc(extra) : ''}</span></li>`;
}
function partnersHtml(a, P) {
  const x = P.items && P.items[a.id];
  if (!x || !(x.projects || []).length) return '<p class="muted small">CORDIS\'te bu konuya yeterince benzeyen geçmiş proje bulunamadı.</p>';
  const sec = (t, arr, f) => arr && arr.length ? `<div class="psec"><h4>${t}</h4><ul>${arr.map(f).join('')}</ul></div>` : '';
  let h = sec('Benzer geçmiş projeler', x.projects, p => `<li><a href="https://cordis.europa.eu/project/id/${encodeURIComponent(p.id)}" target="_blank" rel="noopener"><b>${esc(p.acr)}</b></a> <span class="small">${esc(nice(p.title))}</span><span class="small muted"> · ${esc(p.start || '')} · ${esc(p.topic || '')}</span></li>`);
  h += sec('İzmir ve Türkiye’den', x.tr, o => orgLi(o));
  h += sec('İBB’nin eski ortakları (bu alanda deneyimli)', x.ibb, o => orgLi(o, (o.with || []).length ? 'İBB ile: ' + o.with.join(', ') : ''));
  h += sec('Diğer ülkelerden kamu kurumları', x.pub, o => orgLi(o));
  h += sec('Bu alanda sık koordinatörler', x.coord, o => orgLi(o));
  h += `<p>${okUrl(a.url) ? `<a href="${esc(a.url)}" target="_blank" rel="noopener">Portalda ortak arayanlar ↗</a>` : ''}</p>`;
  h += `<p class="small muted">Kaynak: CORDIS Horizon Europe açık verisi${P.cordisDate ? ' (' + esc(fmt(P.cordisDate)) + ')' : ''}. Liste, bu konuya metin olarak en çok benzeyen geçmiş projelerde yer alan kurumlardan oluşur; bu çağrıya başvuracakları anlamına gelmez.</p>`;
  return h;
}
$('#detail').addEventListener('click', e => {
  const r = SEL && findRow(SEL); if (!r) return;
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.latin) { novus(b.dataset.latin, b); return; }
  if (b.dataset.fav) { toggleFav(ITEMS.find(i => i.id === b.dataset.fav)); renderDetail(); return; }
  if (b.dataset.sel) { select(b.dataset.sel); return; }
  const act = b.dataset.act, its = r.items;
  if (act === 'fav') toggleFav(its[0]);
  if (act === 'rev') { const on = !its.every(i => S.rev[i.id]); its.forEach(i => { if (on) S.rev[i.id] = 1; else delete S.rev[i.id]; }); save(); toast(on ? 'İncelediklerim kutusuna taşındı' : 'Zaman çizelgesine geri döndü'); }
  if (act === 'hid') { const on = !its.every(i => S.hid[i.id]); its.forEach(i => { if (on) S.hid[i.id] = 1; else delete S.hid[i.id]; }); save(); toast(on ? 'Gizlendi — "Gizlediklerim" filtresinden geri alabilirsiniz' : 'Tekrar görünür'); if (on) SEL = null; }
  if (act === 'blk') { const k = blkKey(its[0]); if (S.blk[k]) { delete S.blk[k]; toast(k + ' tekrar gösteriliyor'); } else { S.blk[k] = 1; SEL = null; toast(k + ' artık gösterilmeyecek — "Gizlediklerim"den geri alabilirsiniz'); } save(); }
  renderAll();
});
let noteT; $('#detail').addEventListener('input', e => { if (e.target.id !== 'note') return; clearTimeout(noteT); const id = SEL; noteT = setTimeout(() => { const v = e.target.value.trim(); if (v) S.notes[id] = v; else delete S.notes[id]; save(); }, 500); });

// ---------- favoriler
function toggleFav(it) {
  if (!it) return;
  if (S.fav[it.id]) { delete S.fav[it.id]; toast(PAGE === 'favs' ? 'Favorilerden çıkarıldı — Çağrılar dükkânına geri döndü' : 'Favorilerden çıkarıldı'); if (PAGE === 'favs') SEL = null; }
  else { S.fav[it.id] = { id: it.id, title: it.title, programme: it.org || it.programme, code: it.code, deadline: it.deadline, url: it.url, prog: it.prog, tr: it.tr, added: TODAY_S }; toast('★ Favoriler dükkânına taşındı'); }
  save(); renderAll();
}
function renderClosed() {
  const list = Object.values(S.fav).filter(x => { const live = ITEMS.find(i => i.id === x.id); const dl = live ? live.deadline : x.deadline; return !live || (dl && dl < TODAY_S); });
  $('#closedSec').hidden = !list.length;
  $('#closed').innerHTML = list.map(x => `<div><b>${esc(x.title)}</b><span class="small muted">${esc([x.programme, x.code].filter(Boolean).join(' · '))} · kapandı ${esc(fmt(x.deadline))}</span>
    ${S.notes[x.id] ? `<div class="small">${esc(S.notes[x.id].slice(0, 140))}</div>` : ''}
    <div class="row">${okUrl(x.url) ? `<a class="btn" style="display:inline-flex;align-items:center;text-decoration:none" href="${esc(x.url)}" target="_blank" rel="noopener">Aç ↗</a>` : ''}<button class="btn" data-unfav="${esc(x.id)}">Kaldır</button></div></div>`).join('');
}
$('#closed').addEventListener('click', e => { const u = e.target.closest('[data-unfav]'); if (u) { delete S.fav[u.dataset.unfav]; save(); renderAll(); } });

// ---------- üst bilgi
function openCalls() { return ITEMS.filter(i => (!i.deadline || i.deadline >= TODAY_S) && profileOk(i) && !S.hid[i.id] && !S.blk[blkKey(i)] && i.tr !== 'hayir' && i.kind !== 'cascade' && verdictOf(i).v !== 'hayir'); }
function renderHead() {
  const gen = META && META.lastRun ? new Date(META.lastRun) : null;
  const vis = openCalls();
  const nNew = vis.filter(isNew).length;
  const nFav = Object.keys(S.fav).filter(id => { const it = ITEMS.find(i => i.id === id); return it && (!it.deadline || it.deadline >= TODAY_S); }).length;
  const pf = $('#fProf').value === 'ibb' ? 'İBB profili' : 'Tüm kurumlar';
  const when = gen ? gen.toLocaleString('tr-TR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : '';
  $('#sub').textContent = `${pf} · ${vis.length} açık çağrı${nNew ? ' · ' + nNew + ' yeni' : ''}${when ? ' · son tarama ' + when : ''}`;
  $('#hstat').textContent = ITEMS.length ? `${vis.length} açık çağrı · ${nFav} favori${when ? ' · son tarama ' + when : ''}` : '';
  const b = $('#newBadge'); b.hidden = !nNew; b.textContent = nNew > 99 ? '99+' : nNew + ' yeni';
  $('#nCalls').textContent = vis.length; $('#nFavs').textContent = nFav;
  const er = META && META.errors && Object.keys(META.errors).length ? ' · Hata: ' + Object.keys(META.errors).join(', ') : '';
  $('#runInfo').textContent = META ? `Son tarama: ${gen ? gen.toLocaleString('tr-TR') : '—'}${er}` : '';
  if (city) {
    const soon = vis.filter(i => i.deadline && i.status !== 'forthcoming').sort((a, b) => a.deadline.localeCompare(b.deadline)).slice(0, 8);
    const ticker = soon.map(i => `◆ ${left(days(i.deadline)).toLocaleUpperCase('tr')} · ${i.title.length > 54 ? i.title.slice(0, 52) + '…' : i.title}`).join('   ') + '   ';
    city.setInfo({ calls: vis.length, nNew, favs: nFav, ticker });
  }
}
function revItems() { return ITEMS.filter(i => S.rev[i.id] && (!i.deadline || i.deadline >= TODAY_S)).sort((a, b) => String(a.deadline || '9999').localeCompare(b.deadline || '9999')); }
let revOpen = false;
function revLine(i) { const n = days(i.deadline); return `${(i.deadline || '----------')} · ${left(n).padEnd(9)} · ${i.title}`; }
function renderReviewed(anim) {
  const list = revItems(); $('#revCount').textContent = '[' + list.length + ']';
  const t = $('#revTerm'); t.hidden = !revOpen; $('#revToggle').setAttribute('aria-expanded', revOpen);
  if (!revOpen) return;
  if (!list.length) { t.innerHTML = '<p class="rl">&gt; Kayıt yok. Bir çağrıda “İncelendi say”a bastığınızda buraya düşer.</p>'; return; }
  t.innerHTML = list.map((i, k) => `<div class="rl" data-k="${k}"><span class="rt" data-full="${esc(revLine(i))}">${esc(revLine(i))}</span><span class="ra"><button data-ropen="${esc(i.id)}">[AÇ]</button><button data-rback="${esc(i.id)}">[GERİ AL]</button></span></div>`).join('');
  if (anim && !reduced) {
    t.querySelectorAll('.rt').forEach((el, k) => {
      const full = el.dataset.full; let step = 0; const total = 10;
      const go = () => { step++; const keep = Math.floor(full.length * step / total); el.textContent = full.slice(0, keep) + Array.from(full.slice(keep), c => c === ' ' ? ' ' : rg()).join(''); if (step < total) setTimeout(go, 28); };
      el.textContent = Array.from(full, c => c === ' ' ? ' ' : rg()).join(''); setTimeout(go, 60 + k * 70);
    });
  }
}
$('#revToggle').onclick = () => { revOpen = !revOpen; renderReviewed(true); };
$('#revTerm').addEventListener('click', e => {
  const o = e.target.closest('[data-ropen]'); if (o) { select(o.dataset.ropen); return; }
  const b = e.target.closest('[data-rback]'); if (b) { delete S.rev[b.dataset.rback]; save(); toast('Zaman çizelgesine geri döndü'); renderAll(); }
});
function renderAll() { renderHead(); if (VIEW === 'calls' || VIEW === 'favs') { renderTL(); renderDetail(); renderReviewed(false); renderClosed(); } }
['#q', '#fSrc', '#fProg', '#fSort', '#fGroup', '#fLead', '#fNo', '#fSoon', '#fCascade', '#fNonTR', '#fPrize', '#fHidden'].forEach(s => $(s).addEventListener('input', renderTL));
$('#fProf').addEventListener('input', () => { S.prof = $('#fProf').value; save(); renderAll(); });
$('#moreBtn').onclick = () => { const o = $('#moreIn').classList.toggle('open'); $('#moreBtn').setAttribute('aria-expanded', o); $('#moreBtn').textContent = o ? 'Filtreler ▴' : 'Filtreler ▾'; };

// ---------- yedek
$('#bkBtn').onclick = () => { $('#bkTxt').value = JSON.stringify(S); $('#bk').showModal(); };
$('#bkClose').onclick = () => $('#bk').close();
$('#bkCopy').onclick = async () => { try { await navigator.clipboard.writeText($('#bkTxt').value); toast('Kopyalandı'); } catch (e) { $('#bkTxt').select(); toast('Seçildi, Ctrl+C ile kopyalayın'); } };
$('#bkLoad').onclick = () => { try { const o = JSON.parse($('#bkTxt').value); if (typeof o !== 'object' || !o) throw 0; S = { fav: {}, rev: {}, hid: {}, notes: {}, blk: {}, lastCheck: null, prof: 'ibb', ...o }; save(); $('#bk').close(); renderAll(); toast('Geri yüklendi'); } catch (e) { toast('Metin okunamadı'); } };

// ---------- tarama (fener)
async function sediaLive() {
  const fd = () => {
    const f = new FormData();
    f.append('query', new Blob([JSON.stringify({ bool: { must: [{ terms: { type: ['1'] } }, { terms: { status: ['31094501', '31094502'] } }] } })], { type: 'application/json' }));
    f.append('languages', new Blob([JSON.stringify(['en'])], { type: 'application/json' }));
    f.append('sort', new Blob([JSON.stringify({ order: 'ASC', field: 'deadlineDate' })], { type: 'application/json' })); return f;
  };
  const j1 = await fetch(SEDIA + '1', { method: 'POST', body: fd() }).then(r => r.json());
  const total = j1.totalResults || 0, pages = Math.min(20, Math.ceil(total / 100));
  const rest = await Promise.all(Array.from({ length: Math.max(0, pages - 1) }, (_, i) => fetch(SEDIA + (i + 2), { method: 'POST', body: fd() }).then(r => r.json()).catch(() => ({ results: [] }))));
  return { total, all: [j1, ...rest].flatMap(j => j.results || []) };
}
const PROG_TR = { HORIZON: 'evet', ERC: 'evet', ERASMUS: 'evet', ESC: 'evet', DIGITAL: 'evet', UCPM: 'evet', SMP: 'kismen', NDICI: 'kismen' };
async function scan() {
  const out = { total: 0, liveNew: 0, euOk: true, fresh: 0 };
  try {
    const known = new Set(ITEMS.map(i => i.id)); const r = await sediaLive(); out.total = r.total;
    for (const x of r.all) {
      const md = x.metadata || {}; const id = (md.identifier || [])[0]; if (!id) continue;
      const key = 'eu:' + id; if (known.has(key)) continue;
      const dls = (md.deadlineDate || []).map(d => d.slice(0, 10)).filter(d => d >= TODAY_S).sort(); if (!dls.length) continue;
      if (/^ERC-/.test(id) || /MSCA-\d{4}-PF/.test(id)) continue;
      const pre = id.split('-')[0].toUpperCase(); const st = (md.startDate || [''])[0].slice(0, 10) || null;
      LIVE.push({
        id: key, src: 'eu', kind: 'topic', live: true, title: (md.title || [id])[0], code: id, call: (md.callIdentifier || [''])[0] || '', callTitle: '', programme: pre, prog: pre,
        start: st, deadline: dls[0], deadlines: dls, status: (md.status || [])[0] === '31094501' || (st && st > TODAY_S) ? 'forthcoming' : 'open', action: (md.typesOfAction || []).join(' / '),
        url: 'https://ec.europa.eu/info/funding-tenders/opportunities/portal/screen/opportunities/topic-details/' + id.toLowerCase(),
        tr: PROG_TR[pre] || 'hayir', prize: /prize/i.test((md.typesOfAction || []).join(' ')), tags: ['Canlı'], summary: '', budget: '', partnerSearch: false,
        fit: /EIC.*ACCELERATOR/.test(id) ? 'hayir' : 'kontrol', fitWhy: 'Canlı taramada bulundu; uygunluk ayrıntısı sabahki taramayla gelecek', regionOk: true, firstSeen: TODAY_S
      });
      known.add(key); out.liveNew++;
    }
  } catch (e) { out.euOk = false; }
  try { await loadData(true); } catch (e) { }
  const prevPage = PAGE; PAGE = 'calls'; out.fresh = callItems().filter(isNew).length; PAGE = prevPage;
  S.lastCheck = META && META.lastRun ? ymd(new Date(META.lastRun)) : TODAY_S; save();
  return out;
}
let sigBusy = false;
async function fire() {
  if (sigBusy) return; sigBusy = true;
  const btn = $('#signal'); btn.disabled = true; btn.classList.add('firing');
  const job = scan();
  if (city && VIEW === 'home' && !reduced) await city.signal(); else await sleep(900);
  const res = await job;
  btn.classList.remove('firing'); btn.disabled = false; sigBusy = false;
  await showScan(res);
}
async function typeLine(t, cls) {
  const p = document.createElement('p'); if (cls) p.className = cls; $('#scanLines').appendChild(p);
  if (reduced) { p.textContent = t; return; }
  for (let i = 0; i <= t.length; i += 2) { p.textContent = t.slice(0, i) + (i < t.length ? '█' : ''); await sleep(9); }
  p.textContent = t;
}
let scanFresh = 0;
async function showScan(r) {
  $('#scanLines').innerHTML = ''; $('#scanActs').classList.remove('show'); $('#scan').classList.add('on'); scanFresh = r.fresh;
  await typeLine(r.euOk ? `> Brüksel hattı açık · ${r.total.toLocaleString('tr-TR')} kayıt tarandı.` : '> UYARI: Brüksel hattı yanıt vermedi; son kayıtlı veri kullanılıyor.');
  await typeLine('> ab-ilan arşivi ve sabah taraması senkronize edildi.');
  await typeLine($('#fProf').value === 'ibb' ? '> Profil İzmir Büyükşehir Belediyesi · uygun olmayanlar ayıklandı.' : '> Profil: tüm kurumlar.');
  await typeLine(r.fresh ? `SONUÇ: ${r.fresh} YENİ ÇAĞRI` : 'SONUÇ: YENİ ÇAĞRI YOK · ŞEHİR SAKİN', 'res');
  if (r.liveNew) await typeLine(`> ${r.liveNew} tanesi sabahki taramadan sonra açıldı; ayrıntıları yarın sabah gelecek.`);
  $('#scanActs').classList.add('show'); $('#scanGo').focus();
}
$('#scanClose').onclick = () => $('#scan').classList.remove('on');
$('#scanGo').onclick = () => { $('#scan').classList.remove('on'); if (scanFresh) $('#fSort').value = 'new'; nav('cagrilar'); };
$('#signal').onclick = fire;
$('#signal').addEventListener('mouseenter', () => city && city.lensHover(true));
$('#signal').addEventListener('mouseleave', () => city && city.lensHover(false));

// ---------- ENTER tabelası: düzensiz yanıp sönme
(function flicker() {
  const sign = $('#enter'), L = [...sign.querySelectorAll('span')];
  if (reduced) return;
  const tick = () => {
    if (city) return;   // 3B modda tabela şehirde, titreme orada
    const r = Math.random();
    if (r < .1) { sign.classList.add('off'); setTimeout(() => sign.classList.remove('off'), 50 + Math.random() * 180); }
    else if (r < .22) { let k = 0; const n = 3 + Math.floor(Math.random() * 5); const b = () => { sign.classList.toggle('off'); if (++k < n * 2) setTimeout(b, 30 + Math.random() * 70); else sign.classList.remove('off'); }; b(); }
    else if (r < .45) { const s = L[Math.floor(Math.random() * L.length)]; s.classList.add('dim'); setTimeout(() => s.classList.remove('dim'), 80 + Math.random() * 1100); }
    setTimeout(tick, 120 + Math.random() * (Math.random() < .3 ? 3200 : 1100));
  };
  setTimeout(tick, 600);
})();
$('#enter').onclick = () => nav('sokak');
$('#enter').addEventListener('mouseenter', () => city && city.enterHover(true)); $('#enter').addEventListener('focus', () => city && city.enterHover(true));
$('#enter').addEventListener('mouseleave', () => city && city.enterHover(false)); $('#enter').addEventListener('blur', () => city && city.enterHover(false));

// ---------- NOVUS ORDO SECLORUM (imza + karar ekranı)
const glyphs = 'アカサタナハマヤラワ0123456789€ŞĞÜÇÖİABCDEFGHIJKLMNOPRSTUVYZ';
const rg = () => glyphs[Math.floor(Math.random() * glyphs.length)];
const nv = $('#nv'), nc = $('#nvc'), nvText = $('#nvText'), nvBack = $('#nvBack'); let nraf = 0, nvTimers = [];
let MOTTO = 'NOVUS ORDO SECLORUM', nvReturn = null;
function novus(text, from) {
  MOTTO = typeof text === 'string' ? text : 'NOVUS ORDO SECLORUM'; nvReturn = from || null;
  nv.classList.add('on'); nvText.textContent = ''; nvBack.classList.remove('show');
  const ctx = nc.getContext('2d'); const W = nc.width = innerWidth, H = nc.height = innerHeight, fs = 20, cols = Math.ceil(W / fs), rows = Math.ceil(H / fs);
  const grid = Array.from({ length: cols }, () => []);
  const head = Array.from({ length: cols }, () => -Math.floor(Math.random() * rows));
  const t0 = performance.now(), stopSpan = 2200;
  const stopAt = [...Array(cols).keys()].map(i => t0 + 600 + (i / cols) * stopSpan + Math.random() * 300);
  let last = 0, allStopped = false;
  const step = now => {
    if (now - last > 55) {
      last = now;
      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H); ctx.font = fs + 'px VT323, monospace';
      let stopped = 0;
      for (let i = 0; i < cols; i++) {
        const moving = now < stopAt[i]; if (!moving) stopped++;
        if (moving) { head[i]++; if (head[i] >= 0 && head[i] < rows) grid[i][head[i]] = rg(); if (head[i] > rows + 18) head[i] = -Math.floor(Math.random() * 10); }
        for (let r = 0; r < rows; r++) {
          const ch = grid[i][r]; if (!ch) continue;
          const d = head[i] - r; let a;
          if (moving) { if (d < 0 || d > 22) continue; a = d === 0 ? 1 : Math.max(.08, 1 - d / 22); } else { a = d >= 0 && d <= 22 ? Math.max(.18, .75 - d / 30) : .12; }
          ctx.fillStyle = moving && d === 0 ? `rgba(220,255,230,${a})` : `rgba(34,255,102,${a})`; ctx.fillText(ch, i * fs, r * fs + fs);
        }
      }
      if (stopped === cols && !allStopped) { allStopped = true; decode(); }
    }
    nraf = requestAnimationFrame(step);
  };
  if (reduced) { nvText.textContent = MOTTO; nvBack.classList.add('show'); return; }
  nraf = requestAnimationFrame(step);
}
function decode() {
  let k = 0; const n = MOTTO.length;
  const tick = () => {
    k++; let s = ''; for (let i = 0; i < n; i++) { const ch = MOTTO[i]; s += ch === ' ' ? ' ' : (i < k / 2 ? ch : rg()); } nvText.textContent = s;
    if (k / 2 < n) nvTimers.push(setTimeout(tick, 40)); else { nvText.textContent = MOTTO; nvTimers.push(setTimeout(() => nvBack.classList.add('show'), 500)); }
  };
  tick();
}
function closeNv() { nv.classList.remove('on'); cancelAnimationFrame(nraf); nvTimers.forEach(clearTimeout); nvTimers = []; if (nvReturn) nvReturn.focus(); }
$$('[data-sig]').forEach(b => b.onclick = () => novus('NOVUS ORDO SECLORUM', b));
nvBack.onclick = closeNv;
addEventListener('keydown', e => { if (e.key !== 'Escape') return; if (nv.classList.contains('on')) closeNv(); else if ($('#scan').classList.contains('on')) $('#scan').classList.remove('on'); });

// ---------- yönlendirme: şehir → cadde → dükkân
const ROUTE = { '': 'home', sokak: 'street', cagrilar: 'calls', favoriler: 'favs' };
const HASH = { home: '', street: 'sokak', calls: 'cagrilar', favs: 'favoriler' };
const fromHash = () => ROUTE[location.hash.replace(/^#\/?/, '')] || 'home';
function nav(h) { const want = '#/' + h; if (location.hash === want || (!h && (location.hash === '' || location.hash === '#/'))) go(ROUTE[h] || 'home'); else location.hash = want; }
document.addEventListener('click', e => { const b = e.target.closest('[data-go]'); if (b && !b.closest('#detail')) { e.preventDefault(); nav(b.dataset.go); } });
addEventListener('hashchange', () => go(fromHash()));
const veil = on => new Promise(r => { $('#veil').classList.toggle('on', on); setTimeout(r, reduced ? 0 : 360); });
const modeOf = v => v === 'home' ? 'home' : v === 'street' ? 'street' : 'map';
function show(v) {
  VIEW = v;
  $('#vHome').classList.toggle('on', v === 'home');
  $('#vStreet').classList.toggle('on', v === 'street');
  const pg = v === 'calls' || v === 'favs'; $('#vPage').classList.toggle('on', pg);
  document.documentElement.classList.toggle('page-on', pg);
  if (pg) {
    if (PAGE !== v) SEL = null; PAGE = v; $('#vPage').dataset.page = v;
    $('#pgTitle').textContent = v === 'calls' ? 'ÇAĞRILAR' : 'FAVORİLER';
    $('#pgLead').textContent = v === 'calls' ? 'AB, Türkiye ve elçilik hibe çağrıları; İzmir Büyükşehir Belediyesi profiline göre süzülür. Favoriye aldığınız çağrı Favoriler dükkânına taşınır.' : 'Seçtiğiniz çağrılar ve her biri için olası ortaklar (Horizon çağrılarında CORDIS verisinden).';
    $('#tlTitle').textContent = v === 'calls' ? 'Açık ve yaklaşan çağrılar' : 'Favori çağrılarınız';
    $$('.pnav button').forEach(b => b.classList.toggle('on', b.dataset.go === HASH[v]));
    document.title = (v === 'calls' ? 'Çağrılar' : 'Favoriler') + ' · Hibe Radarı';
    renderAll(); scrollTo(0, 0);
  } else document.title = 'Hibe Radarı';
}
let busy = false, pending = null;
async function go(to) {
  if (busy) { pending = to; return; }
  if (to === VIEW) return;
  busy = true;
  const from = VIEW;
  try {
    if (!from || !city) { if (city) await city.setMode(modeOf(to), { instant: true }); show(to); }
    else if (from === 'home' && to === 'street') { $('#vHome').classList.remove('on'); await city.setMode('street', { path: 'dive', dur: 3.6 }); show('street'); }
    else if (from === 'street' && to === 'home') { $('#vStreet').classList.remove('on'); await city.setMode('home', { path: 'rise', dur: 2.8 }); show('home'); }
    else if (from === 'street' && (to === 'calls' || to === 'favs')) { $('#vStreet').classList.remove('on'); await city.setMode('street', { path: to === 'calls' ? 'shopL' : 'shopR', dur: 1.1 }); await veil(true); await city.setMode('map', { instant: true }); show(to); await veil(false); }
    else if ((from === 'calls' || from === 'favs') && (to === 'calls' || to === 'favs')) { await veil(true); show(to); await veil(false); }
    else { await veil(true); await city.setMode(modeOf(to), { instant: true }); show(to); await veil(false); }
  } finally {
    busy = false;
    if (pending && pending !== VIEW) { const p = pending; pending = null; go(p); } else pending = null;
  }
}

// ---------- cadde: dükkân sıcak noktaları
function placeHot() {
  if (!city) return;
  if (VIEW === 'home') {
    const r = city.screenRect('enter'), el = $('#enter');
    if (r && r.on) { const p = 14; el.style.left = (r.x - p) + 'px'; el.style.top = (r.y - p) + 'px'; el.style.width = (r.w + 2 * p) + 'px'; el.style.height = (r.h + 2 * p) + 'px'; }
    return;
  }
  if (VIEW !== 'street') return;
  for (const [id, key] of [['#hotCalls', 'calls'], ['#hotFavs', 'favs']]) {
    const r = city.screenRect(key), el = $(id); if (!r || !r.on) { el.style.display = 'none'; continue; }
    el.style.display = ''; el.style.left = r.x + 'px'; el.style.top = r.y + 'px'; el.style.width = r.w + 'px'; el.style.height = r.h + 'px';
  }
}
for (const [id, key] of [['#hotCalls', 'calls'], ['#hotFavs', 'favs']]) {
  const el = $(id);
  el.addEventListener('mouseenter', () => city && city.hover(key)); el.addEventListener('focus', () => city && city.hover(key));
  el.addEventListener('mouseleave', () => city && city.hover(null)); el.addEventListener('blur', () => city && city.hover(null));
}

// ---------- başlat
let rzT; addEventListener('resize', () => { clearTimeout(rzT); rzT = setTimeout(() => { if (VIEW === 'calls' || VIEW === 'favs') renderTL(); }, 200); });
renderLegend();
async function boot() {
  const dataP = loadData(false).catch(() => { $('#tl').innerHTML = '<div class="tl-empty">VERİ DOSYASI YÜKLENEMEDİ · SAYFAYI YENİLEYİN</div>'; });
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) throw new Error('webgl2 yok');
    await Promise.race([Promise.all([document.fonts.load('700 40px "Chakra Petch"'), document.fonts.load('600 40px "Chakra Petch"'), document.fonts.load('800 40px "Big Shoulders Display"'), document.fonts.load('700 40px "Big Shoulders Display"'), document.fonts.load('600 40px "Inter"'), document.fonts.load('900 40px "Orbitron"')]), sleep(2500)]);
    const { createCity } = await import('./city.min.js?v=' + VER);
    city = await createCity($('#city'), { debug: /[?&]debug/.test(location.search) });
    city.onFrame(placeHot);
    window.__city = city;
  } catch (e) {
    console.warn('3B şehir açılamadı, düz görünüm kullanılıyor:', e);
    document.documentElement.classList.add('no3d'); city = null;
  }
  await go(fromHash());
  await dataP; renderHead();
}
boot();
