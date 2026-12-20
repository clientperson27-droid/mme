/* Halaman Pisahkan instrumen: membaca audio lagu dari perangkat, menjalankan HT-Demucs di Web Worker,
   lalu menyimpan stem (Opus/Ogg) ke penyimpanan audio perangkat dan memberi tahu tab Moelyana Music Editing
   lewat BroadcastChannel (cadangan: antrean di localStorage bila tab utama sedang tertutup). */
import { pasangIkon, ic } from '../core/ikon.js';
import { esc, fmt, ukuran, sha256 } from '../core/util.js';
import { kredit } from '../core/ui.js';

const MODEL_URL = 'https://huggingface.co/kramp/htdemucs-6s-webgpu-onnx/resolve/main/htdemucs_6s.onnx';
const WARNA = { drums: '#E5534B', bass: '#F0883E', other: '#B083F0', vocals: '#539BF5', guitar: '#E3B341', piano: '#57AB5A' };
const $ = s => document.querySelector(s);
const songId = decodeURIComponent(location.hash.slice(1) || '');
const S = { worker: null, siap: false, mesin: '', song: null, tracks: [], L: null, R: null, hasil: null, tik: 0, tMulai: 0, tSeg: 0, seg: 0, nSeg: 0, msSeg: [], fileModel: null, cuplikan: false, sumberTrack: null, gpu: null };

pasangIkon();
$('[data-kredit]').outerHTML = kredit();
$('[data-kembali]').href = './#/lagu/' + encodeURIComponent(songId) + '/track';
const TERSEMAT = (() => { try { return window.parent !== window; } catch (e) { return true; } })();   // dibuka di dalam halaman aplikasi (iframe)
if (TERSEMAT) $('[data-kembali]').hidden = true;

