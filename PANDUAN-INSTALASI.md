# Panduan Instalasi Moelyana Music Editing · v1.3.0

Moelyana Music Editing (dulu MME) adalah aplikasi web (PWA) untuk band live, tim worship, dan latihan musik: bank lagu, setlist per acara, click dan aba-aba ke in-ear, backing track multitrack, chord & lirik yang ikut lagu, dan Mode panggung yang tetap jalan tanpa internet.

Panduan ini untuk orang awam. Kerjakan dari atas ke bawah di **laptop/komputer**. Perkiraan waktu: **60–90 menit**.

---

## 0. Yang perlu disiapkan

| Yang disiapkan | Keterangan |
|---|---|
| Akun Google | Menjadi pemilik backend Apps Script (login aplikasi memakai username + sandi) |
| Akun [Supabase](https://supabase.com) | Database, login, penyimpanan audio, dan sinkron live (paket gratis cukup untuk uji coba) |
| Akun [GitHub](https://github.com) | Tempat menaruh tampilan aplikasi (GitHub Pages, gratis) |
| Berkas dari Claude | `SETUP_SUPABASE.sql`, `Kode.gs`, `Supabase.gs`, `Sync.gs`, `AI.gs`, `appsscript.json`, dan `mme-v1.0.1.zip` |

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
| `ADMIN_USERNAME` | Username login Admin pertama | Tidak (bawaan `admin`) |
| `ADMIN_EMAIL` | Email Google Anda, bila Admin juga ingin bisa masuk dengan Google | Tidak |
| `NAMA_TIM` | Nama tim, mis. `Tim Worship GKI` | Tidak (bawaan "Tim Musik") |
| `APP_URL` | Alamat situs (diisi setelah Tahap 3) | Tidak |

Klik **Simpan properti skrip**.

### 2.3 Jalankan setup sekali
1. Buka `Kode.gs`, pilih fungsi **setupAppEnvironment** di toolbar → **▷ Jalankan**.
2. **Tinjau izin** → pilih akun → **Lanjutan** → **Buka MME Backend (tidak aman)** → **Izinkan**. Peringatan ini wajar untuk skrip buatan sendiri. Izin yang diminta hanya: menghubungi layanan luar (Supabase/AI) dan memasang pemicu per jam.
3. Log eksekusi menampilkan daftar tabel ✅, tim pertama, dan kotak **🔐 AKUN LOGIN ADMIN** berisi username (`admin`) dan kata sandi acak. **Catat sandi itu sekarang**: hanya tampil sekali.

Fungsi ini aman dijalankan ulang: tim, akun Admin, dan penyedia AI yang sudah ada tidak ditimpa (sandi Admin tidak berubah). Lupa sandi Admin? Jalankan fungsi `resetSandiAdmin`; sandi baru muncul di log. Fungsi `cekScriptProperties` memeriksa ketiga properti tanpa menampilkan kunci rahasia.

### 2.3b Matikan pendaftaran bebas di Supabase
Supabase → **Authentication** → **Sign In / Providers**:
- **Email** tetap **Enabled** (dipakai untuk login username + sandi).
- Matikan **Allow new users to sign up** → **Save**. Akun hanya bisa dibuat Admin dari menu **Tim**.

### 2.4 Terbitkan sebagai Aplikasi Web
1. **Deploy** → **Deployment baru** → roda gigi → **Aplikasi web**.
2. Deskripsi `v1.0.1` · Jalankan sebagai **Saya** · Yang memiliki akses **Siapa saja** → **Deploy**.
3. Salin **URL Aplikasi web** (berakhiran `/exec`).
4. Tes: buka `URL/exec?ping=1` di browser. Berhasil bila tampil teks diawali `{"ok":true`.

> Akses harus **Siapa saja**. Data tetap aman: setiap permintaan diperiksa token login Supabase dan peran anggota di server.

---

## Tahap 3 — Frontend di GitHub Pages

### 3.1 Ekstrak & isi config
1. Ekstrak `mme-v1.0.1.zip`. Folder hasil ekstrak **`mme-v1.0.1`** adalah folder proyek: di dalamnya langsung ada `index.html`, `css`, `js`, `img`, `fonts`, `audio`.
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
2. Buka folder **`mme-v1.0.1`** di File Explorer, klik kolom alamat, ketik `powershell`, Enter.
3. Pastikan perintah `dir` menampilkan `index.html` di daftar. **Bila yang terlihat folder lain, jangan lanjut** — masuk dulu ke folder yang berisi `index.html`.
4. Jalankan satu per satu:

```bash
git config --global user.name "Nama Anda"
git config --global user.email "email@akun-github.com"
git init
git add .
git commit -m "MME v1.0.1"
git branch -M main
git remote add origin https://github.com/USERNAME/mme.git
git push -u origin main
```

Saat diminta password, GitHub butuh **Personal Access Token** ([buat di sini](https://github.com/settings/tokens/new?scopes=repo&description=mme-push), centang **repo**), bukan sandi akun. Layar memang kosong saat token ditempel; tekan Enter.

### 3.3 Aktifkan GitHub Pages
Repository → **Settings** → **Pages** → Source **Deploy from a branch** → Branch **main** / **(root)** → **Save**. Centang **Enforce HTTPS**. Tunggu 1–2 menit sampai muncul *Your site is live at* **`https://USERNAME.github.io/mme/`**.

Isi alamat ini ke Script Properties `APP_URL` (opsional, dipakai sebagai identitas aplikasi saat memanggil OpenRouter).

---

## Tahap 4 — Login Google (opsional)

Lewati tahap ini bila semua anggota cukup masuk dengan **username + sandi**. Bila diaktifkan, tombol **Masuk dengan Google** otomatis muncul di bawah form masuk, dan Admin bisa memilih "Akun Google" saat menambah anggota.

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

1. Buka `https://USERNAME.github.io/mme/`. Layar masuk menggambar gitar sebentar; form bisa langsung diisi. Masuk dengan username **admin** dan sandi dari log setup (2.3), lalu ganti sandi di **Pengaturan → Akun**.
2. **Tim → Tambah anggota**: isi nama (username terisi otomatis, mis. `rian.keys`), alat musik, peran. Sandi awal dibuat acak (bisa diganti) → **Buat akun** → kirim pesan berisi alamat, username, dan sandi lewat **WhatsApp** atau **Salin**. Anggota bisa mengganti sandinya di **Pengaturan → Akun**. Anggota lupa sandi? Admin menekan ikon **kunci** di baris anggota itu untuk membuat sandi baru.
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

## Pembaruan ke v1.3.0 (langkah Aransemen: iringan otomatis, susun ulang bagian, rekam, unduh)

Hanya frontend yang berubah. Apps Script dan Supabase **tidak** perlu disentuh. Paket ini sudah berisi v1.2.3, jadi v1.2.3 boleh dilewati.

1. Salin **isi** folder `mme-update-v1.3.0` ke folder proyek (pilih **Ganti/Replace**). `js/config.js` Anda tidak tersentuh.
2. Dari folder proyek: `git add .` → `git commit -m "v1.3.0"` → `git push`.
3. Buka aplikasi lalu **Ctrl+Shift+R**. **Pengaturan → Diagnostik** harus menulis **1.3.0 · server 1.1.1**.

Yang baru, semuanya di langkah kelima **Aransemen** pada halaman lagu:

- **Iringan otomatis**: aplikasi memainkan chord dari langkah **Chord & Lirik** dengan instrumen virtual. Pilih gaya (**Pop punk, Rock, Pop rock, Reggae, Akustik, Mars/drumband**), centang instrumen, dengarkan **contoh 8 bar**, lalu **Buat iringan**. Hasilnya masuk sebagai track biasa, bisa diatur volumenya. Gitar melodi mengisi sela-sela track Vokal bila lagunya punya track Vokal.
- **Iringan per bagian**: misalnya Intro **Mulai dari hening**, Interlude **Solo gitar**, Chorus **Penuh**.
- **Susun ulang bagian**: pindahkan, gandakan, buang, atau naikkan nada tiap bagian. Hasilnya **lagu baru**; lagu asli tidak berubah.
- **Rekam track**: rekam vokal atau alat musik sambil lagu jalan. Pakai headphone. Browser akan meminta izin mikrofon.
- **Unduh**: gabungan semua track jadi **WAV**, dan iringan jadi **MIDI** untuk Logic, FL Studio, atau Cubase.

Catatan: membuat iringan butuh internet saat pertama kali (mengunduh suara instrumen ±4 MB) dan memakan beberapa menit untuk satu lagu. Jangan tutup halaman selama prosesnya berjalan. Deteksi chord tetap perlu diperiksa dulu, karena iringan mengikuti chord yang tertulis.

## Pembaruan ke v1.2.3 (pola click per genre: reggae, pop/rock, ballad 1/16, jazz swing)

Hanya frontend yang berubah. Apps Script dan Supabase **tidak** perlu disentuh.

1. Salin **isi** folder `mme-update-v1.2.3` ke folder proyek (pilih **Ganti/Replace**). `js/config.js` Anda tidak tersentuh.
2. Dari folder proyek: `git add .` → `git commit -m "v1.2.3"` → `git push`.
3. Buka aplikasi lalu **Ctrl+Shift+R**. **Pengaturan → Diagnostik** harus menulis **1.2.3 · server 1.1.1**. Pasang di semua perangkat tim, karena perangkat versi lama membunyikan click biasa.

Yang baru:

- **Pola click** di langkah **Lagu & Track → Tempo & ketukan 1**. Pilih pola, tekan **Coba** untuk mendengar dua bar di tempo lagu. Lagu yang tidak diatur tetap memakai click 1-2-3-4 seperti dulu.
- **Reggae one drop (2 & 4)**: ketukan 1 ringan, tekanan di 2 dan 4, isi di tiap "dan". Untuk reggae yang dihitung santai (±60–110 BPM). **Reggae one drop (3)** untuk hitungan dua kali lebih cepat. Ada juga **rockers** dan **steppers**.
- **Pola per bagian** di langkah **Klik & Aba-aba**, misalnya Pre-Chorus memakai rockers sementara bagian lain one drop.
- Pola tersedia untuk lagu 4/4. Isi di sela ketukan bisa dimatikan per perangkat lewat **Bunyikan ketukan kecil**.

## Pembaruan ke v1.2.2 (chord, tempo, dan ketukan otomatis lebih tepat, bar 2/4, aba-aba 1-2-3-4 penuh)

Hanya frontend yang berubah. Apps Script dan Supabase **tidak** perlu disentuh.

1. Salin **isi** folder `mme-update-v1.2.2` ke folder proyek (pilih **Ganti/Replace**). `js/config.js` Anda tidak tersentuh.
2. Dari folder proyek: `git add .` → `git commit -m "v1.2.2"` → `git push`.
3. Buka aplikasi lalu **Ctrl+Shift+R**. **Pengaturan → Diagnostik** harus menulis **1.2.2 · server 1.1.1**.

Yang baru:

- **Deteksi chord** diperbaiki. Dulu rekaman yang keras sering terbaca satu chord saja dari awal sampai akhir, dan itu juga bahan untuk **Samakan dengan AI**.
- **Samakan dengan AI** kini mencocokkan hasil AI dengan chord yang terdengar: bar yang bertentangan dibetulkan, dan teks tempelan yang kuncinya beda digeser ke kunci rekaman. Bila ada track Vokal, letak vokal ikut diberitahukan ke AI.
- **Hasil AI selalu tampil**: dulu, bila sinkron berjalan saat AI masih bekerja, hasilnya tersimpan tetapi editor tetap menampilkan teks lama dan bisa menimpanya lagi. Kini halaman tidak digambar ulang selama proses berjalan.
- **Analisis tempo**: ketukan tidak lagi 31 ms terlalu awal, tempo stabil dihitung dari seluruh lagu (mis. 88, bukan 87,9), dan ketukan 1 ditentukan dari pergantian chord.
- **Bar pendek**: lagu 4/4 yang di tengahnya ada bar 2/4 kini didukung (langkah **Lagu & Track → Tempo & ketukan 1 → Bar pendek**). Analisis otomatis mencoba menemukannya sendiri.
- **Aba-aba tiap bagian**: nama bagian disebut satu bar lebih awal, lalu **1-2-3-4 penuh** tepat sebelum bagian dimulai. Bisa diganti ke **Nama saja** di **Pengaturan → Click & aba-aba**.

Lagu lama yang click-nya terasa kurang pas: buka langkah **Lagu & Track**, tekan **Analisis tempo otomatis**, lalu cek lagi penanda bagiannya.

## Pembaruan ke v1.2.1 (paket suara sendiri, tanda memuat, login lebih tahan, pan & In-ear lebih rapi)

Hanya frontend; backend dan database tidak berubah. Bisa langsung dari v1.1.1 sampai v1.2.0.

1. Salin **isi** folder `mme-update-v1.2.1` ke folder proyek (pilih **Ganti/Replace**). `js/config.js` Anda tidak tersentuh.
2. Dari folder proyek: `git add .` → `git commit -m "v1.2.1"` → `git push`.
3. Buka aplikasi lalu **Ctrl+Shift+R**. **Pengaturan → Diagnostik** harus menulis **1.2.1 · server 1.1.1**.

Yang baru:
- **Paket suara sendiri**: **Pengaturan → Click & aba-aba → Pasang paket suara**, lalu pilih file ZIP (atau beberapa file WAV/MP3). Aplikasi mengenali suaranya dari nama file (`Verse.wav`, `Chorus.wav`, `1.wav`, `Click (Hard).wav`), merangkai yang bernomor (Verse + 2 = "Verse 2"), dan menyamakan kerasnya. Setelah itu pilih **Suara aba-aba** dan **Suara click** (mis. Hard atau Soft). Paket hanya tersimpan di perangkat itu dan tidak diunggah, jadi pasang di setiap perangkat yang memutar audio. Jangan menaruh file paketnya di GitHub: kebanyakan paket melarang disebarkan ulang.
- **Tanda memuat**: saat lagu dibuka, judulnya langsung tampil bersama kemajuan unduhan (mis. "3 dari 7 track"). Tiga track diunduh sekaligus. Berlaku juga di mode Panggung.
- **Perbaikan halaman kosong**: halaman lagu yang dibuka langsung atau di-refresh tanpa menyentuh layar dulu kini selalu tampil.
- **Perbaikan pindah lagu**: membuka lagu lain saat lagu sebelumnya masih diunduh tidak lagi memunculkan audio lagu yang lama.
- **Login lebih tahan gangguan**: bila server sesaat tidak menjawab, aplikasi mencoba lagi sendiri. Bila tetap gagal, muncul tombol **Coba lagi** tanpa perlu mengetik sandi ulang.
- **Chord dari AI**: dua chord yang ditulis menyatu ("A+Bm") otomatis dibaca sebagai dua chord dalam satu bar.
- **Pan**: slider sejajar dengan volume, garisnya terisi dari tengah, dan nilainya ditulis *Kiri 30 / Tengah / Kanan 30*. Tekan angkanya untuk kembali ke tengah.
- **Tombol In-ear** sekarang juga ada di kepala **Tampilan track** (di HP berupa ikon headphone).

## Pembaruan ke v1.2.0 (tampilan track, otomasi, EQ + limiter, ubah tempo)

Hanya frontend; backend dan database tidak berubah. Bisa langsung dari v1.1.1, v1.1.2, atau v1.1.3.

1. Salin **isi** folder `mme-update-v1.2.0` ke folder proyek (pilih **Ganti/Replace**). `js/config.js` Anda tidak tersentuh.
2. Dari folder proyek: `git add .` → `git commit -m "v1.2.0"` → `git push`.
3. Buka aplikasi lalu **Ctrl+Shift+R**. **Pengaturan → Diagnostik** harus menulis **1.2.0 · server 1.1.1**.
4. Perbarui **semua perangkat tim** (buka aplikasi sekali saat online). Perangkat yang masih versi lama akan menghapus otomasi bila dipakai mengubah penanda bagian.

Yang baru:
- **Tampilan track** (langkah Lagu & Track): semua track berjajar dengan gelombangnya di satu garis waktu, dipotong per bagian lagu. Klik penggaris bar = lompat, Ctrl+gulir atau tombol kaca pembesar = perbesar, di HP seret ke samping.
- **Otomasi per bagian**: klik kotak satu track di satu bagian, lalu atur **Volume di bagian ini** (0–150%), **Diam**, dan **Perpindahan** (langsung, atau pelan 1/2/4 bar). Klik dua kali = diam/nyala. *Samakan di semua Chorus* menyalin ke bagian sejenis. Berlaku juga di mode Panggung, loop, dan lompat bagian.
- **EQ per track**: tombol **EQ** di tampilan track, daftar track, dan mixer Panggung. Ada preset (Vokal jelas, Kurangi dengung, Bass tebal, dan lainnya) serta tombol *Dengar tanpa EQ* untuk membandingkan.
- **Limiter** di Master (bawaan menyala): puncak suara ditahan di −1 dB supaya tidak pecah di PA. Di mode Split, in-ear dan PA dijaga sendiri-sendiri. Matikan di Pengaturan → Output bila perlu.
- **Tempo** di bilah bawah: 50–125% tanpa mengubah nada, langsung saat lagu main. Tekan angkanya untuk kembali ke 100%. Hanya berlaku di perangkat itu dan kembali normal saat halaman ditinggal; tekan **Pakai …% untuk tim** (kotak Nada lagu) bila tim memang memainkan lagu itu lebih pelan/cepat.

## Pembaruan ke v1.1.3 (ubah nada lagu, transpose di Panggung, panning, aba-aba bernomor)

Hanya frontend; backend tidak berubah. Bisa langsung dari v1.1.1 atau v1.1.2.

1. Salin **isi** folder `mme-update-v1.1.3` ke folder proyek (pilih **Ganti/Replace**). `js/config.js` Anda tidak tersentuh.
2. Dari folder proyek: `git add .` → `git commit -m "v1.1.3"` → `git push`.
3. Buka aplikasi lalu **Ctrl+Shift+R**. **Pengaturan → Diagnostik** harus menulis **1.1.3 · server 1.1.1**.

Yang baru:
- **Nada lagu** (langkah Lagu & Track): naik/turun sampai 6 semitone. **Audio dan chord ikut**, tempo dan ketukan tidak berubah. Audio diproses sekali di perangkat (lagu 5 menit dengan 7 track: sekitar 2–3 menit di laptop), lalu tersimpan. Berlaku untuk seluruh tim.
- **Kunci per acara**: tombol − / + di setlist acara sekarang menggeser audio juga (sebelumnya hanya chord). Tekan **Siapkan offline** sebelum acara supaya nada sudah diproses.
- **Mode Panggung** memakai transpose, capo, dan tampilan pribadi dari panel *Tampilan di panggung*, ditambah tombol **− kunci +** dan **Capo**. Transpose ini hanya chord di layar sendiri (untuk gitaris/capo); judul Panggung memberi tahu bila chord berbeda dengan audio.
- **Panning** (mode Stereo): slider Pan di setiap track (langkah Lagu & Track) dan di mixer Panggung untuk track, Click, dan Aba-aba. Di mode Split, pan tidak dipakai (in-ear kiri, PA kanan seperti biasa).
- **Aba-aba bernomor**: nama bagian dengan nomor ikut diucapkan (Verse 1–4, Pre-Chorus 1–3, Chorus 1–4, Bridge 2, Instrumental 2), Inggris dan Indonesia.
- **Gaya aba-aba "Kata + hitungan"**: "Chorus… 3, 4" (angka di ketukan setelah kata selesai). Atur di langkah Klik & Aba-aba atau Pengaturan.
- **Suara hitungan count-in** ikut mati saat Aba-aba dimatikan, plus pilihan "Click saja".
- **Deteksi chord** memakai stem Bass bila lagu sudah dipisah instrumen: nada dasar lebih tepat, sehingga *Samakan dengan AI* juga lebih akurat.

## Pembaruan dari v1.1.1 ke v1.1.2 (penanda bagian ikut chart, gunting bagian)

Hanya frontend; backend tidak berubah.

1. Salin **isi** folder `mme-update-v1.1.2` ke folder proyek (pilih **Ganti/Replace**). `js/config.js` Anda tidak tersentuh.
2. Dari folder proyek: `git add .` → `git commit -m "v1.1.2"` → `git push`.
3. Buka aplikasi lalu **Ctrl+Shift+R**. **Pengaturan → Diagnostik** harus menulis **1.1.2 · server 1.1.1**.

Yang baru:
- **Penanda ikut chart** (langkah Chord & Lirik) dan **Ikuti chart** (langkah Penanda Bagian): penanda lagu dibuat dari chart. Panjang tiap bagian = jumlah kotak di baris bar `| F | Dm | % |`. Ada pratinjau dan tombol **Kembalikan penanda lama**.
- Di tabel **Penanda Bagian**: tombol gunting untuk memisah satu bagian jadi dua, dan kolom **Panjang** sekarang boleh lebih besar dari bagian berikutnya (bagian sesudahnya ikut terpakai; bisa diurungkan).
- Baris bar boleh berisi `N.C.` (tanpa chord), dihitung satu bar.
- Perbaikan: bila langkah **Chord & Lirik** sedang terbuka di satu perangkat, chart yang baru disimpan dari perangkat lain tidak lagi tertimpa teks lama.

## Pembaruan dari v1.1.0 ke v1.1.1 (Samakan dengan AI)

1. **Backend**: ganti isi `Kode.gs` dan `Sync.gs`, simpan, lalu **Deploy → Kelola deployment → pensil → Versi baru → Deploy**.
2. **Frontend**: salin isi `mme-update-v1.1.1.zip` ke folder proyek (Replace), lalu `git add .` → `git commit -m "v1.1.1"` → `git push`.
3. Cek **Pengaturan → Diagnostik**: "Versi aplikasi" harus **1.1.1 · server 1.1.1**.

Tombol **Samakan dengan AI** (langkah Chord & Lirik) membaca chord per bar dari audio, lalu AI menyusun ulang bagian lagu dan menulis chart dalam baris bar dengan lirik di bawahnya. Hasilnya ditampilkan dulu sebelum dipakai, dan bisa dikembalikan.

## Pembaruan dari v1.0.1 ke v1.1.0 (studio lagu 4 langkah, Panggung baru, hapus lagu, pisah instrumen)

1. **Backend**: ganti isi `Kode.gs`, `Supabase.gs`, dan `Sync.gs` (Ctrl+A → tempel → Ctrl+S). `AI.gs`, `appsscript.json`, dan `SETUP_SUPABASE.sql` tidak berubah.
2. **Deploy → Kelola deployment** → pensil → **Versi: Versi baru** → **Deploy**. URL `/exec` tetap sama. Tanpa langkah ini, lagu yang dihapus tetap terhapus dari aplikasi, tetapi file audionya tertinggal di Supabase Storage.
3. **Frontend**: ekstrak `mme-update-v1.1.0.zip`, lalu salin **isi** folder `mme-update-v1.1.0` ke folder proyek Anda (pilih **Ganti/Replace**). Zip ini sengaja tidak berisi `js/config.js`, jadi isian config Anda aman. Bila ada `uji-stem.html` dan `js/stem/uji.js` dari paket uji sebelumnya, hapus keduanya.
4. Dari folder proyek: `git add .` → `git commit -m "v1.1.0"` → `git push`. Vercel memperbarui otomatis ±1 menit.
5. Buka aplikasi, tekan **Ctrl+Shift+R** (laptop) atau tutup lalu buka lagi (HP). Di **Pengaturan → Diagnostik**, baris "Versi aplikasi" harus menulis **1.1.0 · server 1.1.0** (angka server muncul setelah Apps Script dideploy ulang).

Catatan: halaman Pisahkan instrumen paling cepat di Vercel (berkas `vercel.json` membuat CPU bisa multi-thread). Di GitHub Pages tetap jalan, tetapi CPU hanya 1 thread.

## Pembaruan dari v1.0.0 ke v1.0.1 (login username + sandi)

1. **Backend**: ganti isi `Kode.gs`, `Supabase.gs`, dan `Sync.gs` (Ctrl+A → tempel → Ctrl+S). `AI.gs` dan `appsscript.json` tidak berubah.
2. Jalankan **setupAppEnvironment** sekali lagi. Data lama tidak diubah; log menampilkan username **admin** dan sandinya (catat).
3. **Deploy → Kelola deployment** → pensil → **Versi: Versi baru** → **Deploy**.
4. Supabase: matikan **Allow new users to sign up** (2.3b).
5. **Frontend**: ekstrak `mme-update-v1.0.1.zip` lalu salin seluruh isinya ke folder proyek Anda (pilih **Ganti/Replace**). Zip ini sengaja tidak berisi `js/config.js`, jadi isian config Anda aman. Lalu `git add .` → `git commit -m "v1.0.1"` → `git push`.

## Memperbarui aplikasi

- **Frontend**: ubah berkas → dari folder proyek (yang berisi `index.html`) jalankan `git add .` → `git commit -m "perubahan"` → `git push`. GitHub Pages memperbarui dalam 1–2 menit; perangkat mengambil versi baru di latar dan memakainya saat aplikasi dibuka berikutnya.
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
| "Username atau kata sandi salah" | Periksa ejaan (username huruf kecil). Lupa sandi: minta Admin menekan ikon kunci di menu Tim. Admin lupa sandi: jalankan `resetSandiAdmin` di Apps Script |
| "Username … / Email … belum terdaftar di tim mana pun" | Akun belum ditambahkan ke tim (menu Tim), atau dinonaktifkan |
| "Terlalu banyak percobaan" | Batas percobaan login Supabase. Tunggu beberapa menit |
| "Supabase menolak domain akun" saat membuat akun | Isi Script Property `AKUN_DOMAIN` (mis. `mme-tim.web.id`) dan nilai yang sama di `js/config.js` (`AKUN_DOMAIN: '…'`), lalu push ulang |
| Orang luar bisa mendaftar sendiri | Matikan **Allow new users to sign up** di Supabase (2.3b) |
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
| Pisahkan instrumen: "Model AI tidak bisa diunduh" | Jaringan memblokir Hugging Face. Unduh `htdemucs_6s.onnx` (285 MB) lewat tautan di halaman itu, lalu tekan **Pilih file model** |
| Pisahkan instrumen: "kartu grafis berhenti" | GPU (sering Intel) tidak kuat. Aplikasi pindah ke CPU otomatis; tutup Chrome sepenuhnya sebelum mencoba GPU lagi |
| Pisahkan instrumen sangat lambat | Buka lewat alamat Vercel (bukan GitHub Pages) agar CPU multi-thread; pakai laptop, bukan HP |
| Tab pemisah tidak terbuka | Browser memblokir pop-up: pilih **Buka di tab baru** atau **Buka di halaman ini** di jendela yang muncul |
| Samakan dengan AI: "Jumlah bar dari AI tidak cocok" | AI salah menghitung panjang lagu. Cek tempo di langkah 1, lalu coba lagi; penanda lama tetap dipakai |
| Samakan dengan AI lama atau gagal | Pilih model yang lebih cepat (mis. Gemini Flash-Lite) di Pengaturan → Penyedia AI, lalu coba lagi |
| Chord hasil deteksi kurang tepat | Deteksi chord hanya perkiraan. Perbaiki di editor; baris `| D | % |` berarti satu kotak = satu bar |

## Yang belum ada (rencana)

Rilis berikutnya: speed 50–100% & ubah key audio, rekam latihan, aba-aba rekaman suara sendiri, output multi-kanal, MIDI, jadwal pelayanan & notifikasi WA.

---

© 2026 Moelyana Music Editing · created by **RM Digital Studio**
