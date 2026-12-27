/* Halaman lagu — mode Edit bertahap (seperti sequencer panggung):
   1 Lagu & Track · 2 Chord & Lirik · 3 Penanda Bagian · 4 Klik & Aba-aba · 5 Aransemen, dengan bilah transport di bawah. */
import { Sesi } from '../core/sesi.js';
import { DB } from '../core/db.js';
import { Berkas } from '../core/berkas.js';
import { Pemain } from '../core/pemain.js';
import { pasangTransport } from '../core/transport.js';
import { kotakMuat } from '../core/muat.js';
import { esc, $, $$ } from '../core/util.js';
import { ic } from '../core/ikon.js';
import { nadaLagu, teksGeser } from '../core/nada.js';
import { toast } from '../core/ui.js';
import { pergi } from '../core/router.js';
import { lagu, trackLagu, kunciTampil } from './bersama.js';
import { hapusLagu } from './hapus.js';
import { LangkahTrack } from './langkah-track.js';
import { LangkahChart } from './langkah-chart.js';
import { LangkahPenanda } from './langkah-penanda.js';
import { LangkahAba } from './langkah-aba.js';
import { LangkahAransemen } from './langkah-aransemen.js';

const LANGKAH = [
  ['track', 'Lagu & Track', 'Audio, tempo, ketukan 1', LangkahTrack],
  ['chart', 'Chord & Lirik', 'Bagian, chord, lirik', LangkahChart],
  ['penanda', 'Penanda Bagian', 'Di mana tiap bagian mulai', LangkahPenanda],
  ['aba', 'Klik & Aba-aba', 'Click dan aba-aba per bagian', LangkahAba],
  ['aransemen', 'Aransemen', 'Iringan, susunan, rekam', LangkahAransemen]
];
const LAMA = { arrange: 'track', mixer: 'track', info: 'track', chart: 'chart' };
const PUNCAK = new Map();      // id lagu → { sig, data, dur }

/** Puncak gelombang gabungan semua track: 100 nilai per detik. */
export function puncakLagu(id, tracks) {
  const sig = tracks.map(t => t.id + ':' + t.buffer.length).join('|'), ada = PUNCAK.get(id);
  if (ada && ada.sig === sig) return ada;
  const dur = Math.max(0, ...tracks.map(t => t.buffer.duration)), n = Math.max(1, Math.ceil(dur * 100)), data = new Float32Array(n);
  for (const t of tracks) {
    const ch = t.buffer.getChannelData(0), per = t.buffer.sampleRate / 100;
    for (let i = 0; i < n; i++) { const a = Math.floor(i * per), b = Math.min(ch.length, Math.floor((i + 1) * per)); let m = 0; for (let j = a; j < b; j += 3) { const v = Math.abs(ch[j]); if (v > m) m = v; } if (m > data[i]) data[i] = m; }
  }
  const o = { sig, data, dur }; PUNCAK.set(id, o); return o;
}

