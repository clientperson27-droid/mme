/* Moelyana Music Editing · titik masuk aplikasi
   Created by RM Digital Studio */
import { tampilPembuka } from './core/gitar.js';
import { pasangIkon, ic } from './core/ikon.js';
import { DB } from './core/db.js';
import { Berkas } from './core/berkas.js';
import { Cloud, Sinkron } from './core/cloud.js';
import { Sesi, DEMO, sesiDemo } from './core/sesi.js';
import { daftar, tampil, pergi } from './core/router.js';
import { bus, esc, uuid, nowIso, sha256 } from './core/util.js';
import { gridTetap } from './core/peta.js';
import { toast, dialog } from './core/ui.js';
import H from './pages/semua.js';
import { terimaHasilPisah } from './pages/pisah-hasil.js';
import './pages/hapus.js';

const NAV = [['beranda', '/', 'house', 'Beranda'], ['lagu', '/lagu', 'music', 'Lagu'], ['acara', '/acara', 'calendar-days', 'Acara'], ['latihan', '/latihan', 'headphones', 'Latihan'], ['tim', '/tim', 'users', 'Tim'], ['pengaturan', '/pengaturan', 'settings', 'Pengaturan']];

function shell() {
  document.getElementById('app').innerHTML = `
  <div class="shell">
    <nav class="rail" aria-label="Menu utama"><div class="logo" aria-label="Moelyana Music Editing"><b>Moelyana</b><small>Music Editing</small></div>
      ${NAV.map(([id, h, i, t]) => `<a href="#${h}" data-nav="${id}">${ic(i)}<span>${t}</span></a>`).join('')}
      <div class="isi"></div>
      <button class="sync" id="sync" title="Status sinkron">${ic('cloud', 'sm')}<span class="titik"></span><span class="t">…</span></button>
    </nav>
    <div class="kolom"><main id="isi" tabindex="-1"></main></div>
    <nav class="botbar" aria-label="Menu utama">
      ${NAV.slice(0, 4).map(([id, h, i, t]) => `<a href="#${h}" data-nav="${id}">${ic(i)}<span>${t}</span></a>`).join('')}
      <button id="lainnya" aria-label="Menu lainnya">${ic('ellipsis')}<span>Lainnya</span><i class="titik" hidden></i></button>
    </nav>
  </div>`;
  bus.on('rute', r => { document.querySelectorAll('[data-nav]').forEach(a => a.toggleAttribute('aria-current', a.dataset.nav === r.nav)); document.querySelectorAll('[data-nav][aria-current]').forEach(a => a.setAttribute('aria-current', 'page')); });
  bus.on('sync', s => statusSync(s));
  document.getElementById('sync').onclick = () => infoSync();
  document.getElementById('lainnya').onclick = () => {
    const d = dialog({ judul: 'Menu lainnya', lebar: 420, isi: `<div class="daftar">
      <a class="item" href="#/tim" data-tutup>${ic('users')}<span class="utama-teks"><b>Tim</b><small>Anggota, peran, undangan</small></span></a>
      <a class="item" href="#/pengaturan" data-tutup>${ic('settings')}<span class="utama-teks"><b>Pengaturan</b><small>Output, click, pedal, penyimpanan</small></span></a>
      <button class="item" data-sync>${ic('cloud')}<span class="utama-teks"><b>Status sinkron</b><small id="lsync"></small></span></button></div>` });
    d.el.querySelector('#lsync').textContent = teksSync(Sinkron.status);
    d.el.querySelector('[data-sync]').onclick = () => { d.tutup(); infoSync(); };
  };
}
function teksSync(s) {
  if (DEMO) return 'Mode demo — data hanya di perangkat ini';
  if (!s.online) return 'Offline · ' + (s.antre ? s.antre + ' perubahan menunggu' : 'semua tersimpan di perangkat');
  if (s.galat) return 'Belum tersinkron: ' + s.galat;
  if (s.antre) return s.antre + ' perubahan menunggu dikirim';
  return s.terakhir ? 'Tersinkron ' + new Date(s.terakhir).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : 'Menyambung…';
}
function statusSync(s) {
  const el = document.getElementById('sync'); if (!el) return;
  el.classList.remove('ok', 'antre', 'mati');
  el.classList.add(DEMO ? 'antre' : !s.online || s.galat ? 'mati' : s.antre ? 'antre' : 'ok');
  el.querySelector('.t').textContent = DEMO ? 'Demo' : !s.online ? 'Offline' : s.antre ? s.antre + ' antre' : s.galat ? 'Gagal' : 'Tersinkron';
  el.title = teksSync(s);
  const t = document.querySelector('#lainnya .titik'); if (t) t.hidden = DEMO || (!s.antre && !s.galat && s.online);
}
function infoSync() {
  const s = Sinkron.status;
  const d = dialog({ judul: 'Sinkron data', lebar: 460, isi: `<p>${esc(teksSync(s))}</p>
    <p class="mut kecil">Semua data dibaca dari perangkat ini. Perubahan disimpan dulu di perangkat, lalu dikirim ke server saat ada internet. Perubahan dari anggota lain ditarik otomatis.</p>`,
    kaki: DEMO ? '<button class="btn" data-tutup>Tutup</button>' : `<button class="btn" data-tutup>Tutup</button><button class="btn utama" data-s>${ic('refresh-cw')} Sinkron sekarang</button>` });
  const b = d.el.querySelector('[data-s]'); if (b) b.onclick = async () => { d.tutup(); await Sinkron.jalan(); toast(teksSync(Sinkron.status), Sinkron.status.galat ? 'bad' : 'ok'); };
}

