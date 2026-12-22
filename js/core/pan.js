/* Slider pan kiri–kanan: isi garis mulai dari tengah, tanda di tengah, dan angka yang bisa ditekan untuk kembali ke tengah.
   Nilai dalam persen: −100 (kiri penuh) … 0 (tengah) … 100 (kanan penuh). */
import { esc } from './util.js';

export const teksPan = p => { p = Math.round(+p || 0); return !p ? 'Tengah' : (p < 0 ? 'Kiri ' : 'Kanan ') + Math.abs(p); };
const frak = p => ((Math.max(-100, Math.min(100, +p || 0)) + 100) / 200).toFixed(3);

/** attr = nama atribut data untuk slider (mis. "pan"), k = kunci track, nama = nama track untuk pembaca layar. */
export function panHtml(attr, k, p, nama) {
  p = Math.round(+p || 0);
  return `<input class="pan-in" type="range" min="-100" max="100" step="5" value="${p}" style="--f:${frak(p)}" data-${attr}="${k}" aria-label="Pan ${esc(nama)}, kiri sampai kanan" aria-valuetext="${teksPan(p)}"><button type="button" class="pan-nilai num" data-pan0="${k}" title="Tekan untuk kembali ke tengah" aria-label="Pan ${esc(nama)} ke tengah" ${p ? '' : 'disabled'}>${teksPan(p)}</button>`;
}
/** Perbarui tampilan slider + angkanya setelah nilai berubah. */
export function setPanUi(wadah, attr, k, p) {
  p = Math.round(+p || 0);
  const i = wadah.querySelector(`[data-${attr}="${k}"]`), n = wadah.querySelector(`[data-pan0="${k}"]`);
  if (i) { if (+i.value !== p) i.value = p; i.style.setProperty('--f', frak(p)); i.setAttribute('aria-valuetext', teksPan(p)); }
  if (n) { n.textContent = teksPan(p); n.disabled = !p; }
}