export const EditLagu = {
  id: 'edit', nav: 'lagu',
  async render(ctx) {
    const id = ctx.param[0], s0 = lagu(id), bisa = Sesi.boleh('konten');
    let langkah = LAMA[ctx.param[1]] || ctx.param[1] || 'track';
    if (!LANGKAH.some(x => x[0] === langkah)) langkah = 'track';
    if (!bisa) langkah = 'chart';
    if (!s0) { ctx.el.innerHTML = `<div class="kepala"><a class="btn hantu kotak" href="#/lagu" aria-label="Kembali">${ic('arrow-left')}</a><h1>Lagu tidak ditemukan</h1></div><div class="kosong">Lagu ini mungkin sudah dihapus.</div>`; return; }
    ctx.el.innerHTML = `<div class="studio">
      <div class="st-kepala"><a class="btn hantu kotak" href="#/lagu" aria-label="Kembali ke bank lagu">${ic('arrow-left')}</a>
        <div class="st-judul"><h1 data-judul></h1><small class="mut" data-meta></small></div>
        <div class="aksi">${bisa ? `<button class="btn hantu kotak" data-hapus aria-label="Hapus lagu" title="Hapus lagu">${ic('trash-2')}</button>` : ''}
          ${Sesi.boleh('panggung') ? `<span class="seg mode" role="group" aria-label="Mode"><button aria-pressed="true">${ic('pencil', 'sm')} Edit</button><a href="#/panggung/-?lagu=${id}" role="button">${ic('monitor-play', 'sm')} Panggung</a></span>` : ''}</div></div>
      ${bisa ? `<nav class="stepper" aria-label="Langkah edit lagu">${LANGKAH.map(([k, t, sub], i) => `<button data-langkah="${k}" aria-current="${k === langkah ? 'step' : 'false'}"><span class="no">${i + 1}</span><span class="tx"><b>${t}</b><small>${sub}</small></span></button>`).join('')}</nav>` : ''}
      <p class="pesan" data-pesan role="status"></p>
      <div class="st-isi" data-isi></div>
      <div data-transport></div></div>`;
    const isi = $('[data-isi]', ctx.el), studio = $('.studio', ctx.el);
    kepala(); studio.classList.add('sedang-muat'); ctx.pasang();                       // judul & langkah tampil dulu, audio menyusul
    const km = kotakMuat(isi, id); ctx.saatLepas(km.tutup);
    const E = await Pemain.siapkan();
    let raf = 0, galatMuat = '', lepasLangkah = null;
    const pesan = m => { const p = $('[data-pesan]', ctx.el); if (p) p.textContent = m || ''; };
    const S = {
      id, bisa, E, ctx, isi, pesan, frame: null,
      lagu: () => lagu(id),
      get song() { return Pemain.laguId === id ? E.song : null; },
      get galat() { return galatMuat; },
      puncak: () => (E.song && Pemain.laguId === id && E.tracks.length ? puncakLagu(id, E.tracks) : null),
      kepala, muat, gambarUlang: () => gambarLangkah(),
      async muatUlang() { const was = E.playing; if (was) Pemain.stop(); Pemain.laguId = null; await muat(); tp.gambarPeta(S.song); kepala(); return was; },
      pergiLangkah: k => pilihLangkah(k)
    };
    function kepala() { const s = lagu(id); if (!s) return; $('[data-judul]', ctx.el).textContent = s.title + (s.artist ? ' — ' + s.artist : ''); $('[data-meta]', ctx.el).textContent = [s.song_key ? 'Kunci ' + kunciTampil(s, nadaLagu(s)) : (nadaLagu(s) ? 'Nada ' + teksGeser(nadaLagu(s)) : 'Kunci –'), s.bpm ? (+s.bpm).toFixed(s.bpm % 1 ? 1 : 0) + ' BPM' : '', s.meter || '4/4', trackLagu(id).length + ' track'].filter(Boolean).join(' · '); }
    const trkSig = () => trackLagu(id).map(t => t.id + (Berkas.ada(t.file_hash) ? '+' : '-')).sort().join();
    let trkMuat = '';
    async function muat() {
      galatMuat = ''; trkMuat = trkSig();
      try { const song = Pemain.laguId === id && E.song ? E.song : await Pemain.muat(id); await Pemain.pastikanTempo(id); pesan(song.tracks.length ? '' : 'Lagu tanpa audio: click dan aba-aba tetap jalan sesuai peta lagu.'); }
      catch (e) { if (e.batal) return; galatMuat = e.message; pesan(e.message); }
    }
    ctx.on('pesan', pesan);
    ctx.on('memuat', m => { if (m.id === id && m.teks && !studio.classList.contains('sedang-muat')) pesan(m.teks); });
    const tp = pasangTransport($('[data-transport]', ctx.el), {
      tandai: bisa ? () => (S.tandai ? S.tandai() : Pemain.tandai()) : null,
      sebelumAksi: async () => { if (Pemain.memuat) { toast('Audio masih disiapkan. Tunggu sebentar.'); return false; } if (!E.song || Pemain.laguId !== id) { if (galatMuat) { toast(galatMuat, 'bad'); return false; } await muat(); tp.gambarPeta(S.song); } }
    });
    await muat(); km.tutup();
    if (ctx.basi()) return;
    studio.classList.remove('sedang-muat');
    tp.gambarPeta(S.song);
    Pemain.kendali = { tandai: () => (S.tandai ? S.tandai() : Pemain.tandai()) };
    ctx.saatLepas(() => { cancelAnimationFrame(raf); Pemain.kendali = null; Pemain.lepasTempo();                                 // tempo latihan hanya selama halaman lagu ini terbuka
      if (lepasLangkah) lepasLangkah(); });
    ctx.on('peta', sid => { if (sid === id) { tp.gambarPeta(S.song); S.saatPeta && S.saatPeta(); } });

    function frame() {
      if (ctx.basi()) return;
      raf = requestAnimationFrame(frame);
      const i = Pemain.laguId === id ? E.info() : null; if (!i) return;
      tp.update(i); if (S.frame) S.frame(i);
    }
    raf = requestAnimationFrame(frame);

    function pilihLangkah(k) {
      langkah = k; $$('[data-langkah]', ctx.el).forEach(b => b.setAttribute('aria-current', b.dataset.langkah === k ? 'step' : 'false'));
      history.replaceState(null, '', '#/lagu/' + id + '/' + k); gambarLangkah();
    }
    function gambarLangkah() {
      if (lepasLangkah) { lepasLangkah(); lepasLangkah = null; }
      S.frame = null; S.tandai = null; S.saatPeta = null; S.saatData = null;
      const el = document.createElement('div'); el.className = 'st-isi-dalam'; isi.replaceChildren(el); S.isi = el;     // elemen baru tiap gambar: pendengar event lama ikut hilang
      const L = LANGKAH.find(x => x[0] === langkah)[3];
      lepasLangkah = L.render(S) || null;
    }
    ctx.el.addEventListener('click', async e => {
      const b = e.target.closest('[data-langkah]'); if (b) { pilihLangkah(b.dataset.langkah); return; }
      if (e.target.closest('[data-hapus]')) { if (await hapusLagu([id])) pergi('/lagu'); }
    });
    gambarLangkah();
    /* perubahan dari server (perangkat lain): muat ulang bila data lagu ini berubah */
    /* tanda isi (bukan waktu ubah): gema simpanan sendiri dari server dan status unggah tidak menggambar ulang halaman */
    const kanon = v => (Array.isArray(v) ? '[' + v.map(kanon).join() + ']' : v && typeof v === 'object' ? '{' + Object.keys(v).sort().filter(k => v[k] !== undefined && v[k] !== null).map(k => k + ':' + kanon(v[k])).join() + '}' : JSON.stringify(v ?? null));
    const sig = () => { const s = lagu(id); return s ? kanon([['title', 'artist', 'song_key', 'meter', 'tags', 'color', 'notes', 'beat_map', 'sections', 'chart', 'mix'].map(k => s[k] || null), +s.bpm || 0, trackLagu(id).map(t => [t.id, t.name, t.color, t.output, t.position, t.file_hash, !!Berkas.ada(t.file_hash), langkah === 'track' && !!t.uploaded])]) : 'x'; };
    let sigLama = sig();
    ctx.onData(async () => {
      if (!lagu(id)) return pergi('/lagu');
      const n = sig(); if (n === sigLama) return; sigLama = n; kepala();
      // track bertambah/berkurang (mis. hasil pisah instrumen, unggahan perangkat lain): mesin dimuat ulang di semua langkah
      const trkBaru = trkSig() !== trkMuat || Pemain.laguId !== id, sudah = trkBaru && !E.playing;
      if (sudah) { Pemain.laguId = null; await muat(); tp.gambarPeta(S.song); kepala(); }
      if (S.saatData) { if (S.saatData() === 'tahan') return; }
      if (!E.playing && !sudah) { Pemain.laguId = null; await muat(); tp.gambarPeta(S.song); }
      gambarLangkah();
    }, 600);
    S.catatSig = () => { sigLama = sig(); };
  }
};