/* ---------- Data contoh Mode Demo (lagu & lirik orisinal, tanpa audio) ---------- */
async function isiDemo() {
  if (DB.semua('songs', { semuaTim: true, termasukHapus: true }).length) return;
  const tim = sesiDemo().tim[0].team_id, L = [];
  L.push(['teams', { id: tim, name: 'Tim Demo', quota_mb: 1000 }]);
  L.push(['team_members', { id: uuid(), team_id: tim, email: 'demo@mme.local', name: 'Pengguna demo', role: 'admin', instrument: 'Keys', status: 'aktif' }]);
  const lagu = [
    { title: 'Pagi Datang (contoh)', artist: 'Tim contoh', song_key: 'G', bpm: 72, meter: '4/4', sections: [['Intro', 4], ['Verse 1', 8], ['Chorus', 8], ['Verse 2', 8], ['Chorus 2', 8], ['Bridge', 8], ['Chorus 3', 8], ['Outro', 4]],
      chart: '{key: G}\n[Intro]\n[G] [D] [Em] [C]\n\n[Verse 1]\n[G]Pagi datang mem[D]bawa terang\n[Em]Langkah kecil [C]mulai berjalan\n[G]Di setiap na[D]da kami berdiri\n[Em]Satu suara, [C]satu hati\n\n[Chorus]\n[C]Kami bernya[G]nyi\n[D]Bersama di [Em]sini\n[C]Biar lagu i[G]ni\n[D]Mengisi hari i[D]ni\n\n[Verse 2]\n[G]Malam turun [D]pelan perlahan\n[Em]Lampu kecil [C]tetap menyala\n[G]Kami pegang i[D]rama yang sama\n[Em]Sampai akhir [C]lagu ini\n\n[Bridge]\n[Em]Satu, dua, [C]tiga, empat\n[G]Ikuti [D]ketukan\n[Em]Tarik napas, [C]angkat suara\n[G]Sekali [D]lagi\n\n[Outro]\n[C] [D] [G] [G]' },
    { title: 'Langkah Bersama (contoh)', artist: 'Tim contoh', song_key: 'D', bpm: 118, meter: '4/4', sections: [['Intro', 4], ['Verse 1', 8], ['Pre-Chorus', 4], ['Chorus', 8], ['Verse 2', 8], ['Pre-Chorus 2', 4], ['Chorus 2', 8], ['Tag', 4]],
      chart: '{key: D}\n[Intro]\nD  A  Bm  G\n\n[Verse 1]\nD                 A\nJalan ini kita tempuh\nBm               G\nPelan tapi tidak ragu\nD                A\nTangan saling menopang\nBm         G\nHari pun terang\n\n[Pre-Chorus]\nG          A\nSatu tujuan, satu lagu\n\n[Chorus]\nD           A\nLangkah bersama\nBm          G\nSuara yang sama\nD           A\nTak ada yang sendiri\nG      A      D\nKita satu di sini\n\n[Tag]\nG  A  D  D' },
    { title: 'Tenang Malam (contoh)', artist: 'Tim contoh', song_key: 'C', bpm: 64, meter: '6/8', sections: [['Intro', 4], ['Verse 1', 8], ['Chorus', 8], ['Outro', 4]],
      chart: '{key: C}\n[Intro]\nC  F  C  G\n\n[Verse 1]\nC              F\nMalam datang perlahan\nAm             G\nAngin lembut berbisik\nC              F\nBintang kecil bersinar\nG              C\nHati pun tenang\n\n[Chorus]\nF        G       C\nTenang, tenanglah\nF        G       Am\nSemua kan baik saja\n\n[Outro]\nF  G  C  C' }
  ];
  const ids = [];
  for (const x of lagu) { const id = uuid(); ids.push(id); L.push(['songs', { id, team_id: tim, title: x.title, artist: x.artist, song_key: x.song_key, bpm: x.bpm, meter: x.meter, tags: 'contoh', color: '#3DDC84', notes: '', sections: x.sections.map(([name, bars]) => ({ name, bars, note: '' })), chart: x.chart, beat_map: null, analysis: null, mix: null, duration: null }]); }
  const d = new Date(); d.setDate(d.getDate() + ((7 - d.getDay()) % 7 || 7)); d.setHours(8, 0, 0, 0);
  const ev = uuid(), tpl = uuid();
  L.push(['events', { id: ev, team_id: tim, title: 'Ibadah Minggu (contoh)', kind: 'Ibadah', starts_at: d.toISOString(), location: 'Ruang utama', notes: '', is_template: false }]);
  L.push(['events', { id: tpl, team_id: tim, title: 'Template ibadah 3 lagu', kind: 'Ibadah', starts_at: null, location: '', notes: '', is_template: true }]);
  ids.forEach((sid, i) => { L.push(['setlist_items', { id: uuid(), team_id: tim, event_id: ev, song_id: sid, position: i, transpose: 0, tempo: 100, transition: i === 1 ? 'auto' : 'stop', gap_sec: 0, notes: i === 0 ? 'Drum masuk di verse' : '', mix: null }]); });
  await DB.simpanBanyak(L, { diam: true });
  await isiDemoAudio(tim, ev, ids.length);
}
/** Opsional (APP_CONFIG.DEMO_AUDIO): satu lagu contoh beraudio agar fitur track, deteksi chord & pemisah bisa dicoba. */
async function isiDemoAudio(tim, ev, posisi) {
  const x = (window.APP_CONFIG || {}).DEMO_AUDIO; if (!x || !x.url) return;
  try {
    const r = await fetch(x.url); if (!r.ok) return;
    const ab = await r.arrayBuffer(), hash = await sha256(ab), mime = r.headers.get('content-type') || 'audio/mpeg';
    await Berkas.siapkan(); if (!Berkas.ada(hash)) await Berkas.simpan(hash, new Blob([ab], { type: mime }));
    const id = uuid(), bt = 4, barT = gridTetap({ bpm: x.bpm, beats: bt, beat1: x.beat1, pre: x.pre || 0, dur: x.dur });
    await DB.simpanBanyak([
      ['songs', { id, team_id: tim, title: x.title, artist: x.artist || 'Tim contoh', song_key: x.key || '', bpm: x.bpm, meter: '4/4', tags: 'contoh, audio', color: '#539BF5', notes: '', chart: x.chart || '',
        sections: (x.sections || []).map(([name, bars]) => ({ name, bars, note: '' })), beat_map: { mode: 'tetap', tetap: { bpm: x.bpm, beat1: x.beat1 }, pre: x.pre || 0, barT, beats: bt, sub: 1, grid: { down: 0, shift: 0 } },
        analysis: null, mix: null, duration: x.dur }],
      ['song_tracks', { id: uuid(), team_id: tim, song_id: id, name: 'Lagu', color: '#539BF5', file_hash: hash, file_ext: x.url.split('.').pop(), file_size: ab.byteLength, mime, duration: x.dur, vol: 0.85, output: 'PA', position: 0, uploaded: false }],
      ['setlist_items', { id: uuid(), team_id: tim, event_id: ev, song_id: id, position: posisi, transpose: 0, tempo: 100, transition: 'stop', gap_sec: 0, notes: '', mix: null }]
    ], { diam: true });
  } catch (e) { console.warn('Lagu contoh beraudio gagal dimuat:', e.message); }
}

