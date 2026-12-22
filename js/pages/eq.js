/* Jendela EQ satu track: kurva, preset, potong bas, bass / tengah / treble. Perubahan langsung terdengar. */
import { buatEq, aturEq, rapikanEq, EQ_MID, EQ_MAKS, PRESET_EQ } from '../core/mix.js';
import { esc, $, $$ } from '../core/util.js';
import { ic } from '../core/ikon.js';
import { dialog } from '../core/ui.js';
import { Pemain } from '../core/pemain.js';

export const teksDb = v => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(v % 1 ? 1 : 0) + ' dB';

/** o = { E, k, ket, kaki, saatUbah(eq), saatKaki(el, eq, tutup) } */
export function bukaEq(o) {
  const { E, k } = o, t = E.tracks[k]; if (!t) return;
  let eq = Object.assign({ lc: 0, b: 0, m: 0, t: 0, mf: 900 }, t.eq || {}), lewati = false;
  const pita = (kunci, nama, ket) => `<div class="eq-pita"><span><b>${nama}</b><small class="mut">${ket}</small></span><input type="range" min="${-EQ_MAKS}" max="${EQ_MAKS}" step="0.5" data-p="${kunci}" aria-label="${nama}"><output class="num" data-o="${kunci}"></output></div>`;
  const d = dialog({ judul: 'EQ · ' + t.name, lebar: 620, isi: `<div class="eq-isi">
      <canvas class="eq-cv" data-cv role="img" aria-label="Kurva EQ"></canvas>
      <div class="eq-preset" role="group" aria-label="Preset EQ">${PRESET_EQ.map(([n], i) => `<button class="btn kecil" type="button" data-pre="${i}">${esc(n)}</button>`).join('')}</div>
      <label class="tg-baris"><input type="checkbox" data-lc> <span><b>Potong bas</b> di bawah 100 Hz <small class="mut">· buang gemuruh mic, cocok untuk vokal dan gitar</small></span></label>
      ${pita('b', 'Bass', 'di bawah 110 Hz')}
      ${pita('m', 'Tengah', 'pilih daerahnya:').replace('</span><input', `<select class="in" data-mf aria-label="Daerah pita tengah">${EQ_MID.map(([f, n]) => `<option value="${f}">${n}</option>`).join('')}</select></span><input`)}
      ${pita('t', 'Treble', 'di atas 7 kHz')}
      <p class="mut kecil" style="margin:0">${o.ket || 'Berlaku untuk lagu ini, tersimpan otomatis. Tekan dua kali slider untuk kembali ke 0.'}</p></div>`,
    kaki: `<button class="btn kotak" type="button" data-main aria-label="Main / berhenti"></button><button class="btn" type="button" data-ab aria-pressed="false" title="Bandingkan dengan suara tanpa EQ">Dengar tanpa EQ</button><span class="spasi"></span>${o.kaki || ''}<button class="btn" type="button" data-tutup>Selesai</button>`,
    saatTutup: () => { if (lewati) E.setEq(k, eq); } });
  const el = d.el, cv = $('[data-cv]', el), uji = buatEq(E.ctx);
  const N = 240, F = new Float32Array(N).map((_, i) => 20 * Math.pow(1000, i / (N - 1)));
  function kurva() {
    const w = cv.clientWidth || 560, h = cv.clientHeight || 150, dpr = Math.min(2, devicePixelRatio || 1); cv.width = w * dpr; cv.height = h * dpr;
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
    aturEq(uji, rapikanEq(eq), E.ctx, true);
    const jum = new Float32Array(N), mg = new Float32Array(N), ph = new Float32Array(N);
    for (const n of uji.semua) { n.getFrequencyResponse(F, mg, ph); for (let i = 0; i < N; i++) jum[i] += 20 * Math.log10(Math.max(1e-4, mg[i])); }
    const x = f => Math.log10(f / 20) / 3 * w, y = v => h / 2 - Math.max(-40, Math.min(40, v)) / 18 * (h / 2 - 8);
    g.font = '600 11px "Barlow Condensed", sans-serif'; g.textBaseline = 'alphabetic';
    for (const [f, n] of [[50, '50'], [100, '100'], [300, '300'], [1000, '1k'], [3000, '3k'], [10000, '10k']]) { g.fillStyle = 'rgba(168,176,188,.14)'; g.fillRect(Math.round(x(f)), 0, 1, h); g.fillStyle = '#A8B0BC'; g.fillText(n, x(f) + 4, h - 6); }
    for (const v of [-12, 0, 12]) { g.fillStyle = v ? 'rgba(168,176,188,.14)' : 'rgba(168,176,188,.4)'; g.fillRect(0, Math.round(y(v)), w, 1); if (v) { g.fillStyle = '#A8B0BC'; g.fillText((v > 0 ? '+' : '−') + Math.abs(v), 6, y(v) - 4); } }
    const c = lewati ? '#7D8693' : (t.color || '#3DDC84'); g.beginPath(); for (let i = 0; i < N; i++) { const px = i / (N - 1) * w, py = y(jum[i]); i ? g.lineTo(px, py) : g.moveTo(px, py); }
    g.strokeStyle = c; g.lineWidth = 2.5; g.stroke(); g.lineTo(w, y(0)); g.lineTo(0, y(0)); g.closePath(); g.globalAlpha = 0.16; g.fillStyle = c; g.fill(); g.globalAlpha = 1;
  }
  function tampil() {
    $$('[data-p]', el).forEach(r => { r.value = eq[r.dataset.p]; $(`[data-o="${r.dataset.p}"]`, el).textContent = teksDb(+eq[r.dataset.p]); });
    $('[data-lc]', el).checked = !!eq.lc; $('[data-mf]', el).value = String(eq.mf);
    const kini = JSON.stringify(rapikanEq(eq)); $$('[data-pre]', el).forEach(b => b.setAttribute('aria-pressed', JSON.stringify(rapikanEq(PRESET_EQ[+b.dataset.pre][1])) === kini));
    kurva();
  }
  function terapkan() { if (lewati) banding(false); E.setEq(k, eq); tampil(); o.saatUbah && o.saatUbah(rapikanEq(eq)); }
  function banding(on) { lewati = on; const b = $('[data-ab]', el); b.setAttribute('aria-pressed', on); E.setEq(k, on ? null : eq); kurva(); }
  el.addEventListener('input', e => { const r = e.target; if (r.dataset.p) { eq[r.dataset.p] = +r.value; terapkan(); } });
  el.addEventListener('change', e => { if (e.target.matches('[data-lc]')) { eq.lc = e.target.checked ? 1 : 0; terapkan(); } if (e.target.matches('[data-mf]')) { eq.mf = +e.target.value; terapkan(); } });
  el.addEventListener('dblclick', e => { const r = e.target.closest('[data-p]'); if (r) { eq[r.dataset.p] = 0; terapkan(); } });
  el.addEventListener('click', e => {
    const p = e.target.closest('[data-pre]'); if (p) { eq = Object.assign({ lc: 0, b: 0, m: 0, t: 0, mf: 900 }, PRESET_EQ[+p.dataset.pre][1]); return terapkan(); }
    if (e.target.closest('[data-ab]')) return banding(!lewati);
    if (e.target.closest('[data-main]')) { Pemain.main().then(tombolMain); return; }
    o.saatKaki && o.saatKaki(e, rapikanEq(eq), d.tutup);
  });
  const tombolMain = () => { const b = $('[data-main]', el); b.innerHTML = ic(E.playing ? 'square' : 'play'); b.classList.toggle('utama', !E.playing); };
  tombolMain(); tampil(); requestAnimationFrame(kurva);
  return d;
}
