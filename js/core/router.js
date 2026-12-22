/* Router hash: pindah menu instan (data dibaca dari memori), tanpa panggilan jaringan. */
import { bus, debounce } from './util.js';
import { kredit } from './ui.js';

const RUTE = [];
let aktif = null, seq = 0;
export function daftar(pola, halaman) { RUTE.push([pola, halaman]); }
export function pergi(hash, ganti) { if (ganti) history.replaceState(null, '', '#' + hash); else location.hash = hash; if (ganti) tampil(); }
export const kini = () => aktif;

export function cocok(path) {
  for (const [pola, h] of RUTE) { const m = path.match(pola); if (m) return { h, param: m.slice(1).map(v => (v == null ? v : decodeURIComponent(v))) }; }
  return null;
}
export async function tampil() {
  const raw = location.hash.replace(/^#/, '') || '/', [path, qs] = raw.split('?');
  const q = Object.fromEntries(new URLSearchParams(qs || ''));
  const c = cocok(path) || cocok('/');
  if (aktif && aktif.lepas) aktif.lepas.forEach(f => { try { f(); } catch (e) { } });
  const id = ++seq, wadah = document.getElementById('isi');
  const ctx = {
    param: c.param, q, path, lepas: [], basi: () => id !== seq,
    on(nama, fn) { this.lepas.push(bus.on(nama, fn)); },
    /** panggil fn saat data lokal berubah (didebounce), kecuali pengguna sedang mengetik di halaman */
    onData(fn, ms) { const d = debounce(() => { if (id !== seq) return; const a = document.activeElement; if (a && a.closest && a.closest('#isi') && a.matches('input,textarea,select') && !a.dataset.bebas) { ctx._tunda = fn; return; } fn(); }, ms || 150); this.on('data', d); this.on('sesi', d); },
    saatLepas(f) { this.lepas.push(f); },
    /** Tampilkan halaman sekarang juga walau render belum selesai (mis. audio masih diunduh). */
    pasang() { if (ctx.terpasang || id !== seq) return; ctx.terpasang = true; pasangKe(wadah, c.h, el); }
  };
  aktif = ctx; aktif.halaman = c.h;
  document.body.dataset.halaman = c.h.id || '';
  bus.emit('rute', { id: c.h.id, nav: c.h.nav });
  const el = document.createElement('div'); el.className = c.h.penuh ? 'ikut' : 'halaman'; ctx.el = el;
  // halaman yang lambat: isi lama diganti tanda memuat, supaya tidak terasa macet
  const lambat = setTimeout(() => { if (id === seq && !ctx.terpasang) wadah.innerHTML = '<div class="halaman hal-muat" role="status"><p><span class="muat" aria-hidden="true"></span> Memuat…</p><div class="skel"></div><div class="skel"></div><div class="skel"></div></div>'; }, 250);
  try { await c.h.render(ctx); }
  catch (e) { console.error(e); el.innerHTML = '<div class="panel"><div class="info bad">Halaman gagal dibuka: ' + String(e.message || e) + '</div></div>'; }
  clearTimeout(lambat);
  ctx.pasang();
}
function pasangKe(wadah, h, el) {
  wadah.replaceChildren(el);
  if (h.kredit !== false && !h.penuh) wadah.insertAdjacentHTML('beforeend', kredit());
  if (!h.penuh) { const h1 = el.querySelector('h1'); document.title = (h1 ? h1.textContent + ' · ' : '') + 'Moelyana Music Editing'; }
  if (!(aktif && aktif.q._scroll)) window.scrollTo(0, 0);
}
window.addEventListener('hashchange', tampil);
document.addEventListener('focusout', () => { const a = aktif; if (a && a._tunda) { const f = a._tunda; a._tunda = null; setTimeout(() => { const x = document.activeElement; if (!(x && x.closest && x.closest('#isi') && x.matches('input,textarea,select'))) f(); else a._tunda = f; }, 50); } });
