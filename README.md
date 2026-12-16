# MME — Mulyana Music Editing (Rilis 1 · v1.0.1)

Aplikasi web (PWA) untuk band live, tim worship, dan latihan musik: bank lagu, impor & analisis beat map, multitrack + mixer, click & aba-aba ke in-ear (output split), loop/vamp tepat di bar, chord & lirik yang ikut lagu, setlist per acara, Mode panggung, sinkron tampilan antarperangkat, dan Siapkan offline.

## Isi folder ini (= isi repository GitHub)

```
index.html            halaman aplikasi
manifest.webmanifest  identitas PWA
sw.js                 service worker (aset offline; Apps Script & Supabase tidak di-cache)
css/app.css           tampilan Studio Rack Dark
js/config.js          ← ISI 3 nilai publik: SUPABASE_URL, SUPABASE_ANON_KEY, GAS_URL
js/app.js             titik masuk
js/core/              mesin audio, data lokal (IndexedDB/OPFS), sinkron, live, router, UI
js/pages/             halaman: beranda, lagu, impor, arrange/mixer/chart/info, acara, panggung, ikut, tim, pengaturan
js/ana.js, chart.js   analisis tempo/beat map & parser chart
js/ai-setup.js        modul Penyedia AI (Admin)
js/vendor/supabase.js supabase-js 2.120 (lokal, tanpa CDN)
fonts/ img/ audio/    Barlow, ikon, aba-aba suara (Inggris & Indonesia)
PANDUAN-INSTALASI.md  panduan lengkap untuk orang awam
```

Berkas backend (`Kode.gs`, `Supabase.gs`, `Sync.gs`, `AI.gs`, `appsscript.json`) dan `SETUP_SUPABASE.sql` diberikan terpisah dan **tidak** dimasukkan ke repository ini.

## Mulai cepat

1. Supabase: jalankan `SETUP_SUPABASE.sql` di SQL Editor.
2. Apps Script: tempel 5 berkas backend, isi Script Properties (`SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `ADMIN_EMAIL`), jalankan `setupAppEnvironment`, deploy sebagai Aplikasi web (Saya / Siapa saja).
3. Isi `js/config.js`, push folder ini ke GitHub, aktifkan GitHub Pages (main / root).
4. Login memakai username + sandi (akun dibuat Admin di menu Tim). Login Google opsional: aktifkan di Supabase (redirect `https://REF.supabase.co/auth/v1/callback`).

Detail langkah demi langkah: **PANDUAN-INSTALASI.md**.

Tanpa mengisi `js/config.js`, aplikasi berjalan dalam **Mode Demo** (data contoh di perangkat, tanpa login) — cocok untuk mencoba.

## Teknologi

JavaScript modul ES tanpa build step · Web Audio (penjadwal di Web Worker) · IndexedDB + OPFS · Supabase (Auth, Postgres + RLS, Storage, Realtime) · Google Apps Script (REST API tulis, kunci di Script Properties) · GitHub Pages.

---

© 2026 MME · created by **RM Digital Studio**
