/* Sambungan ke halaman Pisahkan instrumen (pisah.html, berjalan di tab sendiri agar CPU bisa multi-thread).
   Hasil stem diterima lewat BroadcastChannel / antrean localStorage, lalu dijadikan track lagu (sinkron seperti track biasa). */
import { Sesi } from '../core/sesi.js';
import { DB } from '../core/db.js';
import { Berkas } from '../core/berkas.js';
import { Pemain } from '../core/pemain.js';
import { esc, uuid, warnaTrack, bus } from '../core/util.js';
import { toast, dialog } from '../core/ui.js';
import { lagu, trackLagu } from './bersama.js';

const KUNCI = 'mme-pisah-antre', WARNA = { drums: '#E5534B', bass: '#F0883E', other: '#B083F0', vocals: '#539BF5', guitar: '#E3B341', piano: '#57AB5A' };

export function bukaPemisah(id) {
  const url = 'pisah.html#' + encodeURIComponent(id), cfg = window.APP_CONFIG || {};
  if (cfg.PISAH_SEMATAN) return bukaDiSini(url);                 // mis. di pratinjau artifact: tab baru diblokir
  const w = window.open(url, 'mme-pisah');
  if (!w) {
    const d = dialog({ judul: 'Pisahkan instrumen', lebar: 460, isi: '<p>Browser memblokir tab baru. Buka di tab baru lewat tombol di bawah (lebih cepat, CPU bisa multi-thread), atau buka di halaman ini.</p>',
      kaki: `<button class="btn" data-sini>Buka di halaman ini</button><a class="btn utama" href="${esc(url)}" target="mme-pisah" rel="noopener" data-tutup>Buka di tab baru</a>` });
    d.el.querySelector('[data-sini]').onclick = () => { d.tutup(); bukaDiSini(url); };
    return d;
  }
  toast('Halaman pemisah terbuka di tab baru. Hasilnya otomatis masuk ke lagu ini.');
}
/** Halaman pemisah di dalam halaman ini (iframe). Tanpa isolasi lintas-origin CPU hanya 1 thread; WebGPU tetap bisa. */
function bukaDiSini(url) {
  const lapis = document.createElement('div'); lapis.className = 'lapis-pisah'; lapis.setAttribute('role', 'dialog'); lapis.setAttribute('aria-label', 'Pisahkan instrumen');
  lapis.innerHTML = `<div class="lp-atas"><b>Pisahkan instrumen</b><span class="mut kecil">Hasil yang disimpan langsung masuk ke lagu.</span><button class="btn kecil" data-tutup>Selesai</button></div><iframe src="${esc(url)}" title="Pisahkan instrumen"></iframe>`;
  document.body.appendChild(lapis);
  lapis.querySelector('[data-tutup]').onclick = () => {
    let sibuk = ''; try { sibuk = lapis.querySelector('iframe').contentWindow.__mmeSibuk || ''; } catch (e) { }
    if (sibuk === 'menyimpan') return toast('Tunggu sebentar, track sedang disimpan…');
    lapis.remove(); terimaHasilPisah();
  };
}

let jalan = false;
export async function terimaHasilPisah() {
  if (jalan) return; jalan = true;
  try {
    let q = []; try { q = JSON.parse(localStorage.getItem(KUNCI) || '[]'); } catch (e) { }
    if (!q.length) return;
    const sisa = [];
    for (const m of q) {
      const s = lagu(m.songId);
      if (!s) { if (Date.now() - (m.waktu || 0) < 864e5) sisa.push(m); continue; }       // mungkin tim lain / belum termuat
      await Berkas.siapkan();
      const ada = new Set(trackLagu(m.songId).map(t => t.file_hash)); let pos = trackLagu(m.songId).length, n = 0;
      const rows = [];
      for (const st of m.stems) {
        if (ada.has(st.hash) || !Berkas.ada(st.hash)) continue;
        rows.push(['song_tracks', { id: uuid(), team_id: s.team_id || Sesi.tim, song_id: m.songId, name: st.nama, color: WARNA[st.id] || warnaTrack(st.nama), file_hash: st.hash, file_ext: st.ext, file_size: st.size, mime: st.mime, duration: +(+st.duration || 0).toFixed(2), vol: 0.85, output: 'PA', position: pos++, uploaded: false }]); n++;
      }
      if (rows.length) {
        const mix = Object.assign({}, s.mix || {}); if (m.sumber) mix[m.sumber] = Object.assign({}, mix[m.sumber] || {}, { mute: true });
        rows.push(['songs', { id: m.songId, mix }]);
        await DB.simpanBanyak(rows);
        if (Pemain.laguId === m.songId) { Pemain.stop(); Pemain.laguId = null; }
        toast(n + ' track hasil pisah instrumen ditambahkan ke "' + s.title + '". Lagu asli dibisukan.', 'ok');
        bus.emit('peta', m.songId);
      }
    }
    localStorage.setItem(KUNCI, JSON.stringify(sisa));
  } finally { jalan = false; }
}
try { const bc = new BroadcastChannel('mme-pisah'); bc.onmessage = () => setTimeout(terimaHasilPisah, 200); } catch (e) { }
window.addEventListener('storage', e => { if (e.key === KUNCI) terimaHasilPisah(); });
