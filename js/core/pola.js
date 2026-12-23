/* Pola click per genre: letak tekanan dan isi di antara ketukan. Dipilih per lagu (beat_map.pola), bisa beda per bagian (sections[k].pola).
   Isi pola = daftar [letak dalam ketukan (0 = ketukan 1, 0.5 = "dan" sesudahnya), suara, keras 0–1].
   Suara: hi = penanda awal bar, lo = ketukan biasa, drop = tekanan (cross-stick), isi = isi pendek di sela ketukan. */

const dan = v => [0.5, 1.5, 2.5, 3.5].map(q => [q, 'isi', v]);
export const POLA = {
  pop: { nama: 'Pop / rock', ket: 'Tekanan di 2 dan 4, isi 1/8.', isi: [[0, 'hi', .8], [1, 'drop', .9], [2, 'lo', .75], [3, 'drop', .9], ...dan(.6)] },
  ballad: { nama: 'Ballad / R&B 1/16', ket: 'Tekanan di 1, isi rapat 1/16 untuk lagu pelan.', isi: [[0, 'hi', 1], [1, 'lo', .9], [2, 'lo', .9], [3, 'lo', .9], ...dan(.75), ...[.25, .75, 1.25, 1.75, 2.25, 2.75, 3.25, 3.75].map(q => [q, 'isi', .4])] },
  onedrop: { nama: 'Reggae one drop (2 & 4)', ket: 'Ketukan 1 ringan, drop di 2 dan 4, skank di tiap "dan". Untuk reggae yang dihitung santai (±60–110 BPM).', isi: [[0, 'hi', .45], [1, 'drop', 1], [2, 'lo', .4], [3, 'drop', 1], ...dan(.85)] },
  onedrop3: { nama: 'Reggae one drop (3)', ket: 'Drop di 3, skank di 2 dan 4. Untuk reggae yang dihitung cepat (±120–180 BPM).', isi: [[0, 'hi', .45], [1, 'isi', .9], [2, 'drop', 1], [3, 'isi', .9]] },
  rockers: { nama: 'Reggae rockers', ket: 'Seperti one drop, tetapi 1 dan 3 ikut ditekan (kick di 1 dan 3).', isi: [[0, 'hi', .85], [1, 'drop', .9], [2, 'lo', .95], [3, 'drop', .9], ...dan(.75)] },
  steppers: { nama: 'Reggae steppers', ket: 'Keempat ketukan sama kuat, skank di tiap "dan".', isi: [[0, 'hi', 1], [1, 'drop', 1], [2, 'lo', 1], [3, 'drop', 1], ...dan(.75)] },
  swing: { nama: 'Jazz swing', ket: 'Tekanan di 2 dan 4, isi berayun (triol) sebelum 1 dan 3.', isi: [[0, 'hi', .4], [1, 'drop', .85], [1 + 2 / 3, 'isi', .7], [2, 'lo', .3], [3, 'drop', .85], [3 + 2 / 3, 'isi', .7]] }
};
export const rapikanPola = k => (Object.prototype.hasOwnProperty.call(POLA, k) ? k : '');
/** Pola dibuat untuk 4 ketukan per bar; birama lain memakai click biasa. */
export const polaCocok = beats => +beats === 4;
/** Pola yang berlaku di satu bagian: pilihan bagian itu, kalau tidak ada ikut lagu. 'biasa' = click polos. '' = polos. */
export function polaBagian(song, sec) {
  if (!song || !polaCocok(song.beats)) return '';
  if (sec && sec.pola === 'biasa') return '';
  return rapikanPola(sec && sec.pola) || rapikanPola(song.pola);
}
/** Bunyi satu bar → [[letak ketukan, suara, keras]]. nk = jumlah ketukan bar itu (bar pendek 2/4 = 2), hitungan = bar count-in (1-2-3-4 dibuat jelas). */
export function isiBar(pola, { nk = 4, sub = 1, denganIsi = true, hitungan = false } = {}) {
  const P = POLA[rapikanPola(pola)];
  if (!P) { const o = []; for (let i = 0; i < nk; i++) { o.push([i, i ? 'lo' : 'hi', 1]); for (let j = 1; j < (denganIsi ? sub : 1); j++) o.push([i + j / sub, 'sub', 1]); } return o; }
  const o = P.isi.filter(([q, s]) => q < nk && (denganIsi || s !== 'isi' || q % 1 === 0)).map(x => x.slice());
  if (hitungan) { for (const x of o) if (x[0] % 1 === 0) { if (x[1] === 'isi') x[1] = 'lo'; x[2] = Math.max(x[2], .8); } }
  return o.sort((a, b) => a[0] - b[0]);
}
/** Suara khusus pola, dibuat di perangkat: drop = cross-stick kayu, isi = "cik" pendek seperti skank/hi-hat. */
export function suaraPola(ctx) {
  const sr = ctx.sampleRate; let r = 7; const acak = () => { r = (r * 16807) % 2147483647; return r / 1073741823.5 - 1; };
  const buat = (dur, puncak, f) => { const n = Math.floor(sr * dur), b = ctx.createBuffer(1, n, sr), d = b.getChannelData(0); f(d, n); let m = 1e-6; for (let i = 0; i < n; i++) m = Math.max(m, Math.abs(d[i])); const akhir = Math.floor(sr * .003); for (let i = 0; i < n; i++) d[i] *= puncak / m * Math.min(1, (n - 1 - i) / akhir); return b; };
  return {
    drop: buat(.09, .95, (d, n) => { for (let i = 0; i < n; i++) { const t = i / sr; d[i] = (Math.sin(2 * Math.PI * 430 * t) * Math.exp(-t * 55) + .8 * Math.sin(2 * Math.PI * 1130 * t + .4) * Math.exp(-t * 80) + .45 * Math.sin(2 * Math.PI * 2650 * t) * Math.exp(-t * 130) + .5 * acak() * Math.exp(-t * 700)) * (1 - Math.exp(-t * 9000)); } }),
    isi: buat(.035, .5, (d, n) => { let a = 0, b = 0; for (let i = 0; i < n; i++) { const t = i / sr, x = acak(), y = x - 1.6 * a + .7 * b; b = a; a = x; d[i] = y * Math.exp(-t * 130) * (1 - Math.exp(-t * 4000)); } })
  };
}
