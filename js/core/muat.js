/* Kotak "Menyiapkan lagu": tampil selama audio lagu diunduh dan dibuka, lengkap dengan kemajuannya.
   Muncul hanya bila prosesnya lebih dari 0,15 detik, supaya lagu yang sudah siap tidak berkedip. */
import { bus, esc, ukuran } from './util.js';

/** Kejadian 'memuat' → { teks, persen }. Unduh dihitung 70%, membuka file 30%. */
export function kemajuan(m) {
  if (!m || !m.n) return { teks: (m && m.teks) || 'Menyiapkan audio…', persen: null };
  const f = m.byteTotal ? m.byte / m.byteTotal : m.i / m.n;
  if (m.tahap === 'unduh') return { teks: 'Mengunduh audio: ' + m.i + ' dari ' + m.n + ' track' + (m.byteTotal ? ' · ' + ukuran(m.byteTotal) : ''), persen: 4 + 66 * f };
  if (m.tahap === 'buka') return { teks: 'Membuka ' + m.nama + ' (' + (m.i + 1) + ' dari ' + m.n + ')', persen: (m.unduh ? 70 : 4) + (m.unduh ? 30 : 96) * (m.i / m.n) };
  return { teks: m.teks || 'Menyiapkan audio…', persen: null };
}

export function kotakMuat(wadah, songId, judul) {
  const el = document.createElement('div'); el.className = 'kotak-muat'; el.setAttribute('role', 'status');
  el.innerHTML = `<span class="muat" aria-hidden="true"></span><div class="km-isi"><b>${esc(judul || 'Menyiapkan lagu')}</b><small data-t>Menyiapkan audio…</small><div class="bilah" aria-hidden="true"><i data-b></i></div></div>`;
  const teks = el.querySelector('[data-t]'), bar = el.querySelector('[data-b]');
  const lepas = bus.on('memuat', m => {
    if (m.id !== songId || !m.on) return;
    const k = kemajuan(m); teks.textContent = k.teks; if (k.persen != null) bar.style.width = Math.min(100, k.persen).toFixed(1) + '%';
  });
  const t = setTimeout(() => wadah.appendChild(el), 150);
  return { tutup() { clearTimeout(t); lepas(); el.remove(); } };
}
