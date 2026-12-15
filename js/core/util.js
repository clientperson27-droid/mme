/* Utilitas umum MME */
export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const fmt = t => { t = Math.max(0, t || 0); const m = Math.floor(t / 60), s = Math.floor(t % 60); return m + ':' + String(s).padStart(2, '0'); };
export const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = crypto.getRandomValues(new Uint8Array(1))[0] & 15; return (c === 'x' ? r : (r & 3) | 8).toString(16); }));
export const nowIso = () => new Date().toISOString();
export function debounce(fn, ms) { let t; return function (...a) { clearTimeout(t); t = setTimeout(() => fn.apply(this, a), ms); }; }
export const ukuran = b => { b = +b || 0; return b < 1048576 ? Math.max(1, Math.round(b / 1024)) + ' KB' : b < 1073741824 ? (b / 1048576).toFixed(b < 10485760 ? 1 : 0).replace('.', ',') + ' MB' : (b / 1073741824).toFixed(1).replace('.', ',') + ' GB'; };
export const extDari = n => (String(n).match(/\.([a-z0-9]+)$/i) || [, ''])[1].toLowerCase();
export const namaBersih = n => String(n).replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').replace(/\s*[-–]\s*/g, ' - ').replace(/\s+/g, ' ').trim();
export async function sha256(buf) { const h = await crypto.subtle.digest('SHA-256', buf); return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join(''); }

const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
export function tglPanjang(iso) { if (!iso) return 'Tanggal belum diatur'; const d = new Date(iso); if (isNaN(d)) return '-'; return HARI[d.getDay()] + ', ' + d.getDate() + ' ' + BULAN[d.getMonth()] + ' ' + d.getFullYear() + ' · ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }
export function tglPendek(iso) { if (!iso) return '-'; const d = new Date(iso); return isNaN(d) ? '-' : d.getDate() + ' ' + BULAN[d.getMonth()] + ' ' + d.getFullYear(); }
/** ISO → nilai <input type=datetime-local> (waktu lokal) dan sebaliknya */
export function keInputWaktu(iso) { if (!iso) return ''; const d = new Date(iso); if (isNaN(d)) return ''; const p = n => String(n).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + 'T' + p(d.getHours()) + ':' + p(d.getMinutes()); }
export function dariInputWaktu(v) { if (!v) return null; const d = new Date(v); return isNaN(d) ? null : d.toISOString(); }

/** Bus kejadian sederhana untuk seluruh aplikasi */
const _bus = new EventTarget();
export const bus = {
  on(nama, fn) { const h = e => fn(e.detail); _bus.addEventListener(nama, h); return () => _bus.removeEventListener(nama, h); },
  emit(nama, detail) { _bus.dispatchEvent(new CustomEvent(nama, { detail })); }
};

/** Penyimpanan kecil per perangkat */
export const lokal = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } },
  del(k) { try { localStorage.removeItem(k); } catch (e) { } }
};

/** Warna track dari namanya (sesuai token desain) */
export function warnaTrack(nama) {
  const n = String(nama).toLowerCase();
  if (/drum|kick|snare|perc|hat|tom|cajon/.test(n)) return '#E5534B';
  if (/bass/.test(n)) return '#F0883E';
  if (/gitar|guitar|gtr|ac\.?g|el\.?g/.test(n)) return '#E3B341';
  if (/key|piano|organ|synth|rhodes|ep\b/.test(n)) return '#57AB5A';
  if (/pad|string|amb/.test(n)) return '#39C5BB';
  if (/vok|vocal|vox|bv|choir|lead|guide|panduan/.test(n)) return '#539BF5';
  if (/click|klik|metro/.test(n)) return '#8B949E';
  return '#B083F0';
}
export const WARNA_LAGU = ['#3DDC84', '#539BF5', '#E3B341', '#F0883E', '#E5534B', '#B083F0', '#39C5BB', '#8B949E'];