/* ---------- data lokal (IndexedDB "mme" + OPFS "audio") ---------- */
function idb() { return new Promise((ok, no) => { const r = indexedDB.open('mme'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); }
const ambil = (db, store, key) => new Promise(ok => { try { const q = db.transaction(store).objectStore(store)[key === undefined ? 'getAll' : 'get'](key); q.onsuccess = () => ok(q.result); q.onerror = () => ok(null); } catch (e) { ok(null); } });
async function dirAudio() { try { return await (await navigator.storage.getDirectory()).getDirectoryHandle('audio', { create: true }); } catch (e) { return null; } }
async function bacaAudio(hash) {
  const d = await dirAudio(); if (d) { try { return await (await d.getFileHandle(hash)).getFile(); } catch (e) { } }
  const db = await idb(), r = await ambil(db, 'berkas', hash); return r ? r.v : null;
}
async function tulisAudio(hash, blob) {
  const d = await dirAudio();
  if (d) { const fh = await d.getFileHandle(hash, { create: true }), w = await fh.createWritable(); await w.write(blob); await w.close(); return; }
  const db = await idb(); await new Promise((ok, no) => { const t = db.transaction('berkas', 'readwrite'); t.objectStore('berkas').put({ hash, v: blob }); t.oncomplete = ok; t.onerror = () => no(t.error); });
}

/* ---------- 1. perangkat ---------- */
const INTI = navigator.hardwareConcurrency || 1;
const THREAD = crossOriginIsolated ? { hemat: Math.max(1, Math.min(4, Math.floor(INTI / 3))), penuh: Math.max(1, Math.min(8, INTI > 2 ? INTI - 2 : INTI)) } : { hemat: 1, penuh: 1 };
$('[data-mesin]').addEventListener('change', e => { try { localStorage.setItem('mme-pisah-mesin', e.target.value); } catch (x) { } });
async function cekPerangkat() {
  const f = []; let gpuOk = false, gpuTeks = 'Tidak ada';
  if (navigator.gpu) { try { const a = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }); if (a) { const i = a.info || {}; gpuOk = true; S.gpu = [i.vendor, i.architecture, i.description].filter(Boolean).join(' · ') || 'Tersedia'; gpuTeks = S.gpu; } else gpuTeks = 'Tidak bisa dipakai saat ini'; } catch (e) { gpuTeks = 'Gagal dibaca'; } }
  const inti = navigator.hardwareConcurrency || 1, thread = THREAD.penuh;
  const gpuTerpadu = !gpuOk || /intel|integrated|gen-\d|uhd|iris/i.test(S.gpu || ''), ramKecil = !!navigator.deviceMemory && navigator.deviceMemory < 8;
  S.lemah = gpuTerpadu || ramKecil || /Android|iPhone|iPad/i.test(navigator.userAgent);
  let pilih = ''; try { pilih = localStorage.getItem('mme-pisah-mesin') || ''; } catch (e) { }
  $('[data-mesin]').value = pilih && $('[data-mesin]').querySelector(`option[value="${pilih}"]`) ? pilih : S.lemah ? 'hemat' : 'auto';
  f.push(['Kartu grafis (WebGPU)', gpuTeks + (gpuOk && gpuTerpadu ? ' (terpadu, memakai RAM)' : ''), gpuOk && !gpuTerpadu], ['CPU', inti + ' inti · hemat ' + THREAD.hemat + ' / penuh ' + thread + ' thread', thread > 1], ['RAM', navigator.deviceMemory ? (navigator.deviceMemory >= 8 ? '8 GB atau lebih' : navigator.deviceMemory + ' GB') : 'tidak diketahui', !navigator.deviceMemory || navigator.deviceMemory >= 8]);
  $('[data-perangkat]').innerHTML = f.map(([k, v, ok]) => `<div class="fakta ${ok ? '' : 'kurang'}"><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('');
  const saran = [];
  if (S.lemah && thread > 1) saran.push('Perangkat ini termasuk berat untuk AI 6 track (grafis terpadu / RAM terbatas). Pakai "CPU hemat", tutup aplikasi lain, dan colok charger. Lagu 4–5 menit bisa lebih dari 30 menit; perkiraan muncul setelah 2–3 potongan.');
  else if (!gpuOk && thread === 1) saran.push('Kartu grafis dan multi-thread tidak tersedia, jadi proses berjalan di satu inti CPU dan bisa sangat lama. Buka halaman ini dari situs Vercel di Chrome/Edge laptop.');
  else if (!gpuOk) saran.push('Proses memakai CPU. Lagu 4 menit bisa makan 20–40 menit; biarkan tab ini terbuka.');
  else if (!S.lemah) saran.push('Kartu grafis dipakai lebih dulu. Bila berhenti di tengah jalan, mesin otomatis pindah ke CPU dan melanjutkan.');
  if (/Android|iPhone|iPad/i.test(navigator.userAgent)) saran.push('Di HP proses ini berat dan bisa gagal karena memori. Lebih baik pakai laptop.');
  $('[data-saran]').innerHTML = `<div class="info">${ic('info')}<div>${saran.map(esc).join(' ')}</div></div>`;
}

/* ---------- 2. lagu ---------- */
async function muatLagu() {
  if (!songId) { $('[data-judul]').textContent = 'Lagu tidak dipilih. Buka dari halaman lagu → Pisahkan instrumen.'; return; }
  try {
    const db = await idb(); S.song = await ambil(db, 'songs', songId);
    S.tracks = ((await ambil(db, 'song_tracks')) || []).filter(t => t.song_id === songId && !t.deleted_at && t.file_hash).sort((a, b) => (a.position || 0) - (b.position || 0));
  } catch (e) { $('[data-judul]').textContent = 'Data lagu tidak bisa dibaca: ' + e.message; return; }
  if (!S.song || S.song.deleted_at) { $('[data-judul]').textContent = 'Lagu tidak ditemukan di perangkat ini.'; return; }
  $('[data-judul]').textContent = S.song.title + (S.song.artist ? ' — ' + S.song.artist : '');
  document.title = 'Pisahkan instrumen · ' + S.song.title;
  if (!S.tracks.length) { status('Lagu ini belum punya audio di perangkat. Tambahkan audio dulu di halaman lagu.', 'bad'); return; }
  const utama = S.tracks.slice().sort((a, b) => (/lagu|mix|full|utuh/i.test(b.name) ? 1 : 0) - (/lagu|mix|full|utuh/i.test(a.name) ? 1 : 0) || (b.duration || 0) - (a.duration || 0))[0];
  $('[data-track]').innerHTML = S.tracks.map(t => `<option value="${esc(t.id)}" ${t === utama ? 'selected' : ''}>${esc(t.name)} · ${fmt(t.duration || 0)} · ${ukuran(t.file_size)}</option>`).join('');
  perkiraan(); $('[data-mulai]').disabled = false;
}
function perkiraan() {
  const t = S.tracks.find(x => x.id === $('[data-track]').value); if (!t) return;
  const d = $('[data-bagian]').value === 'cuplikan' ? Math.min(30, t.duration || 30) : (t.duration || 0), n = Math.max(1, Math.ceil(Math.max(0, d * 44100 - 343980) / 257985) + 1);
  $('[data-perkiraan]').textContent = 'Akan diproses ' + fmt(d) + ' audio dalam ' + n + ' potongan 7,8 detik. Model AI (285 MB) diunduh sekali lalu disimpan di perangkat.';
}
$('[data-track]').onchange = perkiraan; $('[data-bagian]').onchange = perkiraan;

/* ---------- worker ---------- */
function status(t, k) { const el = $('[data-status]'); el.textContent = t || ''; el.className = 'status ' + (k || ''); }
function setBar(sel, p, teks) { const b = $(sel); b.hidden = false; b.querySelector('i').style.width = Math.round(Math.max(0, Math.min(1, p)) * 100) + '%'; if (teks != null) b.querySelector('small').textContent = teks; }
function buatWorker() {
  if (S.worker) return;
  S.worker = new Worker(new URL('./pemisah.worker.js', import.meta.url), { type: 'module' });
  S.worker.onmessage = e => terima(e.data);
  S.worker.onerror = e => { selesai(); status('Mesin berhenti mendadak: ' + (e.message || 'kemungkinan memori habis') + '. Coba mesin "CPU hemat" dan tutup aplikasi lain.', 'bad'); S.worker = null; S.siap = false; };
}
const namaMesin = () => (S.mesin === 'webgpu' ? 'kartu grafis' : 'CPU ' + (S.threads > 1 ? S.threads + ' thread' : '1 inti'));
function terima(d) {
  if (d.t === 'unduh') setBar('[data-barmodel]', d.total ? d.diterima / d.total : 0, d.dariCache ? 'Model dari perangkat · ' + ukuran(d.diterima) : 'Mengunduh model AI · ' + ukuran(d.diterima) + (d.total ? ' dari ' + ukuran(d.total) : '') + ' (sekali saja)');
  else if (d.t === 'memuat-sesi') status('Menyiapkan mesin AI… (10–60 detik)');
  else if (d.t === 'siap') { S.siap = true; S.mesin = d.backend; S.threads = d.threads; status('Mesin siap: ' + namaMesin() + (d.galatWebgpu ? ' (kartu grafis tidak bisa menjalankan model)' : '') + '. Memproses…', 'ok'); jalankan(); }
  else if (d.t === 'mesin') { S.mesin = d.backend; S.threads = d.threads; }
  else if (d.t === 'progres') { S.seg = d.seg; S.nSeg = d.total; S.msSeg.push(d.msSeg); S.tSeg = performance.now(); S.mesin = d.backend; tik(); }
  else if (d.t === 'catatan') status(d.pesan, d.gpuHilang ? '' : 'ok');
  else if (d.t === 'hasil') { selesai(); tampilHasil(d.stems, d.stat); }
  else if (d.t === 'dibatalkan') { selesai(); status('Dibatalkan.'); }
  else if (d.t === 'galat') {
    selesai();
    if (!S.siap && !S.fileModel) { status('Model AI tidak bisa diunduh di sini (' + d.pesan + '). Unduh file model lalu pilih file itu.', 'bad'); $('[data-pilihmodel]').hidden = false; $('[data-status]').insertAdjacentHTML('afterend', `<p class="mut kecil" data-tautan>1. <a href="${MODEL_URL}?download=true" target="_blank" rel="noopener">Unduh htdemucs_6s.onnx (285 MB)</a> · 2. tekan <b>Pilih file model</b>.</p>`); }
    else status('Gagal: ' + d.pesan, 'bad');
  }
}
function tik() {
  if (!S.tMulai) return;
  const kini = performance.now(), rata = S.msSeg.length ? S.msSeg.reduce((a, b) => a + b, 0) / S.msSeg.length / 1000 : 0;
  if (S.nSeg) setBar('[data-barpisah]', S.seg / S.nSeg, 'Potongan ' + Math.min(S.seg + 1, S.nSeg) + '/' + S.nSeg + ' · ' + namaMesin() + ' · berjalan ' + fmt((kini - S.tMulai) / 1000) + (rata ? ' · ' + rata.toFixed(1) + ' dtk per potongan · sisa ± ' + fmt(rata * (S.nSeg - S.seg)) : ' · potongan pertama paling lama'));
}
function selesai() { clearInterval(S.tik); S.tMulai = 0; $('[data-mulai]').hidden = false; $('[data-batal]').hidden = true; $('[data-mulai]').disabled = false; $('[data-track]').disabled = $('[data-bagian]').disabled = $('[data-mesin]').disabled = false; }

async function mulai() {
  const t = S.tracks.find(x => x.id === $('[data-track]').value); if (!t) return;
  S.sumberTrack = t; S.cuplikan = $('[data-bagian]').value === 'cuplikan';
  $('[data-mulai]').hidden = true; $('[data-batal]').hidden = false; $('[data-hasil]').hidden = true;
  $('[data-track]').disabled = $('[data-bagian]').disabled = $('[data-mesin]').disabled = true;
  status('Membaca audio ' + t.name + '…');
  try {
    const blob = await bacaAudio(t.file_hash); if (!blob) throw new Error('audio tidak ada di perangkat ini. Buka lagu di aplikasi supaya audionya terunduh.');
    const ac = new OfflineAudioContext(2, 1, 44100), buf = await ac.decodeAudioData(await blob.arrayBuffer());
    let L = buf.getChannelData(0), R = buf.numberOfChannels > 1 ? buf.getChannelData(1) : buf.getChannelData(0);
    if (S.cuplikan) { const a = Math.floor((buf.duration > 90 ? 60 : 0) * 44100), z = Math.min(L.length, a + 30 * 44100); L = L.slice(a, z); R = R.slice(a, z); } else { L = L.slice(); R = R.slice(); }
    S.L = L; S.R = R;
  } catch (e) { selesai(); return status('Gagal membaca audio: ' + e.message, 'bad'); }
  S.msSeg = []; S.seg = 0; S.nSeg = 0; S.tMulai = performance.now(); clearInterval(S.tik); S.tik = setInterval(tik, 1000);
  const mode = $('[data-mesin]').value;
  if (S.worker && S.mesinPilihan && S.mesinPilihan !== mode) { S.worker.terminate(); S.worker = null; S.siap = false; }   // ganti mode: mesin baru, memori lama dilepas
  buatWorker();
  if (S.siap && S.mesinPilihan === mode) return jalankan();
  S.mesinPilihan = mode; S.siap = false;
  status('Menyiapkan model AI…');
  const opsi = { t: 'muat', backend: mode === 'auto' ? 'auto' : 'wasm', threads: mode === 'hemat' ? THREAD.hemat : THREAD.penuh, jedaMs: mode === 'hemat' ? 400 : mode === 'auto' ? 300 : 0 };
  if (S.fileModel) { const b = await S.fileModel.arrayBuffer(); S.worker.postMessage(Object.assign(opsi, { buf: b }), [b]); }
  else S.worker.postMessage(Object.assign(opsi, { url: MODEL_URL }));
}
function jalankan() { if (!S.L) return; const L = S.L, R = S.R; S.L = S.R = null; S.worker.postMessage({ t: 'pisah', L, R }, [L.buffer, R.buffer]); }
$('[data-mulai]').onclick = mulai;
$('[data-batal]').onclick = () => { if (S.worker) { S.worker.terminate(); S.worker = null; S.siap = false; } selesai(); status('Dibatalkan.'); $('[data-barpisah]').hidden = true; };
$('[data-filemodel]').onchange = e => { const f = e.target.files[0]; if (!f) return; if (!/\.onnx$/i.test(f.name)) return status('Itu bukan file model .onnx.', 'bad'); S.fileModel = f; $('[data-pilihmodel]').hidden = true; const tt = document.querySelector('[data-tautan]'); if (tt) tt.remove(); status('File model dipilih (' + ukuran(f.size) + '). Tekan Mulai pisahkan.', 'ok'); };

/* ---------- 3. hasil ---------- */
function tampilHasil(stems, stat) {
  S.hasil = stems;
  const total = stems.reduce((a, s) => a + s.bytes, 0);
  $('[data-stems]').innerHTML = stems.map((s, i) => { const kosong = s.energi < 0.03; return `<div class="stem" style="--c:${WARNA[s.id]}"><input type="checkbox" data-pakai="${i}" ${kosong || S.cuplikan ? '' : 'checked'} ${S.cuplikan ? 'disabled' : ''} aria-label="Simpan ${esc(s.nama)}">
    <span><b>${esc(s.nama)}</b><small>${kosong ? 'hampir kosong' : 'energi ' + Math.round(s.energi * 100) + '%'} · ${ukuran(s.bytes)}</small></span>
    <audio controls preload="none" src="${URL.createObjectURL(s.blob)}"></audio><span class="kanan mut kecil">${s.ext.toUpperCase()}</span></div>`; }).join('');
  $('[data-ringkas]').textContent = 'Selesai dalam ' + fmt(stat.msTotal / 1000) + ' untuk ' + fmt(stat.detikAudio) + ' audio (' + (stat.backend === 'webgpu' ? 'kartu grafis' : 'CPU ' + stat.threads + ' thread') + ') · total ' + ukuran(total) + (stat.opus ? '' : ' · format WAV karena browser tidak mendukung Opus');
  $('[data-simpan]').hidden = S.cuplikan;
  $('[data-hasil]').hidden = false;
  setBar('[data-barpisah]', 1, 'Selesai · ' + fmt(stat.msTotal / 1000));
  status(S.cuplikan ? 'Cuplikan selesai. Bila suaranya bagus, pilih "Lagu penuh" lalu mulai lagi untuk menyimpan.' : 'Selesai. Centang track yang ingin disimpan lalu tekan Simpan ke lagu.', 'ok');
  $('[data-hasil]').scrollIntoView({ behavior: 'smooth', block: 'start' });
}
$('[data-simpan]').onclick = async () => {
  const b = $('[data-simpan]'); b.disabled = true; b.textContent = 'Menyimpan…'; window.__mmeSibuk = 'menyimpan';
  try {
    const pilih = [...document.querySelectorAll('[data-pakai]:checked')].map(x => S.hasil[+x.dataset.pakai]);
    if (!pilih.length) { b.disabled = false; b.innerHTML = ic('save') + ' Simpan ke lagu'; return status('Centang minimal satu track.', 'bad'); }
    const stems = [];
    for (const s of pilih) { const ab = await s.blob.arrayBuffer(), hash = await sha256(ab); await tulisAudio(hash, s.blob); stems.push({ nama: s.nama, id: s.id, hash, ext: s.ext, mime: s.mime, size: s.bytes, duration: S.sumberTrack.duration || 0 }); }
    const msg = { jenis: 'hasil', songId, sumber: S.sumberTrack.id, stems, waktu: Date.now() };
    try { const q = JSON.parse(localStorage.getItem('mme-pisah-antre') || '[]'); q.push(msg); localStorage.setItem('mme-pisah-antre', JSON.stringify(q)); } catch (e) { }
    try { const bc = new BroadcastChannel('mme-pisah'); bc.postMessage(msg); bc.close(); } catch (e) { }
    b.hidden = true;
    status(stems.length + ' track disimpan ke lagu. Lagu asli dibisukan dan masih bisa dinyalakan lagi. ' + (TERSEMAT ? 'Tekan Selesai di atas untuk kembali ke lagu.' : 'Kembali ke tab Moelyana Music Editing.'), 'ok');
    $('[data-ringkas]').innerHTML = TERSEMAT ? '' : '<a class="btn" href="./#/lagu/' + encodeURIComponent(songId) + '/track">Buka lagu</a>';
  } catch (e) { b.disabled = false; b.innerHTML = ic('save') + ' Simpan ke lagu'; status('Gagal menyimpan: ' + e.message, 'bad'); }
  finally { window.__mmeSibuk = ''; }
};

cekPerangkat(); muatLagu();
