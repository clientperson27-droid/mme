/* Service Worker Moelyana Music Editing: aset aplikasi disimpan untuk offline. Panggilan Apps Script & Supabase TIDAK pernah di-cache. */
const VERSI = 'mme-1.2.3-d3511d92';
const ASET = ["./","./audio/cues-en.json","./audio/cues-id.json","./css/app.css","./fonts/barlow-condensed-latin-500-normal.woff2","./fonts/barlow-condensed-latin-600-normal.woff2","./fonts/barlow-condensed-latin-700-normal.woff2","./fonts/barlow-latin-400-normal.woff2","./fonts/barlow-latin-500-normal.woff2","./fonts/barlow-latin-600-normal.woff2","./fonts/barlow-latin-700-normal.woff2","./img/apple-touch-icon.png","./img/favicon.png","./img/icon-192.png","./img/icon-512.png","./img/icon-maskable-512.png","./img/rm-digital-studio.png","./index.html","./js/ai-setup.js","./js/ana-worker.js","./js/ana.js","./js/app.js","./js/chart.js","./js/chord-worker.js","./js/config.js","./js/core/api.js","./js/core/berkas.js","./js/core/chartview.js","./js/core/cloud.js","./js/core/db.js","./js/core/engine.js","./js/core/garis.js","./js/core/gitar.js","./js/core/ikon.js","./js/core/live.js","./js/core/mix.js","./js/core/muat.js","./js/core/nada.js","./js/core/pan.js","./js/core/pemain.js","./js/core/peta.js","./js/core/pola.js","./js/core/router.js","./js/core/samakan.js","./js/core/sesi.js","./js/core/setelan.js","./js/core/suara.js","./js/core/tempel.js","./js/core/tempo.js","./js/core/transport.js","./js/core/ui.js","./js/core/util.js","./js/limiter-worklet.js","./js/pages/acara.js","./js/pages/arranger.js","./js/pages/bersama.js","./js/pages/dasar.js","./js/pages/edit.js","./js/pages/eq.js","./js/pages/hapus.js","./js/pages/ikut.js","./js/pages/komponen.js","./js/pages/lagu.js","./js/pages/langkah-aba.js","./js/pages/langkah-chart.js","./js/pages/langkah-penanda.js","./js/pages/langkah-track.js","./js/pages/panggung.js","./js/pages/pengaturan.js","./js/pages/pisah-hasil.js","./js/pages/semua.js","./js/pages/tim.js","./js/stem/ogg.js","./js/stem/pemisah.worker.js","./js/stem/pisah.js","./js/vendor/signalsmith-stretch.js","./js/vendor/supabase.js","./manifest.webmanifest","./pisah.html"];
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSI).then(c => c.addAll(ASET.map(u => new Request(u, { cache: 'reload' }))))); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== VERSI).map(x => caches.delete(x)))).then(() => self.clients.claim())); });
self.addEventListener('message', e => { if (e.data === 'lewati') self.skipWaiting(); });
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== self.location.origin) return;          // script.google.com, *.supabase.co: langsung ke jaringan
  const utama = r.mode === 'navigate' && !/\.html$/.test(u.pathname) || /\/index\.html$/.test(u.pathname);   // pisah.html dsb. disimpan dengan namanya sendiri
  const simpan = res => { if (res && res.ok && res.type === 'basic') { const c = res.clone(); caches.open(VERSI).then(x => x.put(utama ? './index.html' : r, c)); } return res; };
  if (r.mode === 'navigate' || /\/js\/config\.js$/.test(u.pathname)) {       // halaman & konfigurasi: jaringan dulu, cadangan offline
    e.respondWith(fetch(r).then(simpan).catch(() => caches.match(utama ? './index.html' : r, { ignoreSearch: true })));
    return;
  }
  // aset lain: tampil dari cache seketika, diperbarui di latar (berlaku di pembukaan berikutnya)
  e.respondWith(caches.match(r, { ignoreSearch: true }).then(hit => { const net = fetch(r).then(simpan).catch(() => hit); return hit || net; }));
});
