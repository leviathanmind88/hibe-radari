# Hibe Radarı

Kurumların (belediye, kamu, STK, üniversite, şirket) başvurabileceği ya da ortak olabileceği hibe çağrılarını tek yerde izlemek için kişisel bir pano.

- **Site:** `docs/index.html` + `docs/js/app.js` (GitHub Pages). Ana sayfa üç boyutlu bir şehir: ENTER → cadde → Çağrılar / Favoriler dükkânları. Sol üstteki fener tüm kaynakları yeniden tarar. Eski düz görünüm: `docs/klasik.html`.
- **Şehir:** `city-src/city.js` (Three.js). Değiştirince `sh city-src/build.sh` ile `docs/js/city.min.js` yeniden derlenir.
- **Toplayıcı:** `collector/collect.py`. AB Funding & Tenders Portalı ve ab-ilan.com'dan açık çağrıları toplar. Her gün 07:00'de (Türkiye saati) kendiliğinden çalışır; Actions sekmesinden "Topla ve yayınla" → "Run workflow" ile elle de başlatılabilir.
- **Veri:** `docs/data/calls.json` (sitenin okuduğu liste), `state/store.json` (toplayıcının hafızası; daha önce görülen ilanlar tekrar işlenmez).

Favoriler, notlar, "incelendi" ve "gizle" işaretleri sitede değil, kullanıcının tarayıcısında saklanır.
