import { rapikanOto } from './mix.js';
import { rapikanPola } from './pola.js';
/* Peta lagu: jenis & warna bagian, grid tempo tetap, ketukan sebelum 1, pemindahan peta saat tempo berubah. */

/** Jenis bagian dari namanya (dipakai untuk warna dan aba-aba otomatis). */
export function jenisBagian(nama) {
  const n = String(nama || '').toLowerCase().trim();
  if (/^(intro|pembuka)/.test(n)) return 'intro';
  if (/^pre[- ]?(chorus|reff?)|^pre\b/.test(n)) return 'pre';
  if (/^(verse|ayat|bait)/.test(n)) return 'verse';
  if (/^(chorus|reff?|refrain)/.test(n)) return 'chorus';
  if (/^bridge/.test(n)) return 'bridge';
  if (/^(solo|melodi)/.test(n)) return 'solo';
  if (/^(inst|interlude|musik|break)/.test(n)) return 'inst';
  if (/^tag/.test(n)) return 'tag';
  if (/^(outro|ending|coda|akhir|penutup)/.test(n)) return 'outro';
  if (/^vamp/.test(n)) return 'vamp';
  return 'lain';
}
const WARNA = { intro: '#39C5BB', verse: '#2FB394', pre: '#B083F0', chorus: '#F0883E', bridge: '#E26BC6', solo: '#B9B540', inst: '#B9B540', tag: '#E3B341', outro: '#539BF5', vamp: '#FF6B45', lain: '#7D8693' };
export const warnaBagian = nama => WARNA[jenisBagian(nama)];

/** Pilihan aba-aba suara per bagian (kunci = nama sampel di audio/cues-*.json). */
export const PILIHAN_ABA = [
  ['auto', 'Otomatis dari nama'], ['intro', 'Intro'], ['verse', 'Verse'], ['verse1', 'Verse 1'], ['verse2', 'Verse 2'], ['verse3', 'Verse 3'], ['verse4', 'Verse 4'],
  ['pre', 'Pre-Chorus'], ['pre1', 'Pre-Chorus 1'], ['pre2', 'Pre-Chorus 2'], ['pre3', 'Pre-Chorus 3'],
  ['chorus', 'Chorus'], ['chorus1', 'Chorus 1'], ['chorus2', 'Chorus 2'], ['chorus3', 'Chorus 3'], ['chorus4', 'Chorus 4'],
  ['bridge', 'Bridge'], ['bridge2', 'Bridge 2'], ['inst', 'Instrumental'], ['inst2', 'Instrumental 2'], ['tag', 'Tag'], ['vamp', 'Vamp'], ['outro', 'Outro'], ['ending', 'Ending'], ['go', 'Go'], ['solo', 'Solo'], ['break', 'Break'],
  ['hitung', 'Hitungan 1-2-3-4'], ['none', 'Tanpa aba-aba']
];

/** Salin bagian dengan semua atribut yang disimpan (nama, bar, catatan, aba-aba, click, pola click, otomasi track). */
export function bersihBagian(x) {
  const o = { name: String(x.name || 'Bagian').slice(0, 40), bars: Math.max(1, Math.round(+x.bars || 1)), note: String(x.note || '').slice(0, 120) };
  if (x.cue && x.cue !== 'auto') o.cue = x.cue;
  if (x.klik === false) o.klik = false;
  if (x.pola === 'biasa' || rapikanPola(x.pola)) o.pola = x.pola;
  const oto = rapikanOto(x.oto); if (oto) o.oto = oto;
  return o;
}