/* ---------- Boot ---------- */
/** Perangkat baru masuk: data tim diambil dulu dari server. Tampilkan prosesnya, dan tombol coba lagi bila gagal. */
function tungguTim() {
  const wadah = document.getElementById('isi');
  wadah.innerHTML = '<div class="halaman hal-muat" role="status"><p><span class="muat" aria-hidden="true"></span> <span data-t>Mengambil data tim…</span></p><div class="skel"></div><div class="skel"></div><div class="skel"></div></div>';
  const lepas = bus.on('api-ulang', x => { const t = wadah.querySelector('[data-t]'); if (t && x.action === 'saya') t.textContent = 'Server belum menjawab. Mencoba lagi (ke-' + x.coba + ')…'; });
  return {
    lepas,
    gagal(r) {
      wadah.innerHTML = `<div class="halaman"><div class="kosong gagal-muat">${ic('triangle-alert')}<b>Data tim belum bisa diambil</b><p>${esc(r.message)} Anda sudah masuk, jadi tidak perlu mengetik sandi lagi.</p>
        <div class="aksi-baris"><button class="btn utama" data-lagi>${ic('refresh-cw')} Coba lagi</button><button class="btn" data-keluar>Ganti akun</button></div></div></div>`;
      wadah.querySelector('[data-lagi]').onclick = () => location.reload();
      wadah.querySelector('[data-keluar]').onclick = async () => { await Cloud.keluar(); Sesi.hapus(); location.hash = '#/masuk'; location.reload(); };
    }
  };
}
async function boot() {
  pasangIkon();
  // Layar pembuka gitar: sekali per sesi, hanya bila langsung masuk aplikasi (halaman masuk punya animasinya sendiri)
  try { if (!sessionStorage.getItem('mme-pembuka') && (DEMO || localStorage.getItem('mme-auth'))) { sessionStorage.setItem('mme-pembuka', '1'); tampilPembuka(); } } catch (e) { }
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').then(reg => {
    reg.addEventListener('updatefound', () => { const w = reg.installing; w && w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) bus.emit('pembaruan', w); }); });
  }).catch(() => { });
  bus.on('pembaruan', w => { const d = dialog({ judul: 'Versi baru tersedia', lebar: 420, isi: '<p>Versi baru Moelyana Music Editing sudah diunduh. Muat ulang sekarang? Jangan lakukan saat lagu sedang diputar.</p>', kaki: '<button class="btn" data-tutup>Nanti</button><button class="btn utama" data-ya>Muat ulang</button>' }); d.el.querySelector('[data-ya]').onclick = () => { w.postMessage('lewati'); location.reload(); }; });
  try { await DB.buka(); } catch (e) { document.getElementById('app').innerHTML = '<div class="masuk"><div class="kartu"><div class="merek">Moelyana Music Editing</div><div class="info bad">' + esc(e.message) + '</div></div></div>'; return; }
  await Berkas.siapkan().catch(() => { });
  for (const [pola, h] of H) daftar(pola, h);
  shell();
  if (DEMO) {
    Sesi.terapkan(sesiDemo()); await isiDemo();
    Sinkron.kabar(); setTimeout(terimaHasilPisah, 800);
    return tampil();
  }
  Cloud.init();
  const s = await Cloud.sesi();
  if (/[?&]code=/.test(location.search)) history.replaceState(null, '', location.pathname + location.hash);
  if (!s) { Sesi.hapus(); if (!/^#\/masuk/.test(location.hash)) sessionStorage.setItem('mme-tujuan', location.hash); return pergi('/masuk', true); }
  const adaCache = Sesi.muat() && Sesi.tim;
  if (adaCache) { tampil(); Sinkron.kabar(); }
  const tunggu = adaCache ? null : tungguTim();
  const r = await Cloud.muatSaya();
  if (tunggu) tunggu.lepas();
  if (!r.ok) {
    if (r.error && (r.error.code === 'NOT_MEMBER' || r.error.code === 'AUTH_REQUIRED')) { sessionStorage.setItem('mme-galat-masuk', r.message); await Cloud.keluar(); Sesi.hapus(); return pergi('/masuk', true); }
    if (!adaCache) return tunggu.gagal(r);                    // sesi masih sah: cukup coba lagi, tidak perlu mengetik sandi ulang
    toast('Bekerja offline: ' + r.message);
  }
  if (!adaCache) { const t = sessionStorage.getItem('mme-tujuan'); sessionStorage.removeItem('mme-tujuan'); if (t && !/masuk/.test(t)) location.hash = t; else tampil(); }
  Sinkron.mulai(); setTimeout(terimaHasilPisah, 1500);
  Cloud.onAuth(ev => { if (ev === 'SIGNED_OUT') { Sesi.hapus(); pergi('/masuk', true); } });
  bus.on('sesi', () => Sinkron.dengar());
  bus.on('tolak', t => toast(t.length + ' perubahan ditolak server: ' + (t[0].alasan || ''), 'bad'));
  bus.on('kuota', m => toast(m, 'bad'));
}
boot();
