/* Paket suara: click & aba-aba milik pengguna, dipasang dari ZIP atau beberapa file audio.
   Aplikasi hanya mengambil yang diperlukan (dikenali dari nama file), memotong hening di awal, menyamakan kerasnya,
   lalu menyimpannya DI PERANGKAT INI saja. File aslinya tidak diunggah dan tidak ikut ke kode aplikasi,
   karena kebanyakan paket suara melarang penyebaran ulang. */
import { decode } from './engine.js';

/* ============================ Mengenali nama file ============================ */
const ANGKA = { one: 1, two: 2, three: 3, four: 4, satu: 1, dua: 2, tiga: 3, empat: 4 };
const BUANG = /\b(wt|worship|tutorials|vocal|voice|vox|suara|cues?|aba|counts?|guide|male|female|pria|wanita|english|indonesia|en|id)\b/g;
/** Kunci aba-aba dari nama file ("PreChorus.wav" → pre, "Verse 2.mp3" → verse2, "3.wav" → c3), atau null. */
export function kunciAba(nama) {
  let n = String(nama).replace(/^.*[\\/]/, '').replace(/\.[a-z0-9]+$/i, '').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
  n = n.replace(/\([^)]*\)/g, ' ').replace(/[_\-.]+/g, ' ').replace(BUANG, ' ').replace(/\s+/g, '');
  const m = n.match(/^([a-z]*)(\d?)$/); if (!m) return null;
  const [, k, no] = m;
  if (!k) return no >= '1' && no <= '4' ? 'c' + no : null;
  if (ANGKA[k] && !no) return 'c' + ANGKA[k];
  const pakai = (dasar, maks, mulai = 1) => (!no ? dasar : +no >= mulai && +no <= maks ? dasar + no : +no === 1 ? dasar : null);
  if (k === 'intro') return 'intro';
  if (/^(verse|bait|ayat)$/.test(k)) return pakai('verse', 4);
  if (/^pre(chorus|reff?)?$/.test(k)) return pakai('pre', 3);
  if (/^(chorus|reff?|refrain)$/.test(k)) return pakai('chorus', 4);
  if (k === 'bridge') return pakai('bridge', 2, 2);
  if (/^(inst|instrumental|interlude|musik)$/.test(k)) return pakai('inst', 2, 2);
  if (/^(tag|vamp|outro|go|solo|break)$/.test(k) && !no) return k;
  if (/^(end|ending)$/.test(k) && !no) return 'ending';
  return null;
}
const DIDUKUNG = /\.(wav|mp3|ogg|opus|m4a|aac|flac|webm)$/i;
/** Click dari nama file → { jenis, peran } ; peran: loop (satu bar) atau hi/lo/sub (satu ketukan). null bila bukan click. */
export function infoKlik(jalur) {
  const base = String(jalur).replace(/^.*[\\/]/, '').replace(/\.[a-z0-9]+$/i, '').toLowerCase();
  if (!/(click|klik|metronom)/.test(base) && !/(^|[\\/])(clicks?|klik|metronom\w*)[\\/]/i.test(jalur)) return null;
  const birama = (base.match(/(\d)[-_ ]?(4|8)(?=\D|$)/) || [])[0] || '';
  const jenis = /hard|keras/.test(base) ? 'Hard' : /soft|lembut|halus/.test(base) ? 'Soft' : '';
  const peran = /accent|aksen|\bhi(gh)?\b|down ?beat|tinggi/.test(base) ? 'hi' : /\bsub\b|8th|1-8|kecil/.test(base) && !birama ? 'sub' : /\blo(w)?\b|normal|rendah/.test(base) ? 'lo' : 'loop';
  // loop 4/4 yang berisi ketukan kecil paling lengkap: pilihan pertama
  let nilai = 0; if (/4[-_ ]?4/.test(birama)) nilai += 4; if (/16th|1-16/.test(base)) nilai -= 2; if (/4ths?|quarter/.test(base)) nilai -= 1;
  return { jenis, peran, nilai };
}

