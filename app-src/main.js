// Hibe Radarı – kontrol paneli. Derleme: sh app-src/build.sh → docs/js/app.js
import { createClient } from '@supabase/supabase-js';

const SB_URL = 'https://mflnnubafrqiiwyrazom.supabase.co';
const SB_KEY = 'sb_publishable_MmddnQH4xlFoiqVL-0j5jA_J-JSJh3j';
const sb = createClient(SB_URL, SB_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: 'hr-auth' } });

// ---------------------------------------------------------------- yardımcılar
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const okUrl = u => /^https:\/\//i.test(String(u || '')) ? String(u) : '';
const AY = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const AYK = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
const GUN = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];
const pad = n => String(n).padStart(2, '0');
const ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const pd = s => { if (!/^\d{4}-\d{2}-\d{2}/.test(s || '')) return null; const [y, m, d] = s.slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); };
const TODAY = (() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); })();
const TODAY_S = ymd(TODAY);
const days = s => { const d = pd(s); return d ? Math.round((d - TODAY) / 864e5) : null; };
const fmt = s => { const d = pd(s); return d ? d.getDate() + ' ' + AY[d.getMonth()] + ' ' + d.getFullYear() : '—'; };
const fmtS = s => { const d = pd(s); return d ? d.getDate() + ' ' + AYK[d.getMonth()] : '—'; };
const left = n => n == null ? 'tarih yok' : n < 0 ? 'kapandı' : n === 0 ? 'bugün' : n === 1 ? 'yarın' : n + ' gün';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const toast = (t, bad) => { const e = $('#toast'); e.textContent = t; e.classList.toggle('bad', !!bad); e.classList.add('on'); clearTimeout(e._t); e._t = setTimeout(() => e.classList.remove('on'), 2800); };

// ---------------------------------------------------------------- sabitler
const COL = { HORIZON: '#12805c', ERC: '#12805c', ERASMUS: '#6a8f00', ESC: '#c2620a', DIGITAL: '#0b6bcb', CASCADE: '#667085', KA: '#c4320a', ABILAN: '#b54708' };
const colOf = it => COL[it.prog] || (it.tr === 'hayir' ? '#98a2b3' : '#6941c6');
const TRL = { evet: 'Türkiye katılıyor', kismen: 'Türkiye kısmen katılıyor', kontrol: 'Türkiye uygunluğunu kontrol edin', hayir: 'Türkiye katılmıyor' };
const FIT = { evet: ['İBB başvurabilir', 'ok'], ortak: ['İBB ortak olabilir', 'ok'], kontrol: ['Uygunluğu kontrol edin', 'warn'], hayir: ['İBB için uygun değil', 'no'] };
const VERD = { aday: { t: 'Başvuru sahibi olun', c: 'aday' }, ortak: { t: 'Ortak olun', c: 'ortak' }, hayir: { t: 'Başvurmayın', c: 'hayir' } };
const VRANK = { aday: 0, ortak: 1, hayir: 2 };
const DEC = { basvur: 'Başvuru sahibi', ortak: 'Ortak', gec: 'Geçildi' };
const STAGES = [['degerlendirme', 'Değerlendiriliyor'], ['hazirlik', 'Hazırlanıyor'], ['basvuruldu', 'Başvuruldu'], ['sonuc', 'Sonuçlandı']];
const STAGE_T = Object.fromEntries(STAGES);
const CHECK = [['uygunluk', 'Uygunluk koşulları okundu'], ['ortaklar', 'Ortaklar belirlendi'], ['pic', 'PIC / kayıt numarası hazır'], ['esfinans', 'Eş finansman onayı alındı'], ['taslak', 'Başvuru taslağı hazır'], ['gonderildi', 'Başvuru gönderildi']];
const DEPTS = ['İklim Değişikliği ve Temiz Enerji Şube Müdürlüğü', 'Afete Hazırlık Şube Müdürlüğü', 'Arama Kurtarma Şube Müdürlüğü', 'Afet Koordinasyon Şube Müdürlüğü', 'Park ve Bahçeler Dairesi Başkanlığı', 'Sağlık İşleri Dairesi Başkanlığı', 'Engelli Çalışmaları Şube Müdürlüğü', 'Kent Tarihi, Tanıtım ve Turizm Dairesi Başkanlığı', 'Ulaşım Dairesi Başkanlığı', 'Bilgi İşlem Dairesi Başkanlığı', 'İZSU Genel Müdürlüğü'];
const NOTE_T = { degerlendirme: 'Değerlendirme notu', hazirlik: 'Hazırlık notu', basvuruldu: 'Başvuru notu', sonuc: 'Sonuç notu' };
const KAZ = [['Değerlendirme sürecinde', 'blue'], ['Kazandı', 'green'], ['Kazanamadı', 'red'], ['Yedek listede', 'amber'], ['Eksik bilgi', 'yellow']];
const KAZC = Object.fromEntries(KAZ);
const APPF = [['cagri', 'Hibe çağrısı'], ['proje', 'Proje adı'], ['sorumlu', 'Sorumlu kişi'], ['statu', 'Başvuran statüsü'], ['butce', 'Proje bütçesi'], ['izbb', 'İZBB bütçesi'], ['esfin', 'Eş finansman miktarı'], ['birim', 'Yürütücü birim'], ['sure', 'Proje süresi'], ['baslama', 'Başlama tarihi'], ['bitis', 'Bitiş tarihi'], ['kazanma', 'Kazanma durumu'], ['tamam', 'Tamamlanma durumu']];
const rid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
const SEDIA = 'https://api.tech.ec.europa.eu/search-api/prod/rest/search?apiKey=SEDIA&text=***&pageSize=100&pageNumber=';
const PROG_TR = { HORIZON: 'evet', ERC: 'evet', ERASMUS: 'evet', ESC: 'evet', DIGITAL: 'evet', UCPM: 'evet', SMP: 'kismen', NDICI: 'kismen' };

// ---------------------------------------------------------------- durum
let USER = null, ITEMS = [], META = null, LIVE = [], TRACKS = new Map(), PREFS = { prof: 'ibb', lastSeen: null, blocked: [] };
let VIEW = 'pano', SEL = null, DTAB = 'ozet', CALLMODE = 'liste', CALLSET = 'bekleyen', PARTNERS = null, CALMONTH = new Date(TODAY.getFullYear(), TODAY.getMonth(), 1);
let PREV_SEEN = null;

// ---------------------------------------------------------------- giriş
function showLogin(msg) {
  document.body.dataset.state = 'login';
  $('#loginErr').textContent = msg || '';
  setTimeout(() => $('#lEmail').focus(), 50);
}
$('#loginForm').addEventListener('submit', async e => {
  e.preventDefault();
  const btn = $('#lBtn'); btn.disabled = true; btn.textContent = 'Giriş yapılıyor…'; $('#loginErr').textContent = '';
  const { error } = await sb.auth.signInWithPassword({ email: $('#lEmail').value.trim(), password: $('#lPass').value });
  btn.disabled = false; btn.textContent = 'Giriş yap';
  if (error) { $('#loginErr').textContent = /invalid/i.test(error.message) ? 'E-posta ya da şifre hatalı.' : /rate|many/i.test(error.message) ? 'Çok fazla deneme yapıldı. Birkaç dakika sonra tekrar deneyin.' : 'Giriş yapılamadı: ' + error.message; return; }
  $('#lPass').value = '';
});
$('#forgot').addEventListener('click', async () => {
  const email = $('#lEmail').value.trim();
  if (!email) { $('#loginErr').textContent = 'Önce e-posta adresinizi yazın.'; return; }
  const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
  $('#loginErr').textContent = error ? 'Gönderilemedi: ' + error.message : 'Şifre yenileme bağlantısı e-postanıza gönderildi.';
});
$('#recForm').addEventListener('submit', async e => {
  e.preventDefault();
  const p1 = $('#rPass').value, p2 = $('#rPass2').value;
  if (p1.length < 10) { $('#recErr').textContent = 'Şifre en az 10 karakter olmalı.'; return; }
  if (p1 !== p2) { $('#recErr').textContent = 'Şifreler aynı değil.'; return; }
  const { error } = await sb.auth.updateUser({ password: p1 });
  if (error) { $('#recErr').textContent = 'Değiştirilemedi: ' + error.message; return; }
  toast('Şifreniz değiştirildi'); start();
});

sb.auth.onAuthStateChange((ev, session) => {
  if (ev === 'PASSWORD_RECOVERY') { document.body.dataset.state = 'recover'; return; }
  if (ev === 'SIGNED_IN' && session && !USER) { USER = session.user; setTimeout(start, 0); }
  if (ev === 'SIGNED_OUT') { USER = null; ITEMS = []; TRACKS = new Map(); showLogin(); }
});

