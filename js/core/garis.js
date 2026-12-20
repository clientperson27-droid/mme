/* Garis waktu penanda bagian: blok bagian berwarna + segitiga penanda yang bisa digeser (menempel ke bar),
   penggaris waktu, gelombang audio, garis bar, dan playhead. Zoom dengan tombol atau Ctrl+gulir. */
import { warnaBagian } from './peta.js';

export function garisWaktu(wadah, o = {}) {
  wadah.classList.add('gw');
  wadah.innerHTML = '<canvas tabindex="0" aria-label="Garis waktu penanda bagian. Seret segitiga untuk memindah awal bagian."></canvas><input type="range" class="gw-gulir" min="0" max="1000" value="0" aria-label="Geser tampilan garis waktu">';
  const cv = wadah.querySelector('canvas'), gulir = wadah.querySelector('.gw-gulir');
  let S = null, peaks = null, peaksDur = 0, t0 = 0, span = 1, pilih = -1, ph = 0, seret = null, hover = -1, raf = 0;
  const H_SEG = 26, H_SEC = 34, H_RUL = 18, dur = () => (S ? Math.max(1, S.barT[S.total]) : 1);
  const lebar = () => cv.clientWidth || 600, tinggi = () => cv.clientHeight || 200;
  const xT = t => (t - t0) / span * lebar(), tX = x => t0 + x / lebar() * span;
  const barDekat = t => { let b = 0, d = 1e9; for (let i = 0; i <= S.total; i++) { const x = Math.abs(S.barT[i] - t); if (x < d) { d = x; b = i; } } return b; };
  const barDi = t => { let b = 0; while (b < S.total - 1 && S.barT[b + 1] <= t) b++; return b; };
  function batasi() { span = Math.max(2, Math.min(dur(), span)); t0 = Math.max(0, Math.min(dur() - span, t0)); gulir.hidden = span >= dur() - 0.01; gulir.value = dur() > span ? Math.round(t0 / (dur() - span) * 1000) : 0; }
  function gambar() {
    raf = 0; if (!S) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1), w = lebar(), h = tinggi();
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
    const yRul = H_SEG + H_SEC, yGel = yRul + H_RUL, hGel = h - yGel;
    g.fillStyle = '#16191E'; g.fillRect(0, 0, w, h);
    // garis bar
    const pxBar = S.total ? (S.barT[S.total] - S.barT[0]) / S.total / span * w : 99, langkah = pxBar < 5 ? Math.ceil(5 / Math.max(0.1, pxBar)) : 1;
    for (let i = 0; i <= S.total; i += langkah) { const x = xT(S.barT[i]); if (x < -1 || x > w + 1) continue; g.fillStyle = (i - (S.pre || 0)) % 4 === 0 ? 'rgba(168,176,188,.22)' : 'rgba(168,176,188,.09)'; g.fillRect(Math.round(x), yGel, 1, hGel); }
    // gelombang
    if (peaks && peaksDur) {
      g.fillStyle = 'rgba(168,176,188,.55)'; const mid = yGel + hGel / 2;
      for (let x = 0; x < w; x++) { const a = tX(x), b = tX(x + 1); let i0 = Math.floor(a / peaksDur * peaks.length), i1 = Math.max(i0 + 1, Math.floor(b / peaksDur * peaks.length)), m = 0; if (i1 <= 0 || i0 >= peaks.length) continue; for (let i = Math.max(0, i0); i < Math.min(peaks.length, i1); i++) if (peaks[i] > m) m = peaks[i]; const v = Math.min(1, m * 1.1) * (hGel / 2 - 3); g.fillRect(x, mid - v, 1, Math.max(1, v * 2)); }
    }
    // penggaris
    g.fillStyle = '#1C2026'; g.fillRect(0, yRul, w, H_RUL);
    const per = span > 240 ? 30 : span > 90 ? 15 : span > 40 ? 5 : span > 12 ? 2 : 1;
    g.font = '600 11px "Barlow Condensed", sans-serif'; g.textBaseline = 'middle';
    for (let t = Math.ceil(t0 / per) * per; t <= t0 + span; t += per) { const x = xT(t); g.fillStyle = 'rgba(168,176,188,.6)'; g.fillRect(Math.round(x), yRul + 12, 1, 6); g.fillStyle = '#A8B0BC'; g.fillText(Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0'), x + 3, yRul + 7); }
    // blok bagian + segitiga
    S.sections.forEach((s, k) => {
      const x0 = xT(Math.max(0, S.barT[s.start])), x1 = xT(S.barT[s.end]); if (x1 < 0 || x0 > w) return;
      const c = warnaBagian(s.name);
      g.globalAlpha = k === pilih ? 1 : 0.82; g.fillStyle = c; rr(g, x0 + 1, H_SEG, Math.max(2, x1 - x0 - 2), H_SEC - 4, 5); g.fill(); g.globalAlpha = 1;
      if (k === pilih) { g.strokeStyle = '#E6E9EE'; g.lineWidth = 2; rr(g, x0 + 1, H_SEG, Math.max(2, x1 - x0 - 2), H_SEC - 4, 5); g.stroke(); }
      g.save(); g.beginPath(); g.rect(x0 + 2, H_SEG, Math.max(0, x1 - x0 - 6), H_SEC); g.clip();
      g.fillStyle = '#10141A'; g.font = '700 13px "Barlow Condensed", sans-serif'; g.fillText(s.name, x0 + 8, H_SEG + (H_SEC - 4) / 2);
      g.font = '600 11px "Barlow Condensed", sans-serif'; const no = String(k + 1), tw = g.measureText(no).width; if (x1 - x0 > tw + 70) { g.fillStyle = 'rgba(16,20,26,.55)'; g.fillText(no, x1 - tw - 8, H_SEG + (H_SEC - 4) / 2); }
      g.restore();
      if (k > 0 || s.start > 0) { const xs = xT(S.barT[s.start]); g.fillStyle = seret && seret.k === k ? '#E6E9EE' : hover === k ? '#E6E9EE' : c; g.beginPath(); g.moveTo(xs - 7, 4); g.lineTo(xs + 7, 4); g.lineTo(xs, H_SEG - 4); g.closePath(); g.fill(); g.fillStyle = 'rgba(230,233,238,.35)'; g.fillRect(Math.round(xs), H_SEG - 4, 1, h - H_SEG + 4); }
    });
    // playhead
    const xp = xT(ph); if (xp >= 0 && xp <= w) { g.fillStyle = '#3DDC84'; g.fillRect(Math.round(xp) - 1, H_SEG, 2, h - H_SEG); }
  }
  function rr(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
  const minta = () => { if (!raf) raf = requestAnimationFrame(gambar); };
  function segitigaDi(x, y) { if (!S || y > H_SEG + 6) return -1; let best = -1, d = 10; S.sections.forEach((s, k) => { if (k === 0) return; const dx = Math.abs(xT(S.barT[s.start]) - x); if (dx < d) { d = dx; best = k; } }); return best; }
  cv.addEventListener('pointerdown', e => {
    if (!S) return; const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    const k = o.bisa ? segitigaDi(x, y) : -1;
    if (k > 0) { seret = { k, id: e.pointerId }; cv.setPointerCapture(e.pointerId); minta(); return; }
    const t = tX(x);
    if (y < H_SEG + H_SEC) { const b = barDi(t), j = S.sections.findIndex(s => b >= s.start && b < s.end); if (j >= 0) { pilih = j; o.onPilih && o.onPilih(j); minta(); } return; }
    o.onCari && o.onCari(barDi(t), t);
  });
  cv.addEventListener('pointermove', e => {
    if (!S) return; const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    if (seret) { const k = seret.k, b = Math.max(S.sections[k - 1].start + 1, Math.min(S.sections[k].end - 1, barDekat(tX(x)))); if (b !== S.sections[k].start) { const L = S.sections.map(s => ({ ...s })); L[k - 1].bars = b - L[k - 1].start; L[k].bars = L[k].end - b; L[k].start = b; L[k - 1].end = b; S.sections = L; minta(); } return; }
    const hv = o.bisa ? segitigaDi(x, y) : -1; if (hv !== hover) { hover = hv; cv.style.cursor = hv > 0 ? 'ew-resize' : y < H_SEG + H_SEC ? 'pointer' : 'text'; minta(); }
  });
  const lepas = () => { if (!seret) return; seret = null; minta(); o.onUbah && o.onUbah(S.sections.map(s => ({ ...s }))); };
  cv.addEventListener('pointerup', lepas); cv.addEventListener('pointercancel', lepas);
  cv.addEventListener('dblclick', e => { if (!S || !o.onGantiNama) return; const r = cv.getBoundingClientRect(), y = e.clientY - r.top; if (y < H_SEG || y > H_SEG + H_SEC) return; const b = barDi(tX(e.clientX - r.left)), j = S.sections.findIndex(s => b >= s.start && b < s.end); if (j >= 0) o.onGantiNama(j); });
  cv.addEventListener('wheel', e => {
    if (!S) return;
    if (e.ctrlKey || e.metaKey) { e.preventDefault(); const r = cv.getBoundingClientRect(), t = tX(e.clientX - r.left); zoomDi(e.deltaY < 0 ? 0.8 : 1.25, t); return; }
    if (span < dur() && Math.abs(e.deltaX) + Math.abs(e.deltaY) > 0 && (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY))) { e.preventDefault(); t0 += (e.deltaX || e.deltaY) / lebar() * span; batasi(); minta(); }
  }, { passive: false });
  cv.addEventListener('keydown', e => { if (e.key === '+' || e.key === '=') zoomDi(0.8); else if (e.key === '-') zoomDi(1.25); });
  gulir.addEventListener('input', () => { t0 = +gulir.value / 1000 * (dur() - span); minta(); });
  function zoomDi(f, t) { if (!S) return; const tt = t == null ? t0 + span / 2 : t, rel = (tt - t0) / span; span *= f; batasi(); t0 = tt - rel * span; batasi(); minta(); }
  const ro = new ResizeObserver(() => minta()); ro.observe(wadah);
  return {
    set(song, pk, pkDur) { const baru = !S || !song || S.total !== song.total; S = song ? Object.assign({}, song, { sections: song.sections.map(s => ({ ...s })) }) : null; peaks = pk || peaks; peaksDur = pkDur || peaksDur; if (baru && S) { t0 = 0; span = dur(); } batasi(); if (pilih >= (S ? S.sections.length : 0)) pilih = -1; minta(); },
    pilih(k) { pilih = k; minta(); if (S && S.sections[k]) { const a = S.barT[S.sections[k].start]; if (a < t0 || a > t0 + span) { t0 = a - span * 0.1; batasi(); } } },
    playhead(t) { if (Math.abs(t - ph) < 0.01) return; ph = t; if (S && span < dur() && (t > t0 + span * 0.92 || t < t0) && !seret) { t0 = t - span * 0.1; batasi(); } minta(); },
    zoom: f => zoomDi(f),
    get terpilih() { return pilih; },
    lepas() { ro.disconnect(); cancelAnimationFrame(raf); }
  };
}
