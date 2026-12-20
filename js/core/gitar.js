/* Gitar garis + gelombang audio untuk layar masuk dan layar pembuka.
   Arah desain: panggung gelap, garis tipis presisi seperti DAW, aksen hijau "play" dari aplikasi.
   Motif: enam senar yang dipetik lalu berubah jadi gelombang audio (musik yang diolah).
   Gerak: satu momen saja (gitar tergambar → senar dipetik → gelombang muncul), sekali per buka.
   Garis memakai stroke-dashoffset, bukan transform, karena efek "garis membentuk gitar" memang
   yang diminta; jumlahnya ±50 elemen dan hanya berjalan sekali. Gelombang memakai transform. */

const NUT = 110, SADDLE = 753, UJUNG = 505;                // posisi nut, saddle, dan ujung papan fret (sumbu y)
const kiri = y => 186 - 3 * (y - NUT) / (UJUNG - NUT);
const kanan = y => 214 + 3 * (y - NUT) / (UJUNG - NUT);
const fretY = n => NUT + (SADDLE - NUT) * (1 - Math.pow(2, -n / 12));   // jarak fret mengikuti rumus 12-TET
const b = n => Math.round(n * 10) / 10;
const BADAN = 'M200 430 C260 430 300 450 298 505 C296 560 262 575 268 610 C276 650 350 680 346 760 C342 840 272 862 200 862 C128 862 58 840 54 760 C50 680 124 650 132 610 C138 575 104 560 102 505 C100 450 140 430 200 430 Z';

/** SVG gitar akustik (gambar sendiri, bukan merek mana pun). mendatar: kepala gitar di kanan. */
export function svgGitar({ mendatar = false, mulai = 0, kelas = '' } = {}) {
  const t = ms => `style="--d:${mulai + ms}ms"`, g = [];
  const garis = (ms, d, k = '') => g.push(`<path class="gl${k ? ' ' + k : ''}" pathLength="1" ${t(ms)} d="${d}"/>`);
  const bulat = (ms, cx, cy, r, k = '') => g.push(`<circle class="gl${k ? ' ' + k : ''}" pathLength="1" ${t(ms)} cx="${cx}" cy="${cy}" r="${r}"/>`);
  garis(0, BADAN, 'tepi');
  garis(160, `M186 ${NUT} L183 ${UJUNG} H217 L214 ${NUT}`);                                   // papan fret
  garis(220, `M186 ${NUT} C177 86 172 48 183 26 Q200 12 217 26 C228 48 223 86 214 ${NUT}`);    // kepala
  [44, 66, 88].forEach((y, i) => { bulat(420 + i * 40, 166, y, 6); bulat(440 + i * 40, 234, y, 6); garis(470 + i * 40, `M172 ${y} H181 M228 ${y} H219`, 'tipis'); });
  bulat(360, 200, 572, 38); bulat(440, 200, 572, 47, 'tipis');                               // lubang suara + rosette
  g.push(`<rect class="gl" pathLength="1" ${t(520)} x="162" y="741" width="76" height="20" rx="6"/>`);
  garis(600, `M176 ${SADDLE} H224`, 'tipis');                                                // saddle
  garis(560, `M183 ${NUT} H217`);                                                            // nut
  for (let n = 1; n <= 16; n++) { const y = b(fretY(n)); garis(600 + n * 24, `M${b(kiri(y))} ${y} H${b(kanan(y))}`, 'fret'); }
  [3, 5, 7, 9, 15].forEach(n => g.push(`<circle class="inlay" ${t(980 + n * 16)} cx="200" cy="${b((fretY(n - 1) + fretY(n)) / 2)}" r="2.6"/>`));
  [195, 205].forEach(x => g.push(`<circle class="inlay" ${t(1170)} cx="${x}" cy="${b((fretY(11) + fretY(12)) / 2)}" r="2.6"/>`));
  for (let i = 0; i < 6; i++) garis(1000 + i * 55, `M${b(188.5 + i * 4.6)} ${NUT} L${b(185 + i * 6)} ${SADDLE}`, 'senar');
  const vb = mendatar ? '0 0 900 400' : '0 0 400 900', putar = mendatar ? ' transform="translate(900 0) rotate(90)"' : '';
  return `<svg class="gitar ${kelas}" viewBox="${vb}" aria-hidden="true" focusable="false"><g${putar}>${g.join('')}</g></svg>`;
}

/** Gelombang audio (batang) yang naik setelah senar dipetik. */
export function svgGelombang({ mulai = 0, n = 48 } = {}) {
  let s = 11; const acak = () => (s = (s * 9301 + 49297) % 233280) / 233280;
  const bar = [];
  for (let i = 0; i < n; i++) {
    const p = i / (n - 1), selubung = p < .08 ? .35 + p / .08 * .65 : Math.exp(-(p - .08) * 2.6);
    const h = Math.max(1.5, Math.round((.4 + .6 * acak()) * selubung * 30 * 10) / 10);
    bar.push(`<rect x="${i * 6}" y="${b(32 - h)}" width="3" height="${b(h * 2)}" rx="1.5" style="--d:${mulai + i * 12}ms"/>`);
  }
  return `<svg class="gel" viewBox="0 0 ${n * 6 - 3} 64" preserveAspectRatio="none" aria-hidden="true" focusable="false">${bar.join('')}</svg>`;
}

/** Layar pembuka singkat saat aplikasi dibuka (sekali per sesi). Ketuk atau tekan tombol apa pun untuk melewati. */
export function tampilPembuka() {
  if (document.getElementById('pembuka')) return;
  const d = document.createElement('div');
  d.id = 'pembuka'; d.className = 'pembuka';
  d.innerHTML = `<div class="pembuka-isi">${svgGitar({ mendatar: true })}
    <div class="pembuka-merek"><b>Moelyana</b><small>Music Editing</small>${svgGelombang({ mulai: 1250, n: 36 })}</div>
    <p>Live band · tim worship · latihan</p></div>
    <button class="pembuka-lewati" type="button">Lewati</button>`;
  document.body.appendChild(d);
  const kurang = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let selesai = false;
  const tutup = () => {
    if (selesai) return; selesai = true;
    removeEventListener('keydown', tutup);
    d.classList.add('keluar'); setTimeout(() => d.remove(), 300);
  };
  d.addEventListener('pointerdown', tutup); addEventListener('keydown', tutup);
  setTimeout(tutup, kurang ? 450 : 2000);
}
