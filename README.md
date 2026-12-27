# Moelyana Music Editing (v1.3.0)

Aplikasi web (PWA) untuk band live, tim worship, dan latihan musik: bank lagu, impor & analisis beat map, multitrack + mixer, click & aba-aba ke in-ear (output split), loop/vamp tepat di bar, chord & lirik yang ikut lagu (chord light), setlist per acara, Mode Panggung, sinkron tampilan antarperangkat, Siapkan offline, dan Pisahkan instrumen (AI) langsung di browser.

Halaman lagu punya 5 langkah edit: **Lagu & Track** (tempo, ketukan 1, pola click per genre, click sebelum ketukan 1), **Chord & Lirik** (tempel & rapikan, cari di Google, deteksi chord dari audio, dan **Samakan dengan AI** yang menyusun bagian lagu dan chord per bar dari teks tempelan + audio), **Penanda Bagian** (tombol M, seret di garis waktu) **Klik & Aba-aba** per bagian, dan **Aransemen** (iringan otomatis dari chord, susun ulang bagian jadi lagu baru, rekam track, unduh WAV/MIDI).

## Isi folder ini (= isi repository GitHub)

```
index.html            halaman aplikasi
manifest.webmanifest  identitas PWA
sw.js                 service worker (aset offline; Apps Script & Supabase tidak di-cache)
vercel.json           header COOP/COEP untuk pisah.html (CPU multi-thread di Vercel)
pisah.html            halaman Pisahkan instrumen (AI)
css/app.css           tampilan Studio Rack Dark
js/config.js          ← ISI 3 nilai publik: SUPABASE_URL, SUPABASE_ANON_KEY, GAS_URL
js/app.js             titik masuk
js/core/              mesin audio, data lokal (IndexedDB/OPFS), sinkron, live, router, UI
js/pages/             halaman: beranda, lagu (studio 5 langkah), impor, acara, panggung, ikut, tim, pengaturan
js/stem/              pemisah instrumen: worker HT-Demucs (onnxruntime-web, WebGPU/CPU), Ogg Opus
js/ana.js, chart.js   analisis tempo/beat map & parser chart
js/chord-worker.js    deteksi chord dari audio (perkiraan, per bar)
js/ai-setup.js        modul Penyedia AI (Admin)
js/vendor/supabase.js supabase-js 2.120 (lokal, tanpa CDN)
fonts/ img/ audio/    Barlow, ikon, aba-aba suara (Inggris & Indonesia), audio/instrumen/ = suara instrumen virtual (FluidR3, MIT)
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

JavaScript modul ES tanpa build step · Web Audio (penjadwal di Web Worker) · IndexedDB + OPFS · Supabase (Auth, Postgres + RLS, Storage, Realtime) · Google Apps Script (REST API tulis, kunci di Script Properties) · Vercel atau GitHub Pages · onnxruntime-web 1.31 (MIT) + model HT-Demucs 6 stem (MIT, diunduh dari Hugging Face saat pertama dipakai, ±285 MB).

---

© 2026 Moelyana Music Editing · created by **RM Digital Studio**
