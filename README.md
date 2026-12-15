# Hibe Radarı

Kurumların (belediye, kamu, STK, üniversite, şirket) başvurabileceği ya da ortak olabileceği hibe çağrılarını tek yerde izlemek için kişisel bir pano.

- **Toplayıcı:** `collector/collect.py`. AB Funding & Tenders Portalı ve ab-ilan.com'dan açık çağrıları toplar. Her gün 07:00'de (Türkiye saati) kendiliğinden çalışır; Actions sekmesinden "Topla ve yayınla" → "Run workflow" ile elle de başlatılabilir.
- **Veri:** `docs/data/calls.json` (sitenin okuduğu liste), `state/store.json` (toplayıcının hafızası; daha önce görülen ilanlar tekrar işlenmez).

Favoriler, notlar, "incelendi" ve "gizle" işaretleri sitede değil, kullanıcının tarayıcısında saklanır.

## Yapı (Aralık 2026)

- **Site:** `docs/` (GitHub Pages). Giriş ekranı + kontrol paneli. Kaynak kod `app-src/main.js`; değiştirince `sh app-src/build.sh` ile `docs/js/app.js` derlenir.
- **Veriler:** Supabase (Frankfurt). Çağrılar, ortak verisi ve toplayıcı durumu `docs` tablosunda; kararlar ve notlar `tracks`, ayarlar `prefs` tablosunda. Hepsi yalnızca giriş yapan kullanıcıya açık (RLS). Herkese açık depoda veri tutulmaz.
- **Toplayıcı:** `collector/collect.py` her sabah GitHub Actions'ta çalışır, sonucu Supabase'e yazar (`SUPABASE_SECRET_KEY` depo sırrı).