// ---------------------------------------------------------------- veri
async function loadDocs() {
  const { data, error } = await sb.from('docs').select('key,data').in('key', ['calls', 'meta']);
  if (error) throw error;
  const by = Object.fromEntries((data || []).map(r => [r.key, r.data]));
  const base = (by.calls && by.calls.items) || [];
  ITEMS = base.concat(LIVE.filter(l => !base.some(i => i.id === l.id)));
  META = by.meta || null;
}
async function loadUser() {
  const [t, p] = await Promise.all([sb.from('tracks').select('*'), sb.from('prefs').select('data').maybeSingle()]);
  if (t.error) throw t.error;
  TRACKS = new Map((t.data || []).map(r => [r.call_id, r.stage === 'iletildi' ? { ...r, stage: 'degerlendirme' } : r]));
  PREFS = { prof: 'ibb', lastSeen: null, blocked: [], ...((p.data && p.data.data) || {}) };
}
let prefsT;
function savePrefs() {
  clearTimeout(prefsT);
  prefsT = setTimeout(async () => {
    const { error } = await sb.from('prefs').upsert({ user_id: USER.id, data: PREFS });
    if (error) toast('Ayarlar kaydedilemedi: ' + error.message, true);
  }, 400);
}
function snapshotOf(it) { return it ? { title: it.title, deadline: it.deadline, url: it.url, programme: it.org || it.programme, code: it.code, prog: it.prog } : {}; }
const pending = new Map();
function saveTrack(id, patch, immediate) {
  const cur = TRACKS.get(id) || { call_id: id, user_id: USER.id, decision: null, stage: null, dept: null, note: null, data: {}, snapshot: {} };
  const it = ITEMS.find(i => i.id === id);
  const next = { ...cur, ...patch, user_id: USER.id, call_id: id, snapshot: it ? snapshotOf(it) : (patch.snapshot || cur.snapshot) };
  TRACKS.set(id, next);
  setSaving('Kaydediliyor…');
  clearTimeout(pending.get(id));
  pending.set(id, setTimeout(async () => {
    pending.delete(id);
    const row = (({ user_id, call_id, decision, stage, dept, note, data, snapshot }) => ({ user_id, call_id, decision, stage, dept, note, data, snapshot }))(TRACKS.get(id));
    const { error } = await sb.from('tracks').upsert(row, { onConflict: 'user_id,call_id' });
    if (error) { setSaving('Kaydedilemedi', true); toast('Kaydedilemedi: ' + error.message, true); } else if (!pending.size) setSaving('Kaydedildi');
  }, immediate ? 0 : 600));
}
function setSaving(t, bad) { const e = $('#saveState'); e.textContent = t; e.classList.toggle('bad', !!bad); }
const T = id => TRACKS.get(id);
const isTracked = id => { const t = T(id); return !!(t && t.stage && t.decision !== 'gec'); };
const isPassed = id => { const t = T(id); return !!(t && t.decision === 'gec'); };

// ---------------------------------------------------------------- kurallar
function verdictOf(it) {
  const v = it.verdict; if (!v) return { v: 'ortak', why: ['Canlı taramada bulundu; değerlendirme sabahki taramayla gelecek.'], role: '', score: 0 };
  const n = days(it.deadline);
  if (v.v === 'aday' && n != null && n < 21) return { ...v, v: 'ortak', why: [...v.why.filter(w => !w.startsWith('Sonuç')), `Sonuç: puan başvuru sahipliğine yetiyor ama son tarihe ${n} gün var; koordinatörlük hazırlığına süre yetmez → ortak olun.`], role: v.role || 'Uygulayıcı / pilot alan ortağı' };
  return v;
}
const blkKey = it => it.org || it.programme;
function profileOk(it) {
  if (PREFS.prof !== 'ibb') return true;
  return it.regionOk !== false && it.fit !== 'hayir' && verdictOf(it).v !== 'hayir' && it.tr !== 'hayir' && it.kind !== 'cascade' && !it.prize;
}
const isOpen = it => !it.deadline || it.deadline >= TODAY_S;
const isNew = it => PREV_SEEN ? String(it.firstSeen || '') > PREV_SEEN : false;
const blocked = it => (PREFS.blocked || []).includes(blkKey(it));
function matchQ(it, q) {
  if (!q) return true;
  const h = [it.title, it.code, it.call, it.callTitle, it.programme, it.org, it.region, (it.tags || []).join(' '), it.summary].join(' ').toLocaleLowerCase('tr');
  return q.split(/\s+/).every(w => h.includes(w));
}
const relevant = () => ITEMS.filter(it => isOpen(it) && profileOk(it) && !blocked(it));

// ---------------------------------------------------------------- başlat
async function start() {
  document.body.dataset.state = 'loading';
  try {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) { showLogin(); return; }
    USER = session.user;
    await Promise.all([loadDocs(), loadUser()]);
  } catch (e) {
    console.error(e);
    if (String(e.message || e).match(/JWT|auth|401/i)) { await sb.auth.signOut(); showLogin('Oturum süresi doldu, tekrar giriş yapın.'); return; }
    document.body.dataset.state = 'app'; $('#main').innerHTML = `<div class="empty">Veriler yüklenemedi: ${esc(e.message || e.msg || JSON.stringify(e))}<br><button class="btn" id="retry">Tekrar dene</button></div>`; $('#retry').onclick = start; return;
  }
  PREV_SEEN = PREFS.lastSeen;
  if (!PREFS.lastSeen) { PREFS.lastSeen = TODAY_S; savePrefs(); }   // ilk girişte her şeyi yeni sayma
  $('#who').textContent = USER.email;
  document.body.dataset.state = 'app';
  route();
}