/** Pilih file yang dipakai dari daftar [{ nama, ukuran }]. Kembali { aba: {kunci: item}, klik: { jenis: {loop|hi|lo|sub: item} } }. */
export function pilihFile(daftar) {
  const aba = {}, klik = {}, nilaiAba = {};
  for (const f of daftar) {
    if (/(^|\/)(__MACOSX|\.)/.test(f.nama) || !DIDUKUNG.test(f.nama)) continue;
    const c = infoKlik(f.nama);
    if (c) {
      const g = klik[c.jenis || 'Paket'] = klik[c.jenis || 'Paket'] || {}, lama = g[c.peran];
      if (!lama || c.nilai > lama._n) g[c.peran] = Object.assign({}, f, { _n: c.nilai });
      continue;
    }
    const k = kunciAba(f.nama); if (!k) continue;
    // kata tunggal lebih baik daripada file satu bar yang sudah berisi hitungan ("Chorus (4-4).wav")
    const n = (/\(\s*\d\s*[-_/]\s*\d\s*\)|\d-\d/.test(f.nama.replace(/^.*\//, '')) ? -10 : 0) + (/\.wav$/i.test(f.nama) ? 1 : 0) + (/individual|satuan|single/i.test(f.nama) ? 2 : 0);
    if (!(k in aba) || n > nilaiAba[k]) { aba[k] = f; nilaiAba[k] = n; }
  }
  return { aba, klik };
}

/* ============================ Membaca ZIP ============================ */
/** Daftar isi ZIP tanpa membaca seluruh file. Kembali [{ nama, ukuran, buka() → ArrayBuffer }]. */
export async function isiZip(file) {
  const ekor = Math.min(file.size, 65557), t = new DataView(await file.slice(file.size - ekor).arrayBuffer());
  let p = -1; for (let i = t.byteLength - 22; i >= 0; i--) if (t.getUint32(i, true) === 0x06054b50) { p = i; break; }
  if (p < 0) throw new Error('File ZIP rusak atau tidak lengkap.');
  const n = t.getUint16(p + 10, true), besar = t.getUint32(p + 12, true), mulai = t.getUint32(p + 16, true);
  if (mulai === 0xffffffff) throw new Error('ZIP terlalu besar (ZIP64). Buka ZIP-nya, lalu pilih file audionya langsung.');
  const d = new DataView(await file.slice(mulai, mulai + besar).arrayBuffer()), out = [];
  for (let i = 0, q = 0; i < n && q + 46 <= d.byteLength; i++) {
    if (d.getUint32(q, true) !== 0x02014b50) break;
    const flag = d.getUint16(q + 8, true), cara = d.getUint16(q + 10, true), padat = d.getUint32(q + 20, true), ukuran = d.getUint32(q + 24, true);
    const ln = d.getUint16(q + 28, true), le = d.getUint16(q + 30, true), lk = d.getUint16(q + 32, true), pos = d.getUint32(q + 42, true);
    const nama = new TextDecoder().decode(new Uint8Array(d.buffer, d.byteOffset + q + 46, ln)); q += 46 + ln + le + lk;
    if (nama.endsWith('/')) continue;
    out.push({ nama, ukuran, async buka() {
      if (flag & 1) throw new Error('ZIP ini memakai kata sandi. Buka ZIP-nya dulu, lalu pilih file audionya.');
      if (ukuran > 60e6) throw new Error(nama + ' terlalu besar.');
      const h = new DataView(await file.slice(pos, pos + 30).arrayBuffer()), a = pos + 30 + h.getUint16(26, true) + h.getUint16(28, true), b = file.slice(a, a + padat);
      if (cara === 0) return b.arrayBuffer();
      if (cara !== 8 || typeof DecompressionStream === 'undefined') throw new Error('ZIP ini tidak bisa dibuka browser. Buka ZIP-nya dulu, lalu pilih file audionya.');
      return new Response(b.stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();
    } });
  }
  return out;
}

/* ============================ Mengolah suara ============================ */
const db = v => Math.pow(10, v / 20);
function mono(buf) { const n = buf.length, x = new Float32Array(n), c = buf.numberOfChannels; for (let k = 0; k < c; k++) { const d = buf.getChannelData(k); for (let i = 0; i < n; i++) x[i] += d[i] / c; } return x; }
function puncak(x, a = 0, b = x.length) { let m = 0; for (let i = a; i < b; i++) { const v = Math.abs(x[i]); if (v > m) m = v; } return m; }
/** Buang hening di awal & akhir (sisakan 3 ms sebelum bunyi), beri ekor halus supaya tidak "tek". */
export function potong(x, sr, ambang = 0.012) {
  const th = puncak(x) * ambang; let a = 0, b = x.length - 1; while (a < b && Math.abs(x[a]) < th) a++; while (b > a && Math.abs(x[b]) < th) b--;
  a = Math.max(0, a - Math.round(sr * 0.003)); b = Math.min(x.length, b + Math.round(sr * 0.01));
  const y = x.slice(a, b), e = Math.min(y.length, Math.round(sr * 0.012)); for (let i = 0; i < e; i++) y[y.length - 1 - i] *= i / e; return y;
}
/** Samakan keras suara: rata-rata −16 dBFS, puncak paling tinggi −0,5 dBFS. */
export function ratakan(x, target = db(-16), atas = db(-0.5)) {
  let s = 0, n = 0; const th = puncak(x) * 0.02; for (const v of x) if (Math.abs(v) > th) { s += v * v; n++; }
  const rms = Math.sqrt(s / Math.max(1, n)), g = Math.min(target / (rms || 1), atas / (puncak(x) || 1)), y = new Float32Array(x.length); for (let i = 0; i < x.length; i++) y[i] = x[i] * g; return y;
}
function sambung(a, b, jeda) { const y = new Float32Array(a.length + jeda + b.length); y.set(a, 0); y.set(b, a.length + jeda); return y; }
/** Ubah kecepatan (nada ikut naik): dipakai untuk membuat ketukan 1 lebih tinggi dari ketukan biasa. */
function naikkan(x, r) { const n = Math.floor(x.length / r), y = new Float32Array(n); for (let i = 0; i < n; i++) { const p = i * r, k = Math.floor(p), f = p - k; y[i] = x[k] * (1 - f) + (x[k + 1] || 0) * f; } return y; }
const skala = (x, p) => { const g = p / (puncak(x) || 1), y = new Float32Array(x.length); for (let i = 0; i < x.length; i++) y[i] = x[i] * g; return y; };
/** Awal tiap ketukan di loop click. */
export function awalKetukan(x, sr) {
  const h = Math.round(sr * 0.002), th = puncak(x) * 0.06, out = []; let diam = 1e9;
  for (let i = 0; i < x.length; i += h) { const p = puncak(x, i, Math.min(x.length, i + h)); if (p > th) { if (diam > sr * 0.04) { let k = i; while (k < i + h && Math.abs(x[k]) < th) k++; out.push(k); } diam = 0; } else diam += h; }
  return out;
}
/** Loop satu bar atau suara satu ketukan → { hi, lo, sub } */
export function setKlik(g, sr) {
  const ambil = (x, a, b) => { const y = x.slice(Math.max(0, a - Math.round(sr * 0.0005)), Math.min(x.length, b, a + Math.round(sr * 0.12))), e = Math.min(y.length, Math.round(sr * 0.02)); for (let i = 0; i < e; i++) y[y.length - 1 - i] *= i / e; return y; };
  let lo = null, sub = null, hi = null;
  if (g.loop) {
    const x = g.loop, on = awalKetukan(x, sr); if (!on.length) return null;
    const P = on.map((a, i) => ({ a, b: on[i + 1] || x.length, p: puncak(x, a, Math.min(x.length, a + Math.round(sr * 0.04))) })), maks = Math.max(...P.map(q => q.p));
    const kuat = P.filter(q => q.p > maks * 0.8), lemah = P.filter(q => q.p < maks * 0.5);
    lo = ambil(x, kuat[0].a, kuat[0].b); if (lemah.length) sub = ambil(x, lemah[0].a, lemah[0].b);
  }
  const satu = x => { const y = potong(x, sr, 0.02); return ambil(y, Math.round(sr * 0.003), y.length); };
  if (g.lo) lo = satu(g.lo); if (g.hi) hi = satu(g.hi); if (g.sub) sub = satu(g.sub);
  if (!lo) lo = hi; if (!lo) return null;
  if (!hi) hi = naikkan(lo, 1.335);                                            // paket tanpa aksen: ketukan 1 dibuat lebih tinggi
  return { hi: skala(hi, 0.95), lo: skala(lo, 0.78), sub: skala(sub || lo, 0.34) };
}
const ke16 = x => { const y = new Int16Array(x.length); for (let i = 0; i < x.length; i++) y[i] = Math.max(-32768, Math.min(32767, Math.round(x[i] * 32767))); return y; };

/** Olah file pilihan pengguna menjadi paket siap simpan. saat(i, n) = kemajuan. */
export async function bacaPaket(files, ctx, saat) {
  const F = [...files]; let daftar = [], nama = '';
  for (const f of F) {
    if (/\.zip$/i.test(f.name) || /zip/.test(f.type)) { daftar = daftar.concat(await isiZip(f)); nama = nama || f.name.replace(/\.zip$/i, ''); }
    else daftar.push({ nama: f.webkitRelativePath || f.name, ukuran: f.size, buka: () => f.arrayBuffer() });
  }
  const P = pilihFile(daftar), kerja = [];
  for (const k in P.aba) kerja.push(['aba', k, P.aba[k]]);
  for (const j in P.klik) { const g = P.klik[j]; for (const r in g) if (r !== 'loop' || !(g.lo || g.hi)) kerja.push(['klik', j + '|' + r, g[r]]); }
  if (!kerja.length) throw new Error('Tidak ada suara yang dikenali. Beri nama file sesuai katanya, mis. Verse.wav, Chorus.wav, 1.wav, atau Click.wav.');
  const sr = ctx.sampleRate, mentah = {}, klikRaw = {}, gagal = [];
  for (let i = 0; i < kerja.length; i++) {
    const [jenis, k, f] = kerja[i]; saat && saat(i, kerja.length);
    let x; try { x = mono(await decode(ctx, await f.buka())); } catch (e) { if (/ZIP/.test(e.message)) throw e; gagal.push(f.nama.replace(/^.*\//, '')); continue; }
    if (jenis === 'aba') { if (x.length < sr * 4) mentah[k] = potong(x, sr); } else { const [j, r] = k.split('|'); (klikRaw[j] = klikRaw[j] || {})[r] = x; }
  }
  const rata = {}; for (const k in mentah) rata[k] = ratakan(mentah[k]);
  // rangkai yang bernomor: "Verse" + "2" → Verse 2 (bila paket tidak punya rekaman utuhnya)
  const jeda = Math.round(sr * 0.015);
  for (const [dasar, nos] of [['verse', [1, 2, 3, 4]], ['chorus', [1, 2, 3, 4]], ['pre', [1, 2, 3]], ['bridge', [2]], ['inst', [2]]]) for (const n of nos) if (!rata[dasar + n] && rata[dasar] && rata['c' + n]) rata[dasar + n] = sambung(rata[dasar], rata['c' + n], jeda);
  const aba = {}, klik = {}; for (const k in rata) aba[k] = ke16(rata[k]);
  for (const j of Object.keys(klikRaw).sort()) { const s = setKlik(klikRaw[j], sr); if (s) klik[j] = { hi: ke16(s.hi), lo: ke16(s.lo), sub: ke16(s.sub) }; }
  if (!Object.keys(aba).length && !Object.keys(klik).length) throw new Error('File audionya tidak bisa dibuka browser ini. Pakai WAV atau MP3.');
  return { v: 1, nama: (nama || 'Paket suara').replace(/^[A-Z]{2}-\d+-/, '').replace(/[-_]+/g, ' ').trim().slice(0, 60), waktu: Date.now(), sr, aba, klik, gagal };
}

/* ============================ Penyimpanan di perangkat (terpisah dari data tim) ============================ */
const buka = () => new Promise((ok, no) => { const r = indexedDB.open('mme-suara', 1); r.onupgradeneeded = () => r.result.createObjectStore('paket'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
async function aksi(mode, fn) { const d = await buka(); try { return await new Promise((ok, no) => { const x = d.transaction('paket', mode), r = fn(x.objectStore('paket')); x.oncomplete = () => ok(r && r.result); x.onerror = x.onabort = () => no(x.error || new Error('Penyimpanan penuh.')); }); } finally { d.close(); } }
let CACHE;                                     // undefined = belum dibaca, null = tidak ada
export async function muatPaket() { if (CACHE !== undefined) return CACHE; try { CACHE = (await aksi('readonly', s => s.get('utama'))) || null; } catch (e) { CACHE = null; } return CACHE; }
export async function simpanPaket(p) { await aksi('readwrite', s => s.put(p, 'utama')); CACHE = p; }
export async function hapusPaket() { await aksi('readwrite', s => s.delete('utama')); CACHE = null; }
export const paketKini = () => CACHE || null;

const keBuffer = (ctx, sr, a) => { const b = ctx.createBuffer(1, Math.max(1, a.length), sr), d = b.getChannelData(0); for (let i = 0; i < a.length; i++) d[i] = a[i] / 32767; return b; };
export const abaPaket = (ctx, p) => Object.fromEntries(Object.entries(p.aba).map(([k, a]) => [k, keBuffer(ctx, p.sr, a)]));
export const klikPaket = (ctx, p, jenis) => { const g = p.klik[jenis] || Object.values(p.klik)[0]; return g ? { hi: keBuffer(ctx, p.sr, g.hi), lo: keBuffer(ctx, p.sr, g.lo), sub: keBuffer(ctx, p.sr, g.sub) } : null; };
