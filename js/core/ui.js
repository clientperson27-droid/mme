/* Komponen UI: toast, dialog, konfirmasi, tombol sibuk */
import { esc } from './util.js';
import { ic } from './ikon.js';

let wadah = null;
export function toast(pesan, jenis) {
  if (!pesan) return;
  if (!wadah) { wadah = document.createElement('div'); wadah.className = 'toasts'; wadah.setAttribute('role', 'status'); wadah.setAttribute('aria-live', 'polite'); document.body.appendChild(wadah); }
  const t = document.createElement('div'); t.className = 'toast' + (jenis ? ' ' + jenis : ''); t.textContent = pesan;
  wadah.appendChild(t); while (wadah.children.length > 3) wadah.firstChild.remove();
  setTimeout(() => t.remove(), jenis === 'bad' ? 6000 : 3500);
}

const terbuka = [];
/** Dialog modal. isi & kaki = HTML. Kembali { el, tutup, isi } */
export function dialog({ judul, isi, kaki, lebar, saatTutup }) {
  const lapis = document.createElement('div'); lapis.className = 'lapis';
  const fokusLama = document.activeElement;
  lapis.innerHTML = `<div class="dialog" role="dialog" aria-modal="true" aria-label="${esc(judul)}" style="--w:${lebar || 520}px">
    <div class="dk"><h2>${esc(judul)}</h2><button class="btn hantu kotak" data-tutup aria-label="Tutup">${ic('x')}</button></div>
    <div class="di">${isi || ''}</div>${kaki ? `<div class="dkaki">${kaki}</div>` : ''}</div>`;
  document.body.appendChild(lapis);
  const obj = { el: lapis, isi: lapis.querySelector('.di'), tutup };
  function tutup(nilai) {
    if (!lapis.isConnected) return;
    lapis.remove(); terbuka.splice(terbuka.indexOf(obj), 1);
    try { fokusLama && fokusLama.focus && fokusLama.focus(); } catch (e) { }
    saatTutup && saatTutup(nilai);
  }
  lapis.addEventListener('pointerdown', e => { if (e.target === lapis) lapis._bawah = true; });
  lapis.addEventListener('click', e => { if ((e.target === lapis && lapis._bawah) || e.target.closest('[data-tutup]')) tutup(); lapis._bawah = false; });
  terbuka.push(obj);
  setTimeout(() => { const f = lapis.querySelector('[autofocus],input,select,textarea,.dkaki .btn.utama') || lapis.querySelector('[data-tutup]'); f && f.focus(); }, 20);
  return obj;
}
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && terbuka.length) { e.preventDefault(); e.stopPropagation(); terbuka[terbuka.length - 1].tutup(); }
  if (e.key === 'Tab' && terbuka.length) {                     // jaga fokus tetap di dalam dialog
    const d = terbuka[terbuka.length - 1].el, f = [...d.querySelectorAll('button,input,select,textarea,a[href],[tabindex]:not([tabindex="-1"])')].filter(x => !x.disabled && x.offsetParent);
    if (!f.length) return; const a = f[0], b = f[f.length - 1];
    if (e.shiftKey && document.activeElement === a) { e.preventDefault(); b.focus(); } else if (!e.shiftKey && document.activeElement === b) { e.preventDefault(); a.focus(); }
  }
}, true);
export const adaDialog = () => terbuka.length > 0;

export function konfirmasi(html, op = {}) {
  return new Promise(res => {
    let jawab = false;
    const d = dialog({ judul: op.judul || 'Konfirmasi', lebar: 440, isi: `<div style="font-size:15.5px;line-height:1.5">${html}</div>`,
      kaki: `<button class="btn" data-tutup>Batal</button><button class="btn ${op.bahaya ? 'bahaya' : 'utama'}" data-ya>${esc(op.ok || 'Ya')}</button>`,
      saatTutup: () => res(jawab) });
    d.el.querySelector('[data-ya]').onclick = () => { jawab = true; d.tutup(); };
  });
}

/** Dialog isian satu kolom. Kembali Promise<string|null> */
export function tanya({ judul, label, nilai = '', tipe = 'text', min, max, ok = 'Simpan', bantuan = '' }) {
  return new Promise(res => {
    let hasil = null;
    const d = dialog({ judul, lebar: 420, isi: `<form data-f class="form"><label class="f"><span>${esc(label)}</span><input class="in" name="v" type="${tipe}" value="${esc(nilai)}" ${min != null ? 'min="' + min + '"' : ''} ${max != null ? 'max="' + max + '"' : ''} maxlength="60" autofocus></label>${bantuan ? '<p class="mut kecil" style="margin:0">' + esc(bantuan) + '</p>' : ''}</form>`,
      kaki: `<button class="btn" data-tutup>Batal</button><button class="btn utama" data-ok>${esc(ok)}</button>`, saatTutup: () => res(hasil) });
    const f = d.el.querySelector('[data-f]'), kirim = () => { const v = f.v.value.trim(); if (!v) { f.v.focus(); return; } hasil = v; d.tutup(); };
    d.el.querySelector('[data-ok]').onclick = kirim; f.onsubmit = e => { e.preventDefault(); kirim(); };
    setTimeout(() => { try { f.v.select(); } catch (e) { } }, 30);
  });
}

/** Tombol sibuk: nonaktif + label sementara selama fn berjalan */
export async function sibuk(btn, fn, label) {
  if (!btn) return fn();
  const h = btn.innerHTML; btn.disabled = true; btn.innerHTML = '<span class="muat" aria-hidden="true"></span>' + (label ? ' ' + esc(label) : '');
  try { return await fn(); } finally { if (btn.isConnected) { btn.disabled = false; btn.innerHTML = h; } }
}

export const kredit = () => `<footer class="kredit">© ${new Date().getFullYear()} Moelyana Music Editing · created by <span class="by-rm"><img src="img/rm-digital-studio.png" width="26" height="16" alt=""><b>RM Digital Studio</b></span></footer>`;