// ---------------------------------------------------------------- yönlendirme
const VIEWS = ['pano', 'cagrilar', 'takip', 'basvurular', 'takvim', 'ayarlar'];
function route() {
  const h = location.hash.replace(/^#\/?/, '').split('?')[0];
  VIEW = VIEWS.includes(h) ? h : 'pano';
  $$('.nav a').forEach(a => a.classList.toggle('on', a.dataset.v === VIEW));
  closeDrawer(true);
  render();
  scrollTo(0, 0);
}
addEventListener('hashchange', () => { if (USER) route(); });
function render() {
  if (!USER) return;
  ({ pano: renderPano, cagrilar: renderCalls, takip: renderTrack, basvurular: renderApps, takvim: renderCal, ayarlar: renderSettings })[VIEW]();
  renderHead();
}
function renderHead() {
  const gen = META && META.lastRun ? new Date(META.lastRun) : null;
  $('#lastRun').textContent = gen ? 'Son tarama ' + gen.toLocaleString('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
  const nPend = relevant().filter(it => !T(it.id) || (!T(it.id).decision && !T(it.id).stage)).length;
  $('#navPend').textContent = nPend || '';
  const nTr = [...TRACKS.values()].filter(t => t.stage && t.decision !== 'gec' && t.stage !== 'sonuc').length;
  $('#navTrack').textContent = nTr || '';
}

// ---------------------------------------------------------------- ortak parçalar
const vBadge = it => { const v = VERD[verdictOf(it).v]; return `<span class="badge v-${v.c}">${esc(v.t)}</span>`; };
const dlCell = s => { const n = days(s); const cls = n == null ? '' : n <= 7 ? 'red' : n <= 21 ? 'amber' : ''; return `<span class="dl ${cls}"><b>${esc(fmtS(s))}</b><small>${esc(left(n))}</small></span>`; };
const progDot = it => `<i class="dot" style="background:${colOf(it)}"></i>`;
const decTag = id => { const t = T(id); if (!t) return ''; if (t.decision === 'gec') return '<span class="tag gray">Geçildi</span>'; if (t.stage) return `<span class="tag blue">${esc(STAGE_T[t.stage] || t.stage)}</span>`; return ''; };

// ---------------------------------------------------------------- PANO
function renderPano() {
  const rel = relevant();
  const pend = rel.filter(it => !T(it.id) || (!T(it.id).decision && !T(it.id).stage));
  const news = pend.filter(isNew);
  const trk = [...TRACKS.values()].filter(t => t.stage && t.decision !== 'gec');
  const active = trk.filter(t => t.stage !== 'sonuc');
  const soonTr = active.filter(t => { const it = ITEMS.find(i => i.id === t.call_id); const dl = it ? it.deadline : t.snapshot.deadline; const n = days(dl); return n != null && n >= 0 && n <= 14; });
  const aday = pend.filter(it => verdictOf(it).v === 'aday');
  // yaklaşan tarihler: takip + iç tarihler
  const ev = [];
  for (const t of active) {
    const it = ITEMS.find(i => i.id === t.call_id); const dl = it ? it.deadline : t.snapshot.deadline; const title = it ? it.title : t.snapshot.title;
    if (dl && dl >= TODAY_S) ev.push({ d: dl, title, id: t.call_id, k: 'Son başvuru' });
    if (t.data && t.data.due && t.data.due >= TODAY_S) ev.push({ d: t.data.due, title, id: t.call_id, k: t.data.dueNote || 'İç tarih' });
  }
  ev.sort((a, b) => a.d.localeCompare(b.d));
  const importBanner = oldLocal() && !PREFS.imported ? `<div class="banner"><div><b>Bu tarayıcıda eski kayıtlarınız var.</b> ${oldLocalSummary()} — tek tıkla hesabınıza aktarabilirsiniz.</div><div class="row"><button class="btn pri" id="doImport">İçe aktar</button><button class="btn" id="skipImport">Gerek yok</button></div></div>` : '';
  const byStage = STAGES.map(([k, l]) => [k, l, active.filter(t => t.stage === k).length]).filter(x => x[0] !== 'sonuc');
  $('#main').innerHTML = `
  ${importBanner}
  <div class="phead"><div><h1>Pano</h1><p class="muted">${PREFS.prof === 'ibb' ? 'İzmir Büyükşehir Belediyesi profili' : 'Tüm kurumlar'} · ${esc(fmt(TODAY_S))}</p></div>
    <div class="row">${news.length ? `<button class="btn" id="seenAll">Yenileri görüldü say</button>` : ''}<a class="btn pri" href="#/cagrilar">Çağrılara git</a></div></div>
  <div class="kpis">
    <a class="kpi" href="#/cagrilar"><span>Karar bekleyen uygun çağrı</span><b>${pend.length}</b><small>${news.length ? news.length + ' tanesi yeni' : 'yeni çağrı yok'}</small></a>
    <a class="kpi" href="#/cagrilar"><span>Başvuru sahibi önerilen</span><b>${aday.length}</b><small>karar bekleyenler içinde</small></a>
    <a class="kpi" href="#/takip"><span>Takibimde</span><b>${active.length}</b><small>${byStage.filter(x => x[2]).map(x => x[2] + ' ' + x[1].toLocaleLowerCase('tr')).join(' · ') || 'henüz yok'}</small></a>
    <a class="kpi ${soonTr.length ? 'warn' : ''}" href="#/takvim"><span>14 gün içinde kapanan (takibimde)</span><b>${soonTr.length}</b><small>${soonTr.length ? 'takvimde görün' : 'acil tarih yok'}</small></a>
  </div>
  <div class="grid2">
    <section class="card"><div class="card-h"><h2>Yaklaşan tarihler</h2><a href="#/takvim">Takvim →</a></div>
      ${ev.length ? `<ul class="list">${ev.slice(0, 8).map(e => `<li data-open="${esc(e.id)}"><span class="dl ${days(e.d) <= 7 ? 'red' : ''}"><b>${esc(fmtS(e.d))}</b><small>${esc(left(days(e.d)))}</small></span><div><b>${esc(e.title)}</b><small>${esc(e.k)}</small></div></li>`).join('')}</ul>` : '<p class="empty-s">Takibinizde yaklaşan tarih yok. Bir çağrıda “Başvuru sahibi” ya da “Ortak” dediğinizde burada görünür.</p>'}
    </section>
    <section class="card"><div class="card-h"><h2>${news.length ? 'Yeni gelen çağrılar' : 'Başvuru sahibi önerilenler'}</h2><a href="#/cagrilar">Tümü →</a></div>
      ${(news.length ? news : aday).length ? `<ul class="list">${(news.length ? news : aday).slice().sort((a, b) => VRANK[verdictOf(a).v] - VRANK[verdictOf(b).v] || String(a.deadline || '9').localeCompare(b.deadline || '9')).slice(0, 8).map(it => `<li data-open="${esc(it.id)}">${dlCell(it.deadline)}<div><b>${progDot(it)}${esc(it.title)}</b><small>${esc(it.org || it.programme)} · ${vBadge(it)}</small></div></li>`).join('')}</ul>` : '<p class="empty-s">Şu an öne çıkan çağrı yok.</p>'}
    </section>
  </div>`;
  $$('#main [data-open]').forEach(li => li.onclick = () => openDrawer(li.dataset.open));
  const si = $('#seenAll'); if (si) si.onclick = () => { PREFS.lastSeen = TODAY_S; PREV_SEEN = TODAY_S; savePrefs(); render(); toast('Yeni çağrılar görüldü sayıldı'); };
  const di = $('#doImport'); if (di) di.onclick = doImport;
  const sk = $('#skipImport'); if (sk) sk.onclick = () => { PREFS.imported = true; savePrefs(); render(); };
}

// ---------------------------------------------------------------- ÇAĞRILAR
const FILTER = { q: '', src: '', prog: '', lead: false, soon: true, sort: 'dl', group: true };
function callItems() {
  const q = FILTER.q.trim().toLocaleLowerCase('tr');
  return ITEMS.filter(it => {
    if (!isOpen(it) || !profileOk(it) || blocked(it)) return false;
    const t = T(it.id);
    if (CALLSET === 'bekleyen' && t && (t.decision || t.stage)) return false;
    if (CALLSET === 'gecilen' && !(t && t.decision === 'gec')) return false;
    if (CALLSET === 'takip' && !(t && t.stage && t.decision !== 'gec')) return false;
    if (FILTER.src && it.src !== FILTER.src) return false;
    if (FILTER.prog && it.programme !== FILTER.prog) return false;
    if (!FILTER.soon && it.status === 'forthcoming') return false;
    if (FILTER.lead && verdictOf(it).v !== 'aday') return false;
    return matchQ(it, q);
  });
}
function buildRows(items) {
  const map = new Map(), rows = [];
  for (const it of items) {
    if (FILTER.group && it.src === 'eu' && it.kind === 'topic' && it.call) {
      if (!map.has(it.call)) { const g = { type: 'g', id: 'g:' + it.call, items: [] }; map.set(it.call, g); rows.push(g); }
      map.get(it.call).items.push(it);
    } else rows.push({ type: 'i', id: it.id, items: [it] });
  }
  for (const r of rows) {
    const its = r.items;
    if (r.type === 'g' && its.length === 1) { r.type = 'i'; r.id = its[0].id; }
    const a = its[0];
    r.title = r.type === 'g' ? (a.callTitle || a.call) : a.title;
    r.sub = r.type === 'g' ? `${a.programme} · ${a.call} · ${its.length} konu` : [a.org || a.programme, a.code].filter(Boolean).join(' · ');
    r.start = its.map(i => i.start).filter(Boolean).sort()[0] || null;
    r.deadline = its.map(i => i.deadline).filter(Boolean).sort()[0] || null;
    r.soon = its.every(i => i.status === 'forthcoming');
    r.isNew = its.some(isNew);
    r.v = its.map(i => verdictOf(i).v).sort((x, y) => VRANK[x] - VRANK[y])[0];
    r.firstSeen = its.map(i => i.firstSeen || '').sort().pop();
    r.c = colOf(a);
  }
  const cmpDl = (a, b) => String(a.deadline || '9999').localeCompare(b.deadline || '9999') || a.title.localeCompare(b.title, 'tr');
  rows.sort(FILTER.sort === 'new' ? (a, b) => String(b.firstSeen).localeCompare(a.firstSeen) || cmpDl(a, b) : FILTER.sort === 'oneri' ? (a, b) => VRANK[a.v] - VRANK[b.v] || cmpDl(a, b) : cmpDl);
  return rows;
}
let ROWS = [];
function renderCalls() {
  const progs = [...new Set(ITEMS.map(i => i.programme).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'tr'));
  const cnt = k => { const keep = CALLSET; CALLSET = k; const n = callItems().length; CALLSET = keep; return n; };
  $('#main').innerHTML = `
  <div class="phead"><div><h1>Çağrılar</h1><p class="muted">${PREFS.prof === 'ibb' ? 'Yalnızca İBB’nin başvurabileceği ya da ortak olabileceği çağrılar' : 'Tüm açık çağrılar'}</p></div>
    <div class="seg" role="tablist"><button data-mode="liste" class="${CALLMODE === 'liste' ? 'on' : ''}">Liste</button><button data-mode="zaman" class="${CALLMODE === 'zaman' ? 'on' : ''}">Zaman çizelgesi</button></div></div>
  <div class="tabs">${[['bekleyen', 'Karar bekleyen'], ['takip', 'Takibimde'], ['gecilen', 'Geçilenler'], ['tum', 'Tümü']].map(([k, l]) => `<button data-set="${k}" class="${CALLSET === k ? 'on' : ''}">${l} <span>${cnt(k)}</span></button>`).join('')}</div>
  <div class="filters card">
    <input type="search" id="fq" placeholder="Ara: başlık, kod, program…" value="${esc(FILTER.q)}" aria-label="Ara">
    <select id="fsrc" aria-label="Kaynak"><option value="">Tüm kaynaklar</option><option value="eu" ${FILTER.src === 'eu' ? 'selected' : ''}>AB fon portalı</option><option value="abilan" ${FILTER.src === 'abilan' ? 'selected' : ''}>Türkiye ilanları</option></select>
    <select id="fprog" aria-label="Program"><option value="">Tüm programlar</option>${progs.map(p => `<option ${FILTER.prog === p ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select>
    <select id="fsort" aria-label="Sıralama"><option value="dl">Son tarihe göre</option><option value="oneri" ${FILTER.sort === 'oneri' ? 'selected' : ''}>Öneriye göre</option><option value="new" ${FILTER.sort === 'new' ? 'selected' : ''}>Yeni eklenen önce</option></select>
    <label class="chk"><input type="checkbox" id="flead" ${FILTER.lead ? 'checked' : ''}> Yalnızca “başvuru sahibi olun”</label>
    <label class="chk"><input type="checkbox" id="fgroup" ${FILTER.group ? 'checked' : ''}> Konuları çağrıda topla</label>
    <label class="chk"><input type="checkbox" id="fsoon" ${FILTER.soon ? 'checked' : ''}> Henüz açılmayanlar</label>
  </div>
  <div id="callsBody"></div>`;
  const re = () => renderCallsBody();
  $('#fq').oninput = e => { FILTER.q = e.target.value; re(); };
  $('#fsrc').onchange = e => { FILTER.src = e.target.value; re(); };
  $('#fprog').onchange = e => { FILTER.prog = e.target.value; re(); };
  $('#fsort').onchange = e => { FILTER.sort = e.target.value; re(); };
  $('#flead').onchange = e => { FILTER.lead = e.target.checked; re(); };
  $('#fgroup').onchange = e => { FILTER.group = e.target.checked; re(); };
  $('#fsoon').onchange = e => { FILTER.soon = e.target.checked; re(); };
  $$('.seg button').forEach(b => b.onclick = () => { CALLMODE = b.dataset.mode; renderCalls(); });
  $$('.tabs button').forEach(b => b.onclick = () => { CALLSET = b.dataset.set; renderCalls(); });
  re();
}
function renderCallsBody() {
  ROWS = buildRows(callItems());
  const el = $('#callsBody');
  if (!ROWS.length) { el.innerHTML = `<div class="empty">${CALLSET === 'bekleyen' ? 'Karar bekleyen çağrı kalmadı. 🎉' : 'Bu görünümde çağrı yok.'}</div>`; return; }
  el.innerHTML = CALLMODE === 'zaman' ? timelineHtml(ROWS) : `
    <div class="card tablewrap"><table class="tbl"><thead><tr><th>Çağrı</th><th>Öneri</th><th>Son tarih</th><th class="hide-s">Bütçe</th><th class="acts-h">Karar</th></tr></thead><tbody>
    ${ROWS.map(r => { const a = r.items[0]; const single = r.type === 'i'; return `<tr data-row="${esc(r.id)}" tabindex="0">
      <td class="t"><b>${progDot(a)}${r.isNew ? '<span class="tag new">yeni</span>' : ''}${esc(r.title)}</b><small>${esc(r.sub)}${single ? ' ' + decTag(a.id) : ''}</small></td>
      <td><span class="badge v-${VERD[r.v].c}">${esc(VERD[r.v].t)}</span></td>
      <td>${r.soon ? `<span class="dl"><b>${esc(fmtS(r.start))}</b><small>açılış</small></span>` : dlCell(r.deadline)}</td>
      <td class="hide-s small">${single ? esc(a.budget || '—') : '—'}</td>
      <td class="acts">${single ? decButtons(a.id, true) : `<span class="small muted">${r.items.length} konu</span>`}</td></tr>`; }).join('')}
    </tbody></table></div>`;
  $$('#callsBody [data-row]').forEach(tr => {
    tr.addEventListener('click', e => { if (e.target.closest('[data-dec]')) return; openDrawer(tr.dataset.row); });
    tr.addEventListener('keydown', e => { if (e.key === 'Enter') openDrawer(tr.dataset.row); });
  });
  bindDec($('#callsBody'));
}
function decButtons(id, compact) {
  const t = T(id), d = t && t.decision;
  const B = [['basvur', compact ? 'Başvur' : 'Başvuru sahibi olalım'], ['ortak', compact ? 'Ortak' : 'Ortak olalım'], ['gec', 'Geç']];
  return `<div class="decs${compact ? ' sm' : ''}">${B.map(([k, l]) => `<button data-dec="${k}" data-id="${esc(id)}" class="${d === k ? 'on ' + k : ''}" title="${esc(DEC[k])}">${l}</button>`).join('')}</div>`;
}
function bindDec(root) {
  root.querySelectorAll('[data-dec]').forEach(b => b.onclick = e => {
    e.stopPropagation();
    const id = b.dataset.id, k = b.dataset.dec, t = T(id);
    if (t && t.decision === k) { saveTrack(id, { decision: null, stage: null }, true); toast('Karar geri alındı'); }
    else if (k === 'gec') { saveTrack(id, { decision: 'gec', stage: null }, true); toast('Geçildi — “Geçilenler” sekmesinden geri alabilirsiniz'); }
    else { saveTrack(id, { decision: k, stage: (t && t.stage) || 'degerlendirme' }, true); toast(k === 'basvur' ? 'Takibe alındı: başvuru sahibi' : 'Takibe alındı: ortak'); }
    refreshAfterChange();
  });
}
function refreshAfterChange() {
  if (VIEW === 'cagrilar') { const y = scrollY; renderCalls(); scrollTo(0, y); }
  else render();
  if (SEL) renderDrawer();
  renderHead();
}

// zaman çizelgesi
function timelineHtml(rows) {
  const ws = new Date(TODAY); ws.setDate(ws.getDate() - 30);
  const dls = rows.map(r => r.deadline).filter(Boolean).sort();
  let we = pd(dls[Math.floor(dls.length * .9)] || '') || new Date(TODAY.getTime() + 180 * 864e5);
  const lo = new Date(TODAY.getTime() + 120 * 864e5), cap = new Date(TODAY); cap.setMonth(cap.getMonth() + 12);
  if (we < lo) we = lo; if (we > cap) we = cap; we = new Date(we.getTime() + 20 * 864e5);
  const span = (we - ws) / 864e5, pct = d => ((d - ws) / 864e5) / span * 100;
  let ticks = '';
  for (let m = new Date(ws.getFullYear(), ws.getMonth() + 1, 1); m < we; m = new Date(m.getFullYear(), m.getMonth() + 1, 1)) ticks += `<span class="tick" style="left:${pct(m).toFixed(2)}%">${AYK[m.getMonth()]}${m.getMonth() === 0 ? " '" + String(m.getFullYear()).slice(2) : ''}</span>`;
  const tp = pct(TODAY).toFixed(2);
  return `<div class="card tl"><div class="tl-axis"><div class="tl-lab">${rows.length} satır</div><div class="tl-track">${ticks}<span class="tl-today" style="left:${tp}%"><em>bugün</em></span></div></div>
    ${rows.map(r => { const s = pd(r.start) || TODAY, e = pd(r.deadline); let bar = '';
      if (e) { const sp = Math.max(0, Math.min(97, pct(s))), ep = Math.min(100, pct(e) + .3), w = Math.max(.5, ep - sp), n = days(r.deadline);
        bar = `<span class="tl-bar${r.soon ? ' soon' : ''}${n != null && n <= 7 ? ' urgent' : ''}" style="--c:${r.c};left:${sp.toFixed(2)}%;width:${w.toFixed(2)}%"></span><span class="tl-txt" style="left:calc(${Math.min(ep, 88).toFixed(2)}% + 6px)">${esc(r.soon ? 'açılış ' + fmtS(r.start) : left(n))}</span>`; }
      return `<div class="tl-row" data-row="${esc(r.id)}" tabindex="0"><div class="tl-lab"><b>${r.v === 'aday' ? '<span class="tag green">aday</span>' : ''}${r.isNew ? '<span class="tag new">yeni</span>' : ''}${esc(r.title)}</b><small>${esc(r.sub)}</small></div><div class="tl-track"><span class="tl-today" style="left:${tp}%"></span>${bar}</div></div>`; }).join('')}</div>`;
}

// ---------------------------------------------------------------- DETAY ÇEKMECESİ
function findRow(id) {
  const r = ROWS.find(x => x.id === id); if (r) return r;
  if (id.startsWith('g:')) { const its = ITEMS.filter(i => i.call === id.slice(2)); if (its.length) { const keep = FILTER.group; FILTER.group = true; const rr = buildRows(its)[0]; FILTER.group = keep; return rr; } }
  const it = ITEMS.find(i => i.id === id); if (it) { const keep = FILTER.group; FILTER.group = false; const rr = buildRows([it])[0]; FILTER.group = keep; return rr; }
  const t = T(id); if (t) return { type: 'gone', id, items: [], title: t.snapshot.title || id, sub: [t.snapshot.programme, t.snapshot.code].filter(Boolean).join(' · '), deadline: t.snapshot.deadline };
  return null;
}
function openDrawer(id) { SEL = id; DTAB = 'ozet'; renderDrawer(); $('#drawer').classList.add('on'); $('#scrim').classList.add('on'); document.body.classList.add('noscroll'); setTimeout(() => $('#dClose').focus(), 30); }
function closeDrawer(silent) { const was = !!SEL; SEL = null; $('#drawer').classList.remove('on'); $('#scrim').classList.remove('on'); document.body.classList.remove('noscroll'); if (was && !silent) { const y = scrollY; render(); scrollTo(0, y); } }
$('#scrim').onclick = () => closeDrawer();
addEventListener('keydown', e => { if (e.key === 'Escape' && SEL) closeDrawer(); });
function renderDrawer() {
  const r = SEL && findRow(SEL); const d = $('#drawer');
  if (!r) { d.innerHTML = '<div class="empty">Çağrı bulunamadı.</div>'; return; }
  const single = r.type !== 'g', a = r.items[0], id = single ? (a ? a.id : r.id) : r.id;
  const tabs = single ? [['ozet', 'Özet'], ['editor', 'Editör yorumu'], ['ortak', 'Ortaklar'], ['takip', 'Takip ve notlar']] : [['ozet', 'Konular']];
  if (!tabs.some(t => t[0] === DTAB)) DTAB = tabs[0][0];
  const n = days(r.deadline);
  d.innerHTML = `
  <div class="d-head">
    <div class="d-title"><small>${esc(r.sub)}</small><h2>${esc(r.title)}</h2></div>
    <button class="icon" id="dClose" aria-label="Kapat">✕</button>
  </div>
  ${single && a ? `<div class="d-dec">${decButtons(id)}<span class="d-left ${n != null && n <= 7 ? 'red' : ''}">${r.soon ? 'Açılış ' + esc(fmt(r.start)) : esc(left(n)) + ' · ' + esc(fmt(r.deadline))}</span></div>${stepper(id)}` : ''}
  ${r.type === 'gone' ? `<div class="d-dec">${id.startsWith('elle:') ? '' : decButtons(id)}<span class="d-left">${id.startsWith('elle:') ? 'Elle eklenen başvuru' : 'Bu çağrı artık listede yok (kapandı)'}</span></div>${stepper(id)}` : ''}
  <div class="d-tabs">${(r.type === 'gone' ? [['takip', 'Takip ve notlar']] : tabs).map(([k, l]) => `<button data-tab="${k}" class="${DTAB === k || r.type === 'gone' ? 'on' : ''}">${l}</button>`).join('')}</div>
  <div class="d-body" id="dBody"></div>`;
  $('#dClose').onclick = () => closeDrawer();
  $$('#drawer [data-tab]').forEach(b => b.onclick = () => { DTAB = b.dataset.tab; renderDrawer(); });
  bindDec(d);
  d.querySelectorAll('[data-stage]').forEach(b => b.onclick = () => {
    const t = T(id), st = b.dataset.stage, patch = { stage: st, decision: (t && t.decision && t.decision !== 'gec') ? t.decision : 'ortak' };
    if ((st === 'basvuruldu' || st === 'sonuc') && !((t && t.data && t.data.apps) || []).length) patch.data = { ...((t && t.data) || {}), apps: [newApp(id, patch.decision)] };
    saveTrack(id, patch, true); DTAB = 'takip'; refreshAfterChange();
  });
  const un = d.querySelector('[data-untrack]'); if (un) un.onclick = () => { saveTrack(id, { decision: null, stage: null }, true); toast('Takipten çıkarıldı; notlarınız ve başvuru bilgileriniz duruyor'); refreshAfterChange(); };
  const body = $('#dBody');
  if (r.type === 'gone') { body.innerHTML = trackHtml(id); bindTrack(id); return; }
  if (!single) { body.innerHTML = topicsHtml(r.items); body.querySelectorAll('[data-sub]').forEach(b => b.onclick = () => openDrawer(b.dataset.sub)); bindDec(body); return; }
  if (DTAB === 'ozet') body.innerHTML = summaryHtml(a);
  if (DTAB === 'editor') body.innerHTML = editorHtml(a);
  if (DTAB === 'ortak') { body.innerHTML = '<p class="muted">Yükleniyor…</p>'; partnersFor(a).then(h => { if (SEL === id && DTAB === 'ortak') body.innerHTML = h; }); }
  if (DTAB === 'takip') { body.innerHTML = trackHtml(id); bindTrack(id); }
  const bb = body.querySelector('[data-block]'); if (bb) bb.onclick = () => { const k = bb.dataset.block; PREFS.blocked = [...new Set([...(PREFS.blocked || []), k])]; savePrefs(); closeDrawer(); render(); toast(k + ' artık gösterilmeyecek (Ayarlar’dan geri alınır)'); };
}
function stepper(id) {
  const t = T(id); if (!t || !t.stage || t.decision === 'gec') return '';
  const idx = STAGES.findIndex(s => s[0] === t.stage);
  return `<div class="stepwrap"><div class="stepper">${STAGES.map(([k, l], i) => `<button data-stage="${k}" class="${i < idx ? 'done' : i === idx ? 'cur' : ''}" title="Bu aşamaya geç">${i < idx ? '✓ ' : ''}${l}</button>`).join('')}</div><button class="btn sm ghost" data-untrack title="Çağrıyı takipten çıkar">Takipten çıkar</button></div>`;
}
function summaryHtml(a) {
  const fit = FIT[a.fit || 'kontrol'] || FIT.kontrol;
  return `
  <div class="pills"><span class="pill ${fit[1]}">${fit[0]}</span><span class="pill">${esc(a.org || a.programme)}</span>${a.code ? `<span class="pill">${esc(a.code)}</span>` : ''}${a.region ? `<span class="pill">Bölge: ${esc(a.region)}</span>` : ''}<span class="pill ${a.tr === 'evet' ? '' : 'warn'}">${esc(TRL[a.tr] || '')}</span>${(a.tags || []).map(t => `<span class="pill">${esc(t)}</span>`).join('')}</div>
  ${a.fitWhy ? `<p class="muted small">${esc(a.fitWhy)}</p>` : ''}
  <div class="facts">
    <div><span>Son başvuru</span><b>${esc(fmt(a.deadline))}</b>${a.deadlines && a.deadlines.length > 1 ? `<small>Diğer: ${a.deadlines.slice(1).map(fmt).map(esc).join(', ')}</small>` : ''}</div>
    <div><span>Açılış</span><b>${esc(fmt(a.start))}</b></div>
    <div><span>Bütçe</span><b>${esc(a.budget || '—')}</b></div>
    <div><span>Eylem türü</span><b>${esc(a.action || '—')}</b></div>
    <div><span>Radara giriş</span><b>${esc(fmt(a.firstSeen))}</b></div>
    ${a.src === 'eu' ? `<div><span>Portalda ortak arama</span><b>${a.partnerSearch ? 'Açık' : '—'}</b></div>` : ''}
  </div>
  ${(a.brief || []).length ? `<div class="box"><h4>Kısa bilgi</h4><ul>${a.brief.map(l => { const k = l.indexOf(':'); return k > 0 && k < 22 ? `<li><b>${esc(l.slice(0, k))}:</b>${esc(l.slice(k + 1))}</li>` : `<li>${esc(l)}</li>`; }).join('')}</ul></div>` : ''}
  ${a.summary ? `<div class="box"><h4>Çağrı metninden</h4><p>${esc(a.summary)}</p></div>` : ''}
  <div class="links">${okUrl(a.url) ? `<a class="btn" href="${esc(a.url)}" target="_blank" rel="noopener noreferrer">${a.src === 'eu' ? 'AB portalında aç ↗' : 'İlanı aç ↗'}</a>` : ''}${okUrl(a.official) ? `<a class="btn" href="${esc(a.official)}" target="_blank" rel="noopener noreferrer">Resmi kaynak ↗</a>` : ''}
    <button class="btn ghost" data-block="${esc(blkKey(a))}">Bu kaynağı hiç gösterme</button></div>`;
}
function editorHtml(a) {
  const vd = verdictOf(a), V = VERD[vd.v];
  return `<div class="box ed ${V.c}"><div class="ed-v"><span class="badge v-${V.c} lg">${esc(V.t)}</span>${vd.role ? `<span class="small"><b>Önerilen rol:</b> ${esc(vd.role)}</span>` : ''}</div>
    <ul>${(vd.why || []).map(w => `<li>${esc(w)}</li>`).join('')}</ul>
    <p class="muted small">Yapay zekâ kullanılmadan, anahtar kelime ve kurallarla üretilir. Son kararı çağrı belgesini okuyarak verin.</p></div>`;
}
function topicsHtml(its) {
  return `<table class="tbl"><thead><tr><th>Konu</th><th>Son tarih</th><th>Karar</th></tr></thead><tbody>${its.slice().sort((x, y) => String(x.deadline).localeCompare(y.deadline)).map(t => `<tr>
    <td class="t"><button class="linkish" data-sub="${esc(t.id)}"><b>${esc(t.title)}</b></button><small>${esc(t.code)} · <span class="badge v-${VERD[verdictOf(t).v].c}">${esc(VERD[verdictOf(t).v].t)}</span> ${decTag(t.id)}</small></td>
    <td>${dlCell(t.deadline)}</td><td class="acts">${decButtons(t.id, true)}</td></tr>`).join('')}</tbody></table>`;
}
function newApp(id, decision) {
  const it = ITEMS.find(i => i.id === id), t = T(id);
  return { id: rid(), cagri: it ? (it.code || it.title) : ((t && t.snapshot && (t.snapshot.code || t.snapshot.title)) || ''), proje: '', sorumlu: '', statu: decision === 'basvur' ? 'Başvuru sahibi' : 'Ortak',
    butce: '', izbb: '', esfin: '', birim: (t && t.dept) || '', sure: '', baslama: '', bitis: '', kazanma: 'Değerlendirme sürecinde', tamam: '' };
}
const UNDO = new Map();
function appHtml(a, i) {
  const inp = (f, l, extra = '') => `<label>${l}<input data-app="${i}" data-f="${f}" value="${esc(a[f] || '')}" ${extra}></label>`;
  return `<div class="appcard"><div class="appcard-h"><b>${esc(a.proje || 'Başvuru ' + (i + 1))}</b><span class="kz ${KAZC[a.kazanma] || 'blue'}">${esc(a.kazanma || '')}</span><button class="btn sm ghost" data-delapp="${i}">Sil</button></div>
    <div class="appgrid">
      ${inp('cagri', 'Hibe çağrısı')}${inp('proje', 'Proje adı / kısaltması')}${inp('sorumlu', 'Sorumlu kişi')}
      <label>Başvuran statüsü<select data-app="${i}" data-f="statu">${['Başvuru sahibi', 'Ortak'].map(x => `<option ${a.statu === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
      ${inp('butce', 'Proje bütçesi', 'placeholder="ör. 4.000.000 €"')}${inp('izbb', 'İZBB bütçesi')}${inp('esfin', 'Eş finansman miktarı', 'placeholder="ör. YOK ya da %10"')}
      ${inp('birim', 'Yürütücü birim', 'list="depts"')}${inp('sure', 'Proje süresi', 'placeholder="ör. 36 ay"')}${inp('baslama', 'Başlama tarihi', 'placeholder="ör. 01.04.2027 ya da Netleşmedi"')}${inp('bitis', 'Bitiş tarihi')}
      <label>Kazanma durumu<select data-app="${i}" data-f="kazanma">${KAZ.map(([x]) => `<option ${a.kazanma === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
      ${inp('tamam', 'Tamamlanma durumu')}
    </div></div>`;
}
function trackHtml(id) {
  const t = T(id) || { data: {} }, dt = t.data || {}, sn = dt.snotes || {}, cur = t.stage || 'degerlendirme', apps = dt.apps || [];
  const showApps = apps.length || t.stage === 'basvuruldu' || t.stage === 'sonuc';
  const noteBox = (k, open) => {
    const v = sn[k] || '';
    return `<details class="nbox" ${open ? 'open' : ''}><summary><b>${NOTE_T[k]}</b>${k === cur ? '<span class="tag blue">şu anki aşama</span>' : ''}<small>${v ? esc(v.slice(0, 70)) + (v.length > 70 ? '…' : '') : 'boş'}</small></summary>
      <textarea rows="4" data-note="${k}" placeholder="${esc(NOTE_T[k])}…">${esc(v)}</textarea>
      <div class="row"><button class="btn sm" data-undo="${k}">Geri al</button><button class="btn sm ghost" data-clear="${k}">Notu sil</button></div></details>`;
  };
  return `
  <div class="form">
    ${showApps ? `<section class="apps"><div class="apps-h"><h3>Başvuru bilgileri</h3><button class="btn sm" data-addapp>+ Başvuru ekle</button></div>${apps.map(appHtml).join('') || '<p class="muted small">Henüz başvuru bilgisi yok.</p>'}<datalist id="depts">${DEPTS.map(x => `<option value="${esc(x)}">`).join('')}</datalist></section>` : ''}
    <div class="notes"><h3>Notlar</h3>${STAGES.map(([k]) => noteBox(k, k === cur || !!sn[k])).join('')}
      ${t.note ? `<details class="nbox"><summary><b>Önceki genel not</b><small>${esc(t.note.slice(0, 70))}</small></summary><textarea rows="4" id="tNote">${esc(t.note)}</textarea></details>` : ''}</div>
    <div class="two"><label>İç tarih<input type="date" id="tDue" value="${esc(dt.due || '')}"></label><label>Bu tarihte ne olacak?<input id="tDueNote" value="${esc(dt.dueNote || '')}" placeholder="Ör. taslağı ortaklara gönder"></label></div>
    <label>Olası ortaklar<textarea id="tPartners" rows="3" placeholder="Kurum adları, ülke, iletişim durumu…">${esc(dt.partners || '')}</textarea></label>
    <fieldset class="checks"><legend>Kontrol listesi</legend>${CHECK.map(([k, l]) => `<label class="chk"><input type="checkbox" data-ck="${k}" ${dt.check && dt.check[k] ? 'checked' : ''}> ${esc(l)}</label>`).join('')}</fieldset>
    ${!showApps ? '<p class="muted small">Aşamayı “Başvuruldu” yaptığınızda burada başvuru bilgileri formu açılır.</p>' : ''}
    <p class="muted small">Yazdıklarınız otomatik kaydedilir ve tüm cihazlarınızda görünür.</p>
  </div>`;
}
function bindTrack(id) {
  const data = () => ({ ...((T(id) || {}).data || {}) });
  const body = $('#dBody');
  const setNote = (k, v) => { const d = data(); d.snotes = { ...(d.snotes || {}), [k]: v }; saveTrack(id, { data: d }); };
  body.querySelectorAll('[data-note]').forEach(ta => { ta.onfocus = () => UNDO.set(id + '|' + ta.dataset.note, ta.value); ta.oninput = () => { setNote(ta.dataset.note, ta.value); const sm = ta.closest('details').querySelector('summary small'); sm.textContent = ta.value ? ta.value.slice(0, 70) + (ta.value.length > 70 ? '…' : '') : 'boş'; }; });
  body.querySelectorAll('[data-undo]').forEach(b => b.onclick = () => { const k = b.dataset.undo, key = id + '|' + k, ta = body.querySelector(`[data-note="${k}"]`), prev = UNDO.get(key) || '';
    if (prev === ta.value) { toast('Geri alınacak değişiklik yok'); return; }
    UNDO.set(key, ta.value); ta.value = prev; setNote(k, prev); toast('Geri alındı (tekrar basarsanız ileri alır)'); });
  body.querySelectorAll('[data-clear]').forEach(b => b.onclick = () => { const k = b.dataset.clear, ta = body.querySelector(`[data-note="${k}"]`); if (!ta.value) return; UNDO.set(id + '|' + k, ta.value); ta.value = ''; setNote(k, ''); toast('Not silindi — “Geri al” ile geri getirebilirsiniz'); });
  const tn = $('#tNote'); if (tn) tn.oninput = e => saveTrack(id, { note: e.target.value });
  $('#tDue').onchange = e => { const d = data(); d.due = e.target.value || null; saveTrack(id, { data: d }); };
  $('#tDueNote').oninput = e => { const d = data(); d.dueNote = e.target.value; saveTrack(id, { data: d }); };
  $('#tPartners').oninput = e => { const d = data(); d.partners = e.target.value; saveTrack(id, { data: d }); };
  body.querySelectorAll('[data-ck]').forEach(c => c.onchange = () => { const d = data(); d.check = { ...(d.check || {}), [c.dataset.ck]: c.checked }; saveTrack(id, { data: d }); });
  body.querySelectorAll('[data-app]').forEach(el => {
    const h = () => { const d = data(); const apps = [...(d.apps || [])]; const i = +el.dataset.app; apps[i] = { ...apps[i], [el.dataset.f]: el.value }; d.apps = apps;
      const patch = { data: d }; if (id.startsWith('elle:') && el.dataset.f === 'cagri' && i === 0) patch.snapshot = { ...((T(id) || {}).snapshot || {}), title: el.value || 'Elle eklenen başvuru' };
      saveTrack(id, patch);
      if (el.dataset.f === 'kazanma') { const k = el.closest('.appcard').querySelector('.kz'); k.textContent = el.value; k.className = 'kz ' + (KAZC[el.value] || 'blue'); }
      if (el.dataset.f === 'proje') el.closest('.appcard').querySelector('.appcard-h b').textContent = el.value || 'Başvuru ' + (i + 1); };
    el.addEventListener(el.tagName === 'SELECT' ? 'change' : 'input', h);
  });
  const add = body.querySelector('[data-addapp]'); if (add) add.onclick = () => { const d = data(); d.apps = [...(d.apps || []), newApp(id, (T(id) || {}).decision)]; saveTrack(id, { data: d }, true); renderDrawer(); };
  body.querySelectorAll('[data-delapp]').forEach(b => b.onclick = () => {
    if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'Emin misiniz? Sil'; b.classList.add('danger'); setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = 'Sil'; b.classList.remove('danger'); } }, 4000); return; }
    const d = data(); d.apps = (d.apps || []).filter((_, i) => i !== +b.dataset.delapp); saveTrack(id, { data: d }, true); toast('Başvuru bilgisi silindi'); renderDrawer();
  });
}

// ortaklar (CORDIS)
const OTYPE = { PUB: 'Kamu', HES: 'Üniversite', REC: 'Araştırma', PRC: 'Şirket', OTH: 'Diğer' };
const nice = n => { n = String(n || '').trim(); if (n !== n.toUpperCase()) return n; return n.split(/\s+/).map(w => w.length <= 3 ? w : w[0] + w.slice(1).toLocaleLowerCase('en')).join(' '); };
async function partnersFor(a) {
  if (!(a.src === 'eu' && a.prog === 'HORIZON')) return `<p class="muted">Olası ortak listesi yalnızca Horizon çağrılarında CORDIS verisinden otomatik çıkarılıyor. Bu çağrı için ortakları elle araştırın ve “Takip ve notlar” sekmesine yazın.</p>${okUrl(a.url) ? `<p><a class="btn" href="${esc(a.url)}" target="_blank" rel="noopener noreferrer">Portalda ortak arayanlar ↗</a></p>` : ''}`;
  try {
    if (!PARTNERS) PARTNERS = sb.from('docs').select('data').eq('key', 'partners').maybeSingle().then(r => { if (r.error) throw r.error; return (r.data && r.data.data) || {}; });
    const P = await PARTNERS; const x = P.items && P.items[a.id];
    if (!x || !(x.projects || []).length) return '<p class="muted">CORDIS’te bu konuya yeterince benzeyen geçmiş proje bulunamadı.</p>';
    const li = (o, extra) => `<li><b>${esc(nice(o.name))}</b>${o.izmir ? ' <span class="tag new">İzmir</span>' : ''}<small>${esc([o.city, o.country].filter(Boolean).join(', '))} · ${esc(OTYPE[o.type] || o.type || '')}${o.n > 1 ? ' · ' + Number(o.n) + ' benzer proje' : ''}${extra ? ' · ' + esc(extra) : ''}</small></li>`;
    const sec = (t, arr, f) => arr && arr.length ? `<div class="psec"><h4>${t}</h4><ul class="plist">${arr.map(f).join('')}</ul></div>` : '';
    return sec('Benzer geçmiş projeler', x.projects, p => `<li><a href="https://cordis.europa.eu/project/id/${encodeURIComponent(p.id)}" target="_blank" rel="noopener noreferrer"><b>${esc(p.acr)}</b></a> ${esc(nice(p.title))}<small>${esc(p.start || '')} · ${esc(p.topic || '')}</small></li>`)
      + sec('İzmir ve Türkiye’den', x.tr, o => li(o)) + sec('İBB’nin eski ortakları', x.ibb, o => li(o, (o.with || []).length ? 'İBB ile: ' + o.with.join(', ') : ''))
      + sec('Diğer ülkelerden kamu kurumları', x.pub, o => li(o)) + sec('Bu alanda sık koordinatörler', x.coord, o => li(o))
      + `<p class="muted small">Kaynak: CORDIS Horizon Europe açık verisi${P.cordisDate ? ' (' + esc(fmt(P.cordisDate)) + ')' : ''}. Liste bu konuya metin olarak en çok benzeyen geçmiş projelerdeki kurumlardan oluşur; başvuracakları anlamına gelmez.</p>`;
  } catch (e) { PARTNERS = null; return '<p class="muted">Ortak verisi yüklenemedi.</p>'; }
}

// ---------------------------------------------------------------- TAKİBİM
function renderTrack() {
  const all = [...TRACKS.values()].filter(t => t.stage && t.decision !== 'gec');
  const info = t => { const it = ITEMS.find(i => i.id === t.call_id); return { it, title: it ? it.title : t.snapshot.title || t.call_id, dl: it ? it.deadline : t.snapshot.deadline, sub: it ? [it.org || it.programme, it.code].filter(Boolean).join(' · ') : [t.snapshot.programme, t.snapshot.code].filter(Boolean).join(' · ') }; };
  const col = (k, l) => { const L = all.filter(t => t.stage === k).sort((a, b) => String(info(a).dl || '9').localeCompare(info(b).dl || '9'));
    return `<section class="kcol"><h3>${l} <span>${L.length}</span></h3>${L.map(t => { const f = info(t), n = days(f.dl), ck = Object.values((t.data || {}).check || {}).filter(Boolean).length;
      return `<button class="kcard" data-open="${esc(t.call_id)}"><span class="tag ${t.decision === 'basvur' ? 'green' : 'amber'}">${esc(DEC[t.decision] || 'Takipte')}</span><b>${esc(f.title)}</b><small>${esc(f.sub)}</small>
        <span class="kmeta"><span class="${n != null && n <= 7 && n >= 0 ? 'red' : ''}">${f.dl ? esc(fmtS(f.dl)) + ' · ' + esc(left(n)) : 'tarih yok'}</span>${((t.data || {}).apps || []).length ? `<span>${t.data.apps.length} başvuru</span>` : ''}<span>✓ ${ck}/${CHECK.length}</span></span></button>`; }).join('') || '<p class="empty-s">—</p>'}</section>`; };
  $('#main').innerHTML = `<div class="phead"><div><h1>Takibim</h1><p class="muted">Karar verdiğiniz çağrılar. Aşamayı çağrının içindeki aşama çubuğundan değiştirin.</p></div>
    <button class="btn" id="icsAll">Tarihleri takvime aktar (.ics)</button></div>
    ${all.length ? `<div class="kanban">${STAGES.map(([k, l]) => col(k, l)).join('')}</div>` : '<div class="empty">Henüz takibinizde çağrı yok. Çağrılar sayfasında bir çağrıya “Başvur” ya da “Ortak” deyin.</div>'}`;
  $$('#main [data-open]').forEach(b => b.onclick = () => openDrawer(b.dataset.open));
  $('#icsAll').onclick = downloadIcs;
}

// ---------------------------------------------------------------- BAŞVURULARIM
const AF = { q: '', kaz: '', sor: '' };
function allApps() {
  const out = [];
  for (const t of TRACKS.values()) for (const [i, a] of ((t.data || {}).apps || []).entries()) out.push({ ...a, _id: t.call_id, _i: i });
  return out;
}
function renderApps() {
  const all = allApps(), q = AF.q.trim().toLocaleLowerCase('tr');
  const list = all.filter(a => (!AF.kaz || a.kazanma === AF.kaz) && (!AF.sor || a.sorumlu === AF.sor) && (!q || APPF.some(([f]) => String(a[f] || '').toLocaleLowerCase('tr').includes(q))));
  const sors = [...new Set(all.map(a => a.sorumlu).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'tr'));
  const cnt = k => all.filter(a => a.kazanma === k).length;
  $('#main').innerHTML = `<div class="phead"><div><h1>Başvurularım</h1><p class="muted">Başvurulan projelerin künyesi. Bir satıra tıklayınca bilgileri düzenleyebilirsiniz.</p></div>
    <div class="row"><button class="btn" id="copyX" ${list.length ? '' : 'disabled'}>Excel için kopyala</button><button class="btn" id="csvX" ${list.length ? '' : 'disabled'}>CSV indir</button><button class="btn pri" id="addManual">+ Elle başvuru ekle</button></div></div>
  <div class="kzbar">${KAZ.map(([k, c]) => `<button class="kzchip ${c} ${AF.kaz === k ? 'on' : ''}" data-kz="${esc(k)}"><b>${cnt(k)}</b>${esc(k)}</button>`).join('')}</div>
  <div class="filters card"><input type="search" id="aq" placeholder="Ara: proje, çağrı, birim…" value="${esc(AF.q)}">
    <select id="asor"><option value="">Tüm sorumlular</option>${sors.map(x => `<option ${AF.sor === x ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select>
    <span class="muted small">${list.length} başvuru</span></div>
  ${list.length ? `<div class="card tablewrap xscroll"><table class="tbl apptbl"><thead><tr>${APPF.map(([, l]) => `<th>${l}</th>`).join('')}</tr></thead><tbody>
    ${list.map(a => `<tr data-open="${esc(a._id)}">${APPF.map(([f]) => f === 'kazanma' ? `<td><span class="kz ${KAZC[a.kazanma] || 'blue'}">${esc(a.kazanma || '')}</span></td>` : `<td${f === 'proje' ? ' class="t"' : ''}>${f === 'proje' ? `<b>${esc(a.proje || '—')}</b>` : esc(a[f] || '')}</td>`).join('')}</tr>`).join('')}
  </tbody></table></div>` : `<div class="empty">${all.length ? 'Bu filtreye uyan başvuru yok.' : 'Henüz başvuru bilgisi yok. Takip ettiğiniz bir çağrıyı “Başvuruldu” aşamasına aldığınızda ya da “Elle başvuru ekle” ile buraya düşer.'}</div>`}`;
  $('#aq').oninput = e => { AF.q = e.target.value; const p = e.target.selectionStart; renderApps(); const n = $('#aq'); n.focus(); n.setSelectionRange(p, p); };
  $('#asor').onchange = e => { AF.sor = e.target.value; renderApps(); };
  $$('[data-kz]').forEach(b => b.onclick = () => { AF.kaz = AF.kaz === b.dataset.kz ? '' : b.dataset.kz; renderApps(); });
  $$('#main tr[data-open]').forEach(tr => tr.onclick = () => { openDrawer(tr.dataset.open); DTAB = 'takip'; renderDrawer(); });
  const rows = () => [APPF.map(x => x[1]), ...list.map(a => APPF.map(([f]) => String(a[f] || '').replace(/[\t\r\n]+/g, ' ')))];
  $('#copyX').onclick = async () => { const txt = rows().map(r => r.join('\t')).join('\r\n'); try { await navigator.clipboard.writeText(txt); toast('Kopyalandı — Excel’de bir hücreye yapıştırın'); } catch (e) { toast('Kopyalanamadı; CSV indirmeyi deneyin', true); } };
  $('#csvX').onclick = () => { const q = v => /[;"\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; const txt = '﻿' + rows().map(r => r.map(q).join(';')).join('\r\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([txt], { type: 'text/csv;charset=utf-8' })); a.download = 'basvurularim-' + TODAY_S + '.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); };
  $('#addManual').onclick = () => { const id = 'elle:' + rid(); TRACKS.set(id, { call_id: id, user_id: USER.id, decision: 'ortak', stage: 'basvuruldu', dept: null, note: null, data: {}, snapshot: { title: 'Elle eklenen başvuru' } });
    const app = newApp(id, 'ortak'); app.cagri = ''; saveTrack(id, { data: { apps: [app] } }, true); openDrawer(id); DTAB = 'takip'; renderDrawer(); renderApps(); };
}

// ---------------------------------------------------------------- TAKVİM
function calEvents() {
  const ev = [];
  for (const t of TRACKS.values()) {
    if (!t.stage || t.decision === 'gec') continue;
    const it = ITEMS.find(i => i.id === t.call_id); const title = it ? it.title : t.snapshot.title; const dl = it ? it.deadline : t.snapshot.deadline;
    if (dl) ev.push({ d: dl, title, id: t.call_id, k: 'dl' });
    if (t.data && t.data.due) ev.push({ d: t.data.due, title: (t.data.dueNote ? t.data.dueNote + ' — ' : '') + title, id: t.call_id, k: 'due' });
  }
  if (PREFS.calAday) for (const it of relevant()) if (!T(it.id) && verdictOf(it).v === 'aday' && it.deadline) ev.push({ d: it.deadline, title: it.title, id: it.id, k: 'aday' });
  return ev;
}
function renderCal() {
  const m = CALMONTH, first = new Date(m.getFullYear(), m.getMonth(), 1), startDow = (first.getDay() + 6) % 7, nDays = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate();
  const ev = calEvents(), by = {}; ev.forEach(e => (by[e.d] = by[e.d] || []).push(e));
  let cells = ''; for (let i = 0; i < startDow; i++) cells += '<div class="cday out"></div>';
  for (let d = 1; d <= nDays; d++) { const ds = ymd(new Date(m.getFullYear(), m.getMonth(), d)); const E = by[ds] || [];
    cells += `<div class="cday${ds === TODAY_S ? ' today' : ''}"><span class="cnum">${d}</span>${E.slice(0, 4).map(e => `<button class="cev ${e.k}" data-open="${esc(e.id)}" title="${esc(e.title)}">${esc(e.title)}</button>`).join('')}${E.length > 4 ? `<small>+${E.length - 4}</small>` : ''}</div>`; }
  const upcoming = ev.filter(e => e.d >= TODAY_S).sort((a, b) => a.d.localeCompare(b.d)).slice(0, 12);
  $('#main').innerHTML = `<div class="phead"><div><h1>Takvim</h1><p class="muted">Takibinizdeki çağrıların son başvuru tarihleri ve iç tarihleriniz.</p></div>
    <div class="row"><label class="chk"><input type="checkbox" id="calAday" ${PREFS.calAday ? 'checked' : ''}> “Başvuru sahibi olun” önerilenleri de göster</label><button class="btn" id="icsAll">Outlook / Google takvime aktar (.ics)</button></div></div>
  <div class="grid-cal"><section class="card cal">
    <div class="cal-h"><button class="icon" id="pm" aria-label="Önceki ay">‹</button><h2>${AY[m.getMonth()]} ${m.getFullYear()}</h2><button class="icon" id="nm" aria-label="Sonraki ay">›</button></div>
    <div class="cgrid">${GUN.map(g => `<div class="cdow">${g}</div>`).join('')}${cells}</div>
    <div class="legend"><span><i class="lg dl"></i>Son başvuru</span><span><i class="lg due"></i>İç tarih</span>${PREFS.calAday ? '<span><i class="lg aday"></i>Önerilen (takipte değil)</span>' : ''}</div></section>
  <section class="card"><div class="card-h"><h2>Yaklaşanlar</h2></div>${upcoming.length ? `<ul class="list">${upcoming.map(e => `<li data-open="${esc(e.id)}"><span class="dl ${days(e.d) <= 7 ? 'red' : ''}"><b>${esc(fmtS(e.d))}</b><small>${esc(left(days(e.d)))}</small></span><div><b>${esc(e.title)}</b><small>${e.k === 'due' ? 'İç tarih' : e.k === 'aday' ? 'Önerilen çağrı' : 'Son başvuru'}</small></div></li>`).join('')}</ul>` : '<p class="empty-s">Yaklaşan tarih yok.</p>'}</section></div>`;
  $('#pm').onclick = () => { CALMONTH = new Date(m.getFullYear(), m.getMonth() - 1, 1); renderCal(); };
  $('#nm').onclick = () => { CALMONTH = new Date(m.getFullYear(), m.getMonth() + 1, 1); renderCal(); };
  $('#calAday').onchange = e => { PREFS.calAday = e.target.checked; savePrefs(); renderCal(); };
  $$('#main [data-open]').forEach(b => b.onclick = () => openDrawer(b.dataset.open));
  $('#icsAll').onclick = downloadIcs;
}
function downloadIcs() {
  const ev = calEvents().filter(e => e.k !== 'aday');
  if (!ev.length) { toast('Aktarılacak tarih yok', true); return; }
  const icsEsc = s => String(s).replace(/[\\;,]/g, m => '\\' + m).replace(/\n/g, '\\n');
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Hibe Radari//TR', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:Hibe Radarı'];
  for (const e of ev) {
    const d = e.d.replace(/-/g, ''), nd = ymd(new Date(pd(e.d).getTime() + 864e5)).replace(/-/g, '');
    const it = ITEMS.find(i => i.id === e.id);
    lines.push('BEGIN:VEVENT', `UID:${icsEsc(e.k + '-' + e.id)}@hibe-radari`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${d}`, `DTEND;VALUE=DATE:${nd}`,
      `SUMMARY:${icsEsc((e.k === 'due' ? 'İç tarih: ' : 'Son başvuru: ') + e.title)}`, it && okUrl(it.url) ? `URL:${it.url}` : '', 'BEGIN:VALARM', 'TRIGGER:-P3D', 'ACTION:DISPLAY', 'DESCRIPTION:Hibe Radarı hatırlatma', 'END:VALARM', 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  const blob = new Blob([lines.filter(Boolean).join('\r\n')], { type: 'text/calendar' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'hibe-radari-takvim.ics'; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  toast(ev.length + ' tarih aktarıldı; dosyayı Outlook’ta açın');
}

// ---------------------------------------------------------------- AYARLAR
function renderSettings() {
  $('#main').innerHTML = `<div class="phead"><div><h1>Ayarlar</h1><p class="muted">${esc(USER.email)} olarak giriş yaptınız.</p></div></div>
  <div class="grid2">
    <section class="card pad"><h2>Profil</h2><p class="muted small">Çağrılar hangi kuruma göre süzülsün?</p>
      <label class="radio"><input type="radio" name="prof" value="ibb" ${PREFS.prof === 'ibb' ? 'checked' : ''}> İzmir Büyükşehir Belediyesi (yalnızca başvurabileceği ya da ortak olabileceği çağrılar)</label>
      <label class="radio"><input type="radio" name="prof" value="all" ${PREFS.prof !== 'ibb' ? 'checked' : ''}> Tüm açık çağrılar</label>
      <h2 style="margin-top:18px">Gösterilmeyen kaynaklar</h2>
      ${(PREFS.blocked || []).length ? `<ul class="list plain">${PREFS.blocked.map(k => `<li><span>${esc(k)}</span><button class="btn sm" data-unblock="${esc(k)}">Tekrar göster</button></li>`).join('')}</ul>` : '<p class="muted small">Yok.</p>'}
    </section>
    <section class="card pad"><h2>Şifre</h2>
      <form id="pwForm" class="form"><label>Yeni şifre<input type="password" id="pw1" autocomplete="new-password" minlength="10" required></label><label>Yeni şifre (tekrar)<input type="password" id="pw2" autocomplete="new-password" minlength="10" required></label><button class="btn pri">Şifreyi değiştir</button><p class="small" id="pwMsg"></p></form>
      <h2 style="margin-top:18px">Veriler</h2>
      <div class="row"><button class="btn" id="exp">Kayıtlarımı indir (yedek)</button>${oldLocal() ? '<button class="btn" id="imp">Bu tarayıcıdaki eski kayıtları aktar</button>' : ''}</div>
      <h2 style="margin-top:18px">Oturum</h2><button class="btn danger" id="out2">Çıkış yap</button>
    </section>
  </div>`;
  $$('input[name=prof]').forEach(r => r.onchange = () => { PREFS.prof = r.value; savePrefs(); toast('Profil değişti'); renderHead(); });
  $$('[data-unblock]').forEach(b => b.onclick = () => { PREFS.blocked = PREFS.blocked.filter(x => x !== b.dataset.unblock); savePrefs(); renderSettings(); });
  $('#pwForm').onsubmit = async e => { e.preventDefault(); const a = $('#pw1').value, b = $('#pw2').value; const m = $('#pwMsg');
    if (a !== b) { m.textContent = 'Şifreler aynı değil.'; return; }
    const { error } = await sb.auth.updateUser({ password: a }); m.textContent = error ? 'Değiştirilemedi: ' + error.message : 'Şifre değiştirildi.'; if (!error) e.target.reset(); };
  $('#exp').onclick = () => { const blob = new Blob([JSON.stringify({ tracks: [...TRACKS.values()], prefs: PREFS }, null, 1)], { type: 'application/json' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'hibe-radari-yedek-' + TODAY_S + '.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); };
  const im = $('#imp'); if (im) im.onclick = doImport;
  $('#out2').onclick = signOut;
}
async function signOut() { await sb.auth.signOut(); }
$('#out').onclick = signOut;

// eski tarayıcı kayıtları (localStorage) → hesap
function oldLocal() { try { const o = JSON.parse(localStorage.getItem('hibeRadari.v1') || 'null'); return o && (Object.keys(o.fav || {}).length || Object.keys(o.notes || {}).length || Object.keys(o.rev || {}).length) ? o : null; } catch (e) { return null; } }
function oldLocalSummary() { const o = oldLocal(); return `${Object.keys(o.fav || {}).length} favori, ${Object.keys(o.notes || {}).length} not, ${Object.keys(o.rev || {}).length} incelendi işareti`; }
async function doImport() {
  const o = oldLocal(); if (!o) return;
  const rows = new Map();
  const get = id => rows.get(id) || (rows.set(id, { user_id: USER.id, call_id: id, decision: null, stage: null, dept: null, note: null, data: {}, snapshot: {} }), rows.get(id));
  for (const [id, f] of Object.entries(o.fav || {})) { const r = get(id); r.stage = 'degerlendirme'; r.decision = 'ortak'; r.snapshot = { title: f.title, deadline: f.deadline, url: f.url, programme: f.programme, code: f.code, prog: f.prog }; }
  for (const id of Object.keys(o.rev || {})) { const r = get(id); if (!r.stage) r.decision = 'gec'; }
  for (const id of Object.keys(o.hid || {})) { const r = get(id); if (!r.stage) r.decision = 'gec'; }
  for (const [id, n] of Object.entries(o.notes || {})) { if (id.startsWith('g:')) continue; get(id).note = n; }
  for (const r of rows.values()) { const it = ITEMS.find(i => i.id === r.call_id); if (it) r.snapshot = snapshotOf(it); const ex = TRACKS.get(r.call_id); if (ex) { r.decision = ex.decision || r.decision; r.stage = ex.stage || r.stage; r.note = [ex.note, r.note].filter(Boolean).join('\n'); } }
  const list = [...rows.values()];
  if (list.length) { const { error } = await sb.from('tracks').upsert(list, { onConflict: 'user_id,call_id' }); if (error) { toast('Aktarılamadı: ' + error.message, true); return; } }
  list.forEach(r => TRACKS.set(r.call_id, r));
  PREFS.blocked = [...new Set([...(PREFS.blocked || []), ...Object.keys(o.blk || {})])]; PREFS.imported = true; savePrefs();
  toast(list.length + ' kayıt hesabınıza aktarıldı'); render();
}

// ---------------------------------------------------------------- güncelle (canlı AB taraması)
async function sediaLive() {
  const fd = () => { const f = new FormData();
    f.append('query', new Blob([JSON.stringify({ bool: { must: [{ terms: { type: ['1'] } }, { terms: { status: ['31094501', '31094502'] } }] } })], { type: 'application/json' }));
    f.append('languages', new Blob([JSON.stringify(['en'])], { type: 'application/json' }));
    f.append('sort', new Blob([JSON.stringify({ order: 'ASC', field: 'deadlineDate' })], { type: 'application/json' })); return f; };
  const j1 = await fetch(SEDIA + '1', { method: 'POST', body: fd() }).then(r => r.json());
  const pages = Math.min(20, Math.ceil((j1.totalResults || 0) / 100));
  const rest = await Promise.all(Array.from({ length: Math.max(0, pages - 1) }, (_, i) => fetch(SEDIA + (i + 2), { method: 'POST', body: fd() }).then(r => r.json()).catch(() => ({ results: [] }))));
  return [j1, ...rest].flatMap(j => j.results || []);
}
$('#refresh').onclick = async () => {
  const b = $('#refresh'); b.disabled = true; b.classList.add('spin');
  let liveNew = 0, euOk = true;
  try {
    const known = new Set(ITEMS.map(i => i.id));
    for (const x of await sediaLive()) {
      const md = x.metadata || {}; const id = (md.identifier || [])[0]; if (!id) continue; const key = 'eu:' + id; if (known.has(key)) continue;
      const dls = (md.deadlineDate || []).map(d => d.slice(0, 10)).filter(d => d >= TODAY_S).sort(); if (!dls.length) continue;
      if (/^ERC-/.test(id) || /MSCA-\d{4}-PF/.test(id) || /EIC.*ACCELERATOR/.test(id)) continue;
      const pre = id.split('-')[0].toUpperCase(), st = (md.startDate || [''])[0].slice(0, 10) || null;
      LIVE.push({ id: key, src: 'eu', kind: 'topic', live: true, title: (md.title || [id])[0], code: id, call: (md.callIdentifier || [''])[0] || '', callTitle: '', programme: pre, prog: pre, start: st, deadline: dls[0], deadlines: dls,
        status: (md.status || [])[0] === '31094501' || (st && st > TODAY_S) ? 'forthcoming' : 'open', action: (md.typesOfAction || []).join(' / '),
        url: 'https://ec.europa.eu/info/funding-tenders/opportunities/portal/screen/opportunities/topic-details/' + id.toLowerCase(), tr: PROG_TR[pre] || 'hayir', tags: ['Canlı'], summary: '', budget: '',
        fit: 'kontrol', fitWhy: 'Canlı taramada bulundu; uygunluk değerlendirmesi sabahki taramayla gelecek', regionOk: true, firstSeen: TODAY_S });
      known.add(key); liveNew++;
    }
  } catch (e) { euOk = false; }
  try { await Promise.all([loadDocs(), loadUser()]); } catch (e) { toast('Veriler yenilenemedi: ' + (e.message || e), true); }
  b.disabled = false; b.classList.remove('spin'); render();
  toast(euOk ? (liveNew ? liveNew + ' yeni AB konusu bulundu (ayrıntısı sabah gelecek)' : 'Güncel — sabahki taramadan sonra yeni AB çağrısı yok') : 'Veriler yenilendi (AB portalına şu an ulaşılamadı)');
};

// menü
$('#menuBtn').onclick = e => { e.stopPropagation(); const m = $('#menu'); const o = m.classList.toggle('open'); $('#menuBtn').setAttribute('aria-expanded', o); };
document.addEventListener('click', e => { if (!e.target.closest('#menu')) { $('#menu').classList.remove('open'); $('#menuBtn').setAttribute('aria-expanded', false); } });
$$('.dd a').forEach(a => a.addEventListener('click', () => $('#menu').classList.remove('open')));

// ---------------------------------------------------------------- aç
start();
