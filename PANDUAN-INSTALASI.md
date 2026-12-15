# Panduan Instalasi MME (Mulyana Music Editing) · Rilis 1 · v1.0.0

MME adalah aplikasi web (PWA) untuk band live, tim worship, dan latihan musik: bank lagu, setlist per acara, click dan aba-aba ke in-ear, backing track multitrack, chord & lirik yang ikut lagu, dan Mode panggung yang tetap jalan tanpa internet.

Panduan ini untuk orang awam. Kerjakan dari atas ke bawah di **laptop/komputer**. Perkiraan waktu: **60–90 menit**.

---

## 0. Yang perlu disiapkan

| Yang disiapkan | Keterangan |
|---|---|
| Akun Google | Menjadi pemilik backend Apps Script dan login Admin pertama |
| Akun [Supabase](https://supabase.com) | Database, login, penyimpanan audio, dan sinkron live (paket gratis cukup untuk uji coba) |
| Akun [GitHub](https://github.com) | Tempat menaruh tampilan aplikasi (GitHub Pages, gratis) |
| Berkas dari Claude | `SETUP_SUPABASE.sql`, `Kode.gs`, `Supabase.gs`, `Sync.gs`, `AI.gs`, `appsscript.json`, dan `mme-v1.0.0.zip` |

**Gambaran cara kerjanya**

```
HP / tablet / laptop (MME, data & audio disimpan di perangkat)
   │  baca data tim (dibatasi Row Level Security)      ┌──────────────┐
   ├──────────────────────────────────────────────────►│   Supabase   │ database · login Google · audio · live
   │  simpan perubahan (antrean, dikirim saat online)  └──────▲───────┘
   └──────────────────────────► Google Apps Script ───────────┘  (memakai kunci service_role)
```

- Semua data dan audio **dibaca dari perangkat**, jadi pindah menu tanpa menunggu internet.
- Perubahan disimpan dulu di perangkat, lalu dikirim lewat Apps Script saat online.
- Kunci rahasia `service_role` **hanya** disimpan di Script Properties Apps Script, tidak pernah di browser.

---

## Tahap 1 — Supabase (database)

### 1.1 Buat proyek
1. Buka [supabase.com/dashboard](https://supabase.com/dashboard) → **New project**.
2. Isi nama `mme`, buat **Database Password** (simpan, jarang dipakai), pilih **Region: Southeast Asia (Singapore)** → **Create new project**. Tunggu ±2 menit.

### 1.2 Jalankan SETUP_SUPABASE.sql
1. Menu kiri **SQL Editor** → **New query**.
2. Buka `SETUP_SUPABASE.sql` dengan Notepad → **Ctrl+A** → **Ctrl+C** → tempel di SQL Editor.
3. Klik **Run**. Bila muncul peringatan *destructive operation*, klik **Run this query** (aman: skrip hanya membuat yang belum ada dan tidak menghapus data).
4. Berhasil bila di bagian bawah tertulis **✅ SETUP SELESAI — MME Rilis 1**.

Skrip ini membuat 9 tabel, aturan keamanan per tim (RLS), bucket audio privat `audio` (maks 50 MB per file), dan mengaktifkan Realtime. Aman dijalankan ulang kapan saja (misalnya setelah pembaruan).

### 1.3 Catat tiga nilai
Menu **Project Settings** (ikon roda gigi):

| Nilai | Di mana | Dipakai di | Rahasia? |
|---|---|---|---|
| **Project URL** | Data API → Project URL (mis. `https://abcd1234.supabase.co`) | `js/config.js` dan Script Properties | Tidak |
| **anon / publishable key** | API Keys → `anon` `public` (atau *Publishable key*) | `js/config.js` | Tidak (memang untuk browser) |
| **service_role / secret key** | API Keys → `service_role` (tab *Legacy API Keys* → Reveal) atau *Secret key* `sb_secret_…` | **Hanya** Script Properties Apps Script | **YA — jangan dikirim ke siapa pun, jangan ditaruh di GitHub** |

---

## Tahap 2 — Backend Google Apps Script

### 2.1 Buat proyek & tempel 5 berkas
1. Buka [script.google.com/home/projects/create](https://script.google.com/home/projects/create). Ganti judul menjadi **MME Backend**.
2. ⚙ **Setelan proyek** → centang **Tampilkan file manifes "appsscript.json" di editor**.
3. Kembali ke editor. Tempel berkas berurutan:

| # | Berkas | Cara |
|---|---|---|
| 1 | `appsscript.json` | Sudah ada → buka, **Ctrl+A**, tempel isi baru, **Ctrl+S** |
| 2 | `Kode.gs` | Sudah ada (`Kode.gs`/`Code.gs`) → ganti seluruh isinya |
| 3 | `Supabase.gs` | **+** → Skrip → nama `Supabase` → tempel isi |
| 4 | `Sync.gs` | **+** → Skrip → nama `Sync` → tempel isi |
| 5 | `AI.gs` | **+** → Skrip → nama `AI` → tempel isi |

### 2.2 Isi Script Properties
⚙ **Setelan proyek** → gulir ke **Properti skrip** → **Tambahkan properti skrip**:

| Properti | Nilai | Wajib |
|---|---|---|
| `SUPABASE_URL` | Project URL dari 1.3 | Ya |
| `SUPABASE_SERVICE_KEY` | service_role / secret key dari 1.3 | Ya |
| `ADMIN_EMAIL` | Email Google Anda (Admin pertama) | Ya |
| `NAMA_TIM` | Nama tim, mis. `Tim Worship GKI` | Tidak (bawaan "Tim Musik") |
| `APP_URL` | Alamat situs (diisi setelah Tahap 3) | Tidak |

Klik **Simpan properti skrip**.

### 2.3 Jalankan setup sekali
1. Buka `Kode.gs`, pilih fungsi **setupAppEnvironment** di toolbar → **▷ Jalankan**.
2. **Tinjau izin** → pilih akun → **Lanjutan** → **Buka MME Backend (tidak aman)** → **Izinkan**. Peringatan ini wajar untuk skrip buatan sendiri. Izin yang diminta hanya: menghubungi layanan luar (Supabase/AI) dan memasang pemicu per jam.
3. Log eksekusi harus menampilkan daftar tabel ✅ dan **"Tim pertama … dibuat. Admin: email-anda"**.

Fungsi ini aman dijalankan ulang: tim dan penyedia AI yang sudah ada tidak ditimpa. Fungsi `cekKoneksiSupabase` bisa dijalankan kapan saja untuk mengecek koneksi.

### 2.4 Terbitkan sebagai Aplikasi Web
1. **Deploy** → **Deployment baru** → roda gigi → **Aplikasi web**.
2. Deskripsi `v1.0.0` · Jalankan sebagai **Saya** · Yang memiliki akses **Siapa saja** → **Deploy**.
3. Salin **URL Aplikasi web** (berakhiran `/exec`).
4. Tes: buka `URL/exec?ping=1` di browser. Berhasil bila tampil teks diawali `{"ok":true`.

> Akses harus **Siapa saja**. Data tetap aman: setiap permintaan diperiksa token login Supabase dan peran anggota di server.

---

## Tahap 3 — Frontend di GitHub Pages

### 3.1 Ekstrak & isi config
1. Ekstrak `mme-v1.0.0.zip`. Folder hasil ekstrak **`mme-v1.0.0`** adalah folder proyek: di dalamnya langsung ada `index.html`, `css`, `js`, `img`, `fonts`, `audio`.
2. Buka `js/config.js` dengan Notepad, isi tiga nilai lalu simpan:

```js
window.APP_CONFIG = {
  SUPABASE_URL: 'https://abcd1234.supabase.co',
  SUPABASE_ANON_KEY: 'eyJhbGciOi…(anon key)…',
  GAS_URL: 'https://script.google.com/macros/s/AKfycb…/exec'
};
```

> Jangan pernah menaruh service_role key di `config.js`. Bila `config.js` masih berisi `GANTI_…`, aplikasi berjalan dalam **Mode Demo** (data hanya di perangkat, tanpa login).

### 3.2 Kirim ke GitHub (lewat terminal, bukan "Upload files")
1. Buat repository baru di [github.com/new](https://github.com/new): nama `mme`, **Public**, jangan centang README → **Create repository**.
2. Buka folder **`mme-v1.0.0`** di File Explorer, klik kolom alamat, ketik `powershell`, Enter.
3. Pastikan perintah `dir` menampilkan `index.html` di daftar. **Bila yang terlihat folder lain, jangan lanjut** — masuk dulu ke folder yang berisi `index.html`.
4. Jalankan satu per satu:

```bash
git config --global user.name "Nama Anda"
git config --global user.email "email@akun-github.com"
git init
git add .
git commit -m "MME v1.0.0"
git branch -M main
git remote add origin https://github.com/USERNAME/mme.git
git push -u origin main
```

Saat diminta password, GitHub butuh **Personal Access Token** ([buat di sini](https://github.com/settings/tokens/new?scopes=repo&description=mme-push), centang **repo**), bukan sandi akun. Layar memang kosong saat token ditempel; tekan Enter.

### 3.3 Aktifkan GitHub Pages
Repository → **Settings** → **Pages** → Source **Deploy from a branch** → Branch **main** / **(root)** → **Save**. Centang **Enforce HTTPS**. Tunggu 1–2 menit sampai muncul *Your site is live at* **`https://USERNAME.github.io/mme/`**.

Isi alamat ini ke Script Properties `APP_URL` (opsional, dipakai sebagai identitas aplikasi saat memanggil OpenRouter).

---

## Tahap 4 — Login Google (lewat Supabase Auth)

### 4.1 Google Cloud: OAuth Client
1. [Buat proyek Google Cloud](https://console.cloud.google.com/projectcreate) bernama `MME`.
2. [Google Auth Platform → Branding](https://console.cloud.google.com/auth/branding) → **Get started**: App name `MME`, support email → Audience **External** → selesaikan → buka **Audience** → **Publish app**.
3. [Clients → Create client](https://console.cloud.google.com/auth/clients/create) → **Web application**:
   - **Authorized JavaScript origins**: `https://USERNAME.github.io`
   - **Authorized redirect URIs**: `https://abcd1234.supabase.co/auth/v1/callback` (Project URL Anda + `/auth/v1/callback`)
   - **Create** → salin **Client ID** dan **Client secret**.

### 4.2 Supabase: aktifkan Google
1. Supabase → **Authentication** → **Sign In / Providers** → **Google** → **Enable**.
2. Tempel **Client IDs** dan **Client Secret** → **Save**.
3. **Authentication** → **URL Configuration**:
   - **Site URL**: `https://USERNAME.github.io/mme/`
   - **Redirect URLs** → **Add URL**: `https://USERNAME.github.io/mme/`
   - **Save**.

---

## Tahap 5 — Masuk pertama & setelan awal (Admin)

1. Buka `https://USERNAME.github.io/mme/` → **Masuk dengan Google** memakai email `ADMIN_EMAIL`.
2. **Tim → Undang anggota**: isi email Google anggota dan perannya, lalu kirim pesan undangan (WhatsApp/salin). Anggota cukup membuka alamat situs dan masuk dengan email itu.
3. **Lagu → Impor lagu**: seret satu lagu utuh atau beberapa stem → tunggu analisis → cek click dengan **Dengar dengan click** → koreksi bila perlu (½×/2×, ketukan 1, ±10 ms) → centang pernyataan hak pakai → **Simpan ke bank lagu**. Audio diunggah ke tim di latar.
4. Buka lagu → tab **Chart** → tempel chord & lirik (format chord-di-atas-lirik dari situs chord atau ChordPro) → **Simpan chart**. Judul section di kurung siku (mis. `[Chorus]`) agar chart ikut lagu.
5. **Acara → Buat acara** → **Tambah lagu** → atur urutan, kunci, transisi → **Siapkan offline**.
6. **Pengaturan → Output & audio**: colok kabel splitter, tekan **Tes sisi output** (In-ear / PA). Tukar kiri/kanan bila terbalik.
7. (Opsional) **Pengaturan → Penyedia AI**: tempel kunci [Gemini](https://aistudio.google.com/apikey) → **Simpan** → pilih model → **Uji**. Fitur **Rapikan dengan AI** di tab Chart lalu aktif untuk Admin dan MD.

### Peran

| Peran | Bisa |
|---|---|
| Admin tim | Semua hak MD + kelola anggota, peran, kuota, Penyedia AI |
| MD / Worship leader | Lagu, peta lagu, chart, mix, acara, setlist, playback |
| Operator | Mode panggung: putar setlist, loop, vamp, lompat section, mixer live |
| Anggota | Lihat lagu & setlist, ikuti chart, transpose/ukuran huruf pribadi |

Hak akses dijaga di server (RLS + pemeriksaan peran di Apps Script), bukan hanya disembunyikan di tampilan.

---

## Tahap 6 — Pasang di HP & perangkat panggung

- **Android (Chrome)**: buka situs → menu ⋮ → **Instal aplikasi**. **iPhone (Safari)**: Bagikan → **Tambahkan ke Layar Utama** (fitur iOS terbatas: setlist & chart).
- Perangkat operator: kabel ke mixer/audio interface. **Jangan pakai Bluetooth** untuk in-ear (jeda ratusan milidetik).
- Kabel splitter 3,5 mm stereo → 2 mono: **kiri = in-ear (click & aba-aba), kanan = PA (musik)**. Bisa ditukar di Pengaturan.
- Malam sebelum acara: buka acara → **Siapkan offline** sampai semua lagu 100%. Uji sekali dengan mode pesawat.
- Saat tampil: layar dijaga tetap menyala otomatis. Jangan pindah ke aplikasi lain di HP operator.
- Shortcut: **Spasi** main/stop · **L** loop · **V** keluar vamp · **← →** section · **N** lagu berikutnya · **M** tandai section. Pedal Bluetooth bisa diatur di **Pengaturan → Pedal & shortcut**.
- Pemusik membuka **Acara → Ikuti chart**: chart pindah mengikuti operator (butuh internet). Tanpa internet, pilih lagu manual.

---

## Memperbarui aplikasi

- **Frontend**: ubah berkas → dari folder `mme-v1.0.0` jalankan `git add .` → `git commit -m "perubahan"` → `git push`. GitHub Pages memperbarui dalam 1–2 menit; perangkat mengambil versi baru di latar dan memakainya saat aplikasi dibuka berikutnya.
- **Backend**: setelah mengubah berkas `.gs` → **Deploy → Kelola deployment** → pensil → **Versi: Versi baru** → **Deploy**. URL `/exec` tetap sama.
- **Database**: jalankan ulang `SETUP_SUPABASE.sql` versi baru (aman, data tidak hilang).

## Keamanan & batas paket gratis

- `service_role` bocor? Supabase → API Keys → buat ulang (regenerate) → perbarui Script Properties.
- Jangan menambah editor proyek Apps Script sembarangan: editor bisa melihat Script Properties.
- Paket gratis Supabase: 1 GB file (±30–40 lagu dengan 6 stem), egress 5 GB/bulan, dan **proyek dijeda setelah 1 minggu tidak aktif** (buka dashboard → **Restore project**). Audio di perangkat tetap bisa diputar. Untuk dipakai rutin, paket Pro mulai $25/bulan. Atur kuota tim di menu **Tim**.
- Paket gratis tanpa backup otomatis: ekspor tabel penting dari Table Editor secara berkala.

## Jika ada masalah

| Yang terlihat | Penyebab & solusi |
|---|---|
| Aplikasi berjalan "Mode Demo" | `js/config.js` masih `GANTI_…` atau salah ketik. Perbaiki, push ulang, buka ulang aplikasi |
| "Email … belum terdaftar di tim mana pun" | Admin belum mengundang email itu, atau login memakai akun Google lain |
| Google: `redirect_uri_mismatch` | Redirect URI di Google Cloud harus persis `https://REF.supabase.co/auth/v1/callback` |
| Setelah login kembali ke halaman salah / localhost | Site URL & Redirect URLs di Supabase belum berisi alamat GitHub Pages lengkap dengan `/mme/` |
| "Unsupported provider: provider is not enabled" | Google belum di-Enable di Supabase → Sign In / Providers |
| "Apps Script membalas … bukan JSON" | `GAS_URL` salah, atau deployment belum "Siapa saja" |
| "Database (401)" di log Apps Script | `SUPABASE_SERVICE_KEY` salah (mungkin memakai anon key) |
| "Could not find the function…" / tabel tidak ada | `SETUP_SUPABASE.sql` belum dijalankan sampai ✅ |
| "Kuota penyimpanan tim penuh" | Hapus lagu lama, naikkan kuota di menu Tim, atau upgrade paket Supabase |
| Audio "belum diunggah dari perangkat pembuatnya" | Perangkat MD yang mengimpor belum online sejak impor. Buka MME di perangkat itu saat online |
| Click & musik keluar di kedua telinga | Pengaturan → Mode output **Split**; pastikan kabel splitter stereo → 2 mono |
| Click terlambat | Pakai kabel, bukan Bluetooth |
| Sinkron berhenti beberapa hari | Proyek Supabase dijeda (paket gratis) → Restore project |
| Tampilan versi lama | Tutup aplikasi sepenuhnya lalu buka lagi, atau Ctrl+Shift+R di laptop |

## Yang belum ada di Rilis 1 (rencana)

Rilis 2: tempo 50–100% & transpose audio, rekam latihan, aba-aba rekaman suara sendiri, output multi-kanal, MIDI, jadwal pelayanan & notifikasi WA. Rilis 3: MME Stem Engine (pisah stem offline di Windows).

---

© 2026 MME · created by **RM Digital Studio**