/** Grid tempo tetap: barT dari BPM, ketukan per bar, waktu ketukan 1, jumlah bar sebelum 1 (pre), durasi audio. */
export function gridTetap({ bpm, beats, beat1, pre, dur, ketuk }) {
  const q = 60 / Math.max(20, Math.min(320, +bpm || 90)), bd = q * (beats || 4), b1 = Math.max(0, +beat1 || 0), k = Math.max(0, pre | 0), K = rapikanKetuk(ketuk, beats || 4);
  if (K) {                                                     // ada bar pendek: susun bar demi bar
    const T = Array.from({ length: k + 1 }, (_, i) => +(b1 + (i - k) * bd).toFixed(4)); let t = b1;
    for (let i = 0; i < 2000 && (i === 0 || t < (dur || 0) - 0.02 * bd); i++) { t += q * (K[i] || beats || 4); T.push(+t.toFixed(4)); }
    return T;
  }
  const n = Math.max(1, Math.ceil(Math.max(0, (dur || 0) - b1) / bd - 0.02));
  return Array.from({ length: k + n + 1 }, (_, i) => +(b1 + (i - k) * bd).toFixed(4));
}
/** Bar dengan jumlah ketukan berbeda (mis. bar 2/4 di lagu 4/4): { indeks bar dari ketukan 1 (mulai 0): jumlah ketukan } atau null. */
export function rapikanKetuk(k, beats) {
  if (!k || typeof k !== 'object') return null; const o = {};
  for (const i of Object.keys(k)) { const b = Math.round(+i), n = Math.round(+k[i]); if (b >= 0 && b < 2000 && n >= 1 && n <= 12 && n !== beats) o[b] = n; }
  return Object.keys(o).length ? o : null;
}
/** Sisa 1–2 bar di ujung lagu (gema/hening) masuk ke bagian terakhir, bukan jadi bagian "Sisa". */
export function isiUjung(secs, total) {
  const n = secs.reduce((a, x) => a + (+x.bars || 0), 0), d = total - n; if (secs.length > 1 && d > 0 && d <= 2) secs[secs.length - 1].bars += d; return secs;
}
/** Bangun ulang grid hasil rekaman bila satu bar dipendekkan/dipanjangkan: ketukan tetap, garis bar sesudahnya bergeser. */
export function gridUlang(barT, beats, pre, lama, baru, dur) {
  const T = [], n = barT.length - 1, K = rapikanKetuk(lama, beats) || {}, B = rapikanKetuk(baru, beats) || {}; pre = pre || 0;
  for (let i = pre; i < n; i++) { const m = K[i - pre] || beats, L = (barT[i + 1] - barT[i]) / m; for (let j = 0; j < m; j++) T.push(barT[i] + j * L); } T.push(barT[n]);
  const q = T.length > 1 ? (T[T.length - 1] - T[0]) / (T.length - 1) : 0.6, out = barT.slice(0, pre); let a = 0, i = 0;
  while (a < T.length) { out.push(T[a]); a += B[i++] || beats; }
  const akhir = Math.max(+dur || 0, barT[n]) - 0.02 * q * beats; if (out.length < pre + 2) out.push(out[out.length - 1] + q * beats);
  while (out[out.length - 1] < akhir) out.push(out[out.length - 1] + q * (B[out.length - 1 - pre] || beats));
  return out.map(x => +x.toFixed(4));
}
/** Berapa bar dibutuhkan agar audio sebelum ketukan 1 ikut terdengar dengan click. */
export const barSebelum = (beat1, barDur) => (beat1 > 0.05 && barDur > 0 ? Math.ceil(beat1 / barDur - 0.001) : 0);
/** Tambah/kurangi bar sebelum ketukan 1 pada grid hasil rekaman. */
export function aturPre(barT, lama, baru) {
  let T = barT.slice(lama);                                 // buang pre lama
  if (baru > 0) { const len = T[1] - T[0]; T = Array.from({ length: baru }, (_, i) => +(T[0] - (baru - i) * len).toFixed(4)).concat(T); }
  return T;
}
/** Nomor bar untuk tampilan: bar sebelum ketukan 1 bernomor negatif (−2, −1), ketukan 1 = bar 1. */
export const nomorBar = (i, pre) => (i < (pre || 0) ? i - pre : i - (pre || 0) + 1);

/** Pindahkan peta lagu ke grid baru dengan menjaga WAKTU mulai tiap bagian (bukan jumlah bar). */
export function petaDariWaktu(secs, barLama, barBaru) {
  if (!secs || !secs.length) return [];
  const total = barBaru.length - 1, cari = t => { let b = 0, d = 1e9; for (let i = 0; i < total; i++) { const x = Math.abs(barBaru[i] - t); if (x < d) { d = x; b = i; } } return b; };
  let acc = 0; const starts = [];
  for (const s of secs) { const t = acc < barLama.length ? barLama[Math.min(acc, barLama.length - 1)] : barLama[barLama.length - 1]; starts.push(t); acc += +s.bars || 1; }
  const idx = starts.map((t, i) => (i === 0 ? 0 : cari(t)));
  for (let i = 1; i < idx.length; i++) if (idx[i] <= idx[i - 1]) idx[i] = idx[i - 1] + 1;
  const out = [];
  secs.forEach((s, i) => { const a = idx[i], b = i + 1 < idx.length ? idx[i + 1] : total; if (a >= total) return; out.push(Object.assign(bersihBagian(s), { bars: Math.max(1, b - a) })); });
  return out;
}

/** Nama bagian berikutnya untuk tombol M: diambil dari urutan bagian di chart, lalu "Bagian baru N". */
export function namaBerikut(namaChart, dipakai) {
  if (namaChart && namaChart.length > dipakai) return namaChart[dipakai];
  return 'Bagian ' + (dipakai + 1);
}

/** Waktu presisi m:ss.mmm untuk input ketukan 1. */
export const fmtPresisi = t => { t = Math.max(0, +t || 0); const m = Math.floor(t / 60), s = t - m * 60; return m + ':' + (s < 10 ? '0' : '') + s.toFixed(3); };
export function bacaPresisi(v) {
  const s = String(v || '').trim().replace(',', '.'); let m;
  if ((m = s.match(/^(\d+):(\d+(?:\.\d+)?)$/))) return +m[1] * 60 + +m[2];
  return isFinite(+s) ? +s : NaN;
}
