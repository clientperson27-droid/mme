/* Tampilan track (seperti jendela utama aplikasi rekaman): semua track berjajar di satu garis waktu dengan gelombangnya,
   dipotong per bagian lagu. Satu kotak = satu track di satu bagian; volumenya bisa diatur sendiri (otomasi).
   Klik kotak = pilih, klik dua kali = diam/nyala, klik penggaris = lompat. Ctrl+gulir = perbesar, seret (HP) = geser. */
import { DB } from '../core/db.js';
import { setSections } from '../core/engine.js';
import { bersihBagian, warnaBagian, jenisBagian, nomorBar } from '../core/peta.js';
import { levelOto, rapikanOto, teksLevel } from '../core/mix.js';
import { Pemain } from '../core/pemain.js';
import { esc, debounce, $, $$ } from '../core/util.js';
import { ic } from '../core/ikon.js';
import { toast, konfirmasi } from '../core/ui.js';

const PUNCAK = new Map();                       // id track → { len, data (100 nilai/detik), dur }
const TAMPIL = new Map();                       // id lagu → { t0, span, k, j } (posisi tampilan diingat selama aplikasi terbuka)
const PER = 100;
function hitungPuncak(t) {
  const b = t.buffer, ada = PUNCAK.get(t.id); if (ada && ada.len === b.length) return ada;
  const ch = b.getChannelData(0), per = b.sampleRate / PER, n = Math.max(1, Math.ceil(b.length / per)), data = new Float32Array(n); let atas = 0;
  for (let i = 0; i < n; i++) { const a = Math.floor(i * per), z = Math.min(ch.length, Math.floor((i + 1) * per)); let m = 0; for (let j = a; j < z; j += 3) { const v = Math.abs(ch[j]); if (v > m) m = v; } data[i] = m; if (m > atas) atas = m; }
  const o = { len: b.length, data, dur: b.duration, atas: Math.max(0.05, atas) }; PUNCAK.set(t.id, o); return o;
}
const rgba = (hex, a) => { const n = parseInt(String(hex || '#7D8693').slice(1), 16); return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`; };
const JENIS = { intro: 'Intro', verse: 'Verse', pre: 'Pre-Chorus', chorus: 'Chorus', bridge: 'Bridge', solo: 'Solo', inst: 'Instrumental', tag: 'Tag', outro: 'Outro', vamp: 'Vamp' };

/** o = { saatMix() dipanggil setelah M/S/volume diubah di sini, bukaEq(k) } */
export function pasangArranger(wadah, S, o) {
  const { E, id } = S, sempit = () => innerWidth <= 820;
  const H_SEC = 26, H_RUL = 18, ATAS = H_SEC + H_RUL;
  const V = TAMPIL.get(id) || { t0: 0, span: 0, k: 0, j: 0 }; TAMPIL.set(id, V);
  let undo = [], raf = 0, hidup = true, W = 0, phLama = -1, sedang = false;
  wadah.innerHTML = `<section class="panel arr" aria-labelledby="h-arr"><div class="panel-kepala"><h3 id="h-arr">Tampilan track</h3>
      <span class="arr-alat"><button class="btn kecil" type="button" data-undo disabled title="Urungkan perubahan otomasi">${ic('undo-2', 'sm')}<span class="sembunyi-hp"> Urungkan</span></button>
      <span class="btn-grup"><button class="btn kecil kotak" type="button" data-z="1.4" aria-label="Perkecil">${ic('zoom-out', 'sm')}</button><button class="btn kecil kotak" type="button" data-z="0.7" aria-label="Perbesar">${ic('zoom-in', 'sm')}</button><button class="btn kecil" type="button" data-pas>Semua</button></span></span></div>
    <div class="arr-kotak"><div class="arr-kiri" data-kiri></div>
      <div class="arr-kanan" data-kanan><canvas data-cv tabindex="0" aria-label="Garis waktu semua track. Panah memilih kotak, Delete mendiamkan track di bagian itu."></canvas><i class="arr-ph" data-ph></i></div></div>
    <input type="range" class="gw-gulir" data-gulir min="0" max="1000" value="0" aria-label="Geser tampilan garis waktu">
    <div class="arr-oto" role="group" aria-label="Otomasi volume per bagian">
      <label class="f"><span>Track</span><select class="in" data-ot></select></label>
      <label class="f"><span>Di bagian</span><select class="in" data-os></select></label>
      <label class="f arr-lvl"><span>Volume di bagian ini <output class="num" data-olo></output></span><input type="range" min="0" max="150" step="5" data-ol></label>
      <button class="btn tg-btn" type="button" data-om aria-pressed="false">${ic('x', 'sm')} Diam</button>
      <label class="f"><span>Perpindahan</span><select class="in" data-of><option value="0">Langsung</option><option value="1">Pelan 1 bar</option><option value="2">Pelan 2 bar</option><option value="4">Pelan 4 bar</option></select></label>
      <span class="arr-massal"><button class="btn kecil" type="button" data-osemua></button><button class="btn kecil hantu" type="button" data-ohapus></button></span></div>
    <p class="mut kecil" style="margin:8px 0 0">Klik kotak untuk memilih, klik dua kali untuk mendiamkan track di bagian itu. 100% = sama dengan volume track.</p></section>`;
  const el = wadah.firstElementChild, cv = $('[data-cv]', el), ph = $('[data-ph]', el), gulir = $('[data-gulir]', el), kiri = $('[data-kiri]', el);
  const song = () => E.song, T = () => E.tracks, dur = () => Math.max(1, song().barT[song().total]);
  const RH = () => (sempit() ? 64 : 58);
  const xT = t => (t - V.t0) / V.span * W, tX = x => V.t0 + x / W * V.span;
  const barDi = t => { const s = song(); let b = 0; while (b < s.total - 1 && s.barT[b + 1] <= t) b++; return b; };
  function batasi() { V.span = Math.max(4, Math.min(dur(), V.span || dur())); V.t0 = Math.max(0, Math.min(dur() - V.span, V.t0)); gulir.hidden = V.span >= dur() - 0.01; gulir.value = dur() > V.span ? Math.round(V.t0 / (dur() - V.span) * 1000) : 0; }
  if (!V.span) V.span = sempit() ? Math.min(dur(), 50) : dur();

  /* ---------- kepala track ---------- */
  function gambarKepala() {
    kiri.innerHTML = `<div class="arr-pojok" style="height:${ATAS}px"><span class="mut">${T().length} track</span></div>` + T().map((t, k) => `<div class="arr-h" data-k="${k}" style="--c:${esc(t.color || '#7D8693')};height:${RH()}px"><b class="nm" title="${esc(t.name)}">${esc(t.name)}</b>
      <span class="tb"><button class="ms ear" type="button" data-ar="${k}" aria-label="Kirim ${esc(t.name)} ke in-ear" title="Kirim ke in-ear">${ic('headphones', 'sm')}<span>In-ear</span></button><button class="ms m" type="button" data-am="${k}" aria-label="Mute ${esc(t.name)}">M</button><button class="ms s" type="button" data-as="${k}" aria-label="Solo ${esc(t.name)}">S</button><button class="ms eq" type="button" data-ae="${k}" aria-label="EQ ${esc(t.name)}">EQ</button></span>
      <input type="range" min="0" max="125" data-av="${k}" aria-label="Volume ${esc(t.name)}"><i class="mt"><i data-amt="${k}"></i></i></div>`).join('');
    segarkanKepala();
  }
  function segarkanKepala() {
    const solo = T().some(t => t.solo);
    T().forEach((t, k) => {
      const h = kiri.querySelector(`[data-k="${k}"]`); if (!h) return;
      $('[data-ar]', h).setAttribute('aria-pressed', t.output === 'In-ear'); $('[data-am]', h).setAttribute('aria-pressed', !!t.mute); $('[data-as]', h).setAttribute('aria-pressed', !!t.solo); $('[data-ae]', h).setAttribute('aria-pressed', !!t.eq);
      const v = $('[data-av]', h); if (document.activeElement !== v) v.value = Math.round(t.vol * 100);
      h.classList.toggle('redup', !!t.mute || (solo && !t.solo)); h.classList.toggle('pilih', k === V.k);
    });
  }
  kiri.addEventListener('click', e => {
    const b = e.target.closest('button'), h = e.target.closest('.arr-h'); if (h && +h.dataset.k !== V.k) { V.k = +h.dataset.k; isiOto(); segarkanKepala(); minta(); }
    if (!b) return;
    if (b.dataset.ae != null) return o.bukaEq(+b.dataset.ae);
    if (b.dataset.ar != null) { const k = +b.dataset.ar; E.setOutput(k, T()[k].output === 'In-ear' ? 'PA' : 'In-ear'); segarkanKepala(); o.saatMix(); return; }
    const m = b.dataset.am != null, t = T()[+(m ? b.dataset.am : b.dataset.as)]; if (m) t.mute = !t.mute; else t.solo = !t.solo;
    E.applyMix(); segarkanKepala(); minta(); o.saatMix();
  });
  kiri.addEventListener('input', e => { const k = e.target.dataset.av; if (k == null) return; T()[+k].vol = e.target.value / 100; E.applyMix(); o.saatMix(); });

  /* ---------- kanvas ---------- */
  function rr(g, x, y, w, h, r) { r = Math.min(r, w / 2, h / 2); g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
  /** Level otomasi track di tiap bagian: [{ dari, v, f }]. */
  const selubung = tid => { let lalu = 0; return song().sections.map(s => { const { v, f } = levelOto(s, tid), x = { dari: f ? lalu : v, v, f }; lalu = v; return x; }); };
  function levelDi(s, x, t) { if (!x.f) return x.v; const bt = song().barT; for (let b = s.start; b < s.start + x.f; b++) if (t < bt[b + 1]) { const q = b - s.start + Math.max(0, (t - bt[b]) / (bt[b + 1] - bt[b])); return x.dari + (x.v - x.dari) * q / x.f; } return x.v; }
  function gambar() {
    raf = 0; if (!hidup || !song()) return;
    const s = song(), rh = RH(), H = ATAS + rh * T().length, dpr = Math.min(2, devicePixelRatio || 1); W = cv.parentElement.clientWidth || 600;
    cv.style.height = H + 'px'; if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    batasi();
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = '#16191E'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#1C2026'; g.fillRect(0, H_SEC, W, H_RUL); g.textBaseline = 'middle';
    // garis bar & nomor bar
    const pxBar = (s.barT[s.total] - s.barT[0]) / s.total / V.span * W, pre = s.pre || 0; let lg = 1; while (pxBar * lg < 9) lg *= 2; let ln = 1; while (pxBar * ln < 40) ln *= 2;
    g.font = '600 11px "Barlow Condensed", sans-serif';
    for (let i = 0; i <= s.total; i++) {
      const q = i - pre; if (((q % lg) + lg) % lg) continue; const x = xT(s.barT[i]); if (x < -1 || x > W + 1) continue; const besar = ((q % ln) + ln) % ln === 0;
      g.fillStyle = besar ? 'rgba(168,176,188,.2)' : 'rgba(168,176,188,.08)'; g.fillRect(Math.round(x), H_SEC + (besar ? 4 : 11), 1, H - H_SEC);
      if (besar && i < s.total) { g.fillStyle = '#A8B0BC'; g.fillText(nomorBar(i, pre), x + 4, H_SEC + H_RUL / 2 + 1); }
    }
    for (let i = pre; i < s.total; i++) { const n = s.ketukBar(i); if (n === s.beats) continue; const x = xT(s.barT[i]), z = xT(s.barT[i + 1]); if (z < 0 || x > W) continue; g.fillStyle = 'rgba(227,179,65,.85)'; g.fillRect(x + 1, H_SEC + H_RUL - 4, Math.max(2, z - x - 1), 4); if (z - x > 22) g.fillText(n + '/4', x + (((i - pre) % ln) ? 4 : 20), H_SEC + H_RUL / 2 - 1); }
    // bagian
    s.sections.forEach((x, j) => {
      const a = xT(Math.max(0, s.barT[x.start])), z = xT(s.barT[x.end]); if (z < 0 || a > W) return;
      g.globalAlpha = j === V.j ? 1 : 0.8; g.fillStyle = warnaBagian(x.name); rr(g, a + 1, 2, Math.max(2, z - a - 2), H_SEC - 5, 4); g.fill(); g.globalAlpha = 1;
      g.save(); g.beginPath(); g.rect(Math.max(0, a + 2), 0, Math.max(0, z - Math.max(0, a) - 5), H_SEC); g.clip(); g.fillStyle = '#10141A'; g.font = '700 13px "Barlow Condensed", sans-serif'; g.fillText(x.name, Math.max(0, a) + 7, H_SEC / 2 - 0.5); g.restore();
    });
    // track
    const solo = T().some(t => t.solo);
    T().forEach((t, k) => {
      const y = ATAS + k * rh, mati = t.mute || (solo && !t.solo), c = t.color || '#7D8693', pk = PUNCAK.get(t.id), sel = selubung(t.id), adaOto = s.sections.some(x => x.oto && x.oto[t.id] != null);
      g.fillStyle = 'rgba(69,76,87,.55)'; g.fillRect(0, y + rh - 1, W, 1);
      s.sections.forEach((x, j) => {
        const a0 = xT(Math.max(0, s.barT[x.start])), z0 = xT(s.barT[x.end]); if (z0 < 0 || a0 > W) return;
        const a = Math.max(-6, a0) + 1, z = Math.min(W + 6, z0) - 1, L = sel[j], diam = L.v <= 0.004 && !L.f, h = rh - 7, mid = y + 3 + h / 2;
        g.fillStyle = rgba(c, mati || diam ? 0.07 : 0.2); rr(g, a, y + 3, Math.max(2, z - a), h, 4); g.fill();
        if (pk && pk.len === t.buffer.length) {
          g.fillStyle = rgba(c, mati ? 0.28 : diam ? 0.22 : 0.95);
          for (let px = Math.max(0, Math.ceil(a)); px < Math.min(W, z); px++) {
            const ta = tX(px), i0 = Math.max(0, Math.floor(ta * PER)), i1 = Math.min(pk.data.length, Math.max(i0 + 1, Math.floor(tX(px + 1) * PER))); if (i0 >= pk.data.length) break;
            let m = 0; for (let i = i0; i < i1; i++) if (pk.data[i] > m) m = pk.data[i];
            const v = Math.min(1, m / pk.atas * (diam ? 1 : Math.min(1.2, levelDi(x, L, ta)))) * (h / 2 - 3); g.fillRect(px, mid - v, 1, Math.max(1, v * 2));
          }
        }
        if (adaOto && !mati) {                                        // garis otomasi
          const yl = v => y + rh - 6 - v / 1.5 * (h - 5), bt = s.barT; g.strokeStyle = 'rgba(230,233,238,.9)'; g.lineWidth = 1.5; g.beginPath();
          if (L.f) { g.moveTo(a, yl(L.dari)); g.lineTo(xT(bt[Math.min(x.end, x.start + L.f)]), yl(L.v)); } else g.moveTo(a, yl(L.v)); g.lineTo(z, yl(L.v)); g.stroke();
        }
        if ((x.oto && x.oto[t.id] != null) && z - a > 26) { const tx = teksLevel(L.v); g.font = '700 11px "Barlow Condensed", sans-serif'; const w = g.measureText(tx).width + 8, xa = Math.max(2, a + 3); if (z - xa > w + 2) { g.fillStyle = 'rgba(16,20,26,.82)'; rr(g, xa, y + 6, w, 15, 3); g.fill(); g.fillStyle = L.v <= 0.004 ? '#FF9B80' : '#E6E9EE'; g.fillText(tx, xa + 4, y + 14); } }
        if (k === V.k && j === V.j) { g.strokeStyle = '#E6E9EE'; g.lineWidth = 2; rr(g, a, y + 3, Math.max(2, z - a), h, 4); g.stroke(); }
      });
    });
    phLama = -1; posisi(tKini);
  }
  const minta = () => { if (!raf) raf = requestAnimationFrame(gambar); };
  let tKini = 0;
  function posisi(t) { if (t === phLama) return; phLama = t; const x = xT(t); ph.style.transform = `translateX(${Math.max(-4, Math.min(W + 4, x)).toFixed(1)}px)`; ph.hidden = x < 0 || x > W; }

  /* ---------- sentuh & klik ---------- */
  let tekan = null, klikLalu = { t: 0, k: -1, j: -1 };
  const kena = e => { const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, b = barDi(tX(x)); return { x, y, b, j: song().sections.findIndex(s => b >= s.start && b < s.end), k: Math.floor((y - ATAS) / RH()) }; };
  cv.addEventListener('pointerdown', e => { if (e.button) return; tekan = Object.assign(kena(e), { id: e.pointerId, t0: V.t0, geser: false, sentuh: e.pointerType !== 'mouse' }); });
  cv.addEventListener('pointermove', e => {
    if (!tekan || e.pointerId !== tekan.id) { cv.style.cursor = 'pointer'; return; }
    const r = cv.getBoundingClientRect(), dx = e.clientX - r.left - tekan.x; if (!tekan.geser && Math.abs(dx) > 8) { tekan.geser = true; try { cv.setPointerCapture(e.pointerId); } catch (er) { } }
    if (tekan.geser) { V.t0 = tekan.t0 - dx / W * V.span; minta(); }
  });
  cv.addEventListener('pointercancel', () => { tekan = null; });
  cv.addEventListener('pointerup', e => {
    const p = tekan; tekan = null; if (!p || p.geser) return;
    if (p.y < H_SEC) { if (p.j >= 0) { V.j = p.j; E.jumpTo(song().sections[p.j].start); isiOto(); minta(); } return; }
    if (p.y < ATAS) { E.jumpTo(p.b); return; }
    if (p.k < 0 || p.k >= T().length || p.j < 0) return;
    const kini = performance.now(), dua = kini - klikLalu.t < 380 && klikLalu.k === p.k && klikLalu.j === p.j; klikLalu = { t: dua ? 0 : kini, k: p.k, j: p.j };
    pilih(p.k, p.j); if (dua) diam();
  });
  cv.addEventListener('wheel', e => {
    if (e.ctrlKey || e.metaKey) { e.preventDefault(); zoom(e.deltaY < 0 ? 0.8 : 1.25, tX(e.clientX - cv.getBoundingClientRect().left)); return; }
    if (V.span < dur() && (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY))) { e.preventDefault(); V.t0 += (e.deltaX || e.deltaY) / W * V.span; batasi(); minta(); }
  }, { passive: false });
  cv.addEventListener('keydown', e => {
    const n = song().sections.length, K = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[e.key];
    if (K) { e.preventDefault(); e.stopPropagation(); pilih(Math.max(0, Math.min(T().length - 1, V.k + K[0])), Math.max(0, Math.min(n - 1, V.j + K[1])), true); }
    else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); diam(); } else if (e.key === '+' || e.key === '=') zoom(0.8); else if (e.key === '-') zoom(1.25);
  });
  function zoom(f, t) { const tt = t == null ? V.t0 + V.span / 2 : t, rel = (tt - V.t0) / V.span; V.span *= f; batasi(); V.t0 = tt - rel * V.span; batasi(); minta(); }
  gulir.addEventListener('input', () => { V.t0 = +gulir.value / 1000 * (dur() - V.span); minta(); });

  /* ---------- otomasi ---------- */
  function pilih(k, j, tampak) {
    V.k = k; V.j = j; isiOto(); segarkanKepala();
    if (tampak) { const s = song(), a = s.barT[s.sections[j].start], z = s.barT[s.sections[j].end]; if (a < V.t0 || z > V.t0 + V.span) V.t0 = a - V.span * 0.1; }
    minta();
  }
  const simpanDB = debounce(async () => { await DB.simpan('songs', { id, sections: E.song.sections.map(bersihBagian) }); S.catatSig(); }, 350);
  /** Ubah otomasi: fn(L) mengubah salinan bagian. catat=false dipakai saat slider masih diseret (satu urungkan untuk satu seretan). */
  function ubah(fn, catat = true) {
    const lama = song().sections.map(bersihBagian), L = song().sections.map(x => { const y = bersihBagian(x); y.oto = Object.assign({}, y.oto || {}); return y; }); fn(L);
    const ids = T().map(t => t.id); for (const x of L) { const r = rapikanOto(x.oto, ids); if (r) x.oto = r; else delete x.oto; }
    if (catat) { undo.push(lama); if (undo.length > 60) undo.shift(); }
    pakai(L);
  }
  function pakai(L) { setSections(E.song, L); E.segarkanOto(); simpanDB(); isiOto(); minta(); }
  const sel = (L, k = V.k, j = V.j) => { const t = T()[k], x = L[j] && L[j].oto && L[j].oto[t.id], a = Array.isArray(x) ? x : [x == null ? 100 : x, 0]; return { id: t.id, v: a[0], f: a[1] }; };
  function diam() { ubah(L => { const c = sel(L); L[V.j].oto[c.id] = [c.v === 0 ? 100 : 0, c.f]; }); }
  const sejenis = () => { const S0 = song().sections, jn = jenisBagian(S0[V.j].name); return S0.map((x, j) => j).filter(j => (jn === 'lain' ? S0[j].name === S0[V.j].name : jenisBagian(S0[j].name) === jn)); };
  function isiOto() {
    const s = song(), t = T(); if (!t.length) return; V.k = Math.min(V.k, t.length - 1); V.j = Math.min(V.j, s.sections.length - 1);
    const ot = $('[data-ot]', el), os = $('[data-os]', el), c = sel(s.sections), n = sejenis().length, jn = jenisBagian(s.sections[V.j].name);
    ot.innerHTML = t.map((x, k) => `<option value="${k}">${esc(x.name)}</option>`).join(''); ot.value = V.k;
    os.innerHTML = s.sections.map((x, j) => `<option value="${j}">${esc(x.name)}${x.oto && x.oto[c.id] != null ? ' · ' + teksLevel(levelOto(x, c.id).v) : ''}</option>`).join(''); os.value = V.j;
    const sl = $('[data-ol]', el); if (!sedang) sl.value = c.v; $('[data-olo]', el).textContent = teksLevel(c.v / 100);
    $('[data-om]', el).setAttribute('aria-pressed', c.v === 0); $('[data-of]', el).value = String([0, 1, 2, 4].includes(c.f) ? c.f : 0);
    const bs = $('[data-osemua]', el); bs.textContent = 'Samakan di semua ' + (JENIS[jn] || s.sections[V.j].name) + ' (' + n + ')'; bs.hidden = n < 2;
    const punya = s.sections.some(x => x.oto && x.oto[c.id] != null), bh = $('[data-ohapus]', el); bh.textContent = 'Hapus otomasi ' + t[V.k].name; bh.hidden = !punya;
    $('[data-undo]', el).disabled = !undo.length;
  }
  $('[data-ot]', el).onchange = e => pilih(+e.target.value, V.j); $('[data-os]', el).onchange = e => pilih(V.k, +e.target.value, true);
  const sl = $('[data-ol]', el);
  sl.oninput = () => { const v = +sl.value, awal = !sedang; sedang = true; ubah(L => { const c = sel(L); L[V.j].oto[c.id] = [v, c.f]; }, awal); };
  sl.onchange = () => { sedang = false; isiOto(); };
  $('[data-of]', el).onchange = e => { const f = +e.target.value; ubah(L => { const c = sel(L); L[V.j].oto[c.id] = [c.v, f]; }); };
  el.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b || kiri.contains(b)) return;
    if (b.dataset.z) return zoom(+b.dataset.z); if (b.matches('[data-pas]')) { V.t0 = 0; V.span = dur(); return minta(); }
    if (b.matches('[data-undo]') && undo.length) { pakai(undo.pop()); return; }
    if (b.matches('[data-om]')) return diam();
    if (b.matches('[data-osemua]')) { const js = sejenis(), c = sel(song().sections); ubah(L => js.forEach(j => { L[j].oto[c.id] = [c.v, c.f]; })); return toast(T()[V.k].name + ' ' + (c.v ? c.v + '%' : 'diam') + ' di ' + js.length + ' bagian.', 'ok'); }
    if (b.matches('[data-ohapus]')) { const t = T()[V.k]; if (await konfirmasi('Hapus semua otomasi track <b>' + esc(t.name) + '</b> di lagu ini? Bisa diurungkan.', { ok: 'Hapus' })) ubah(L => L.forEach(x => { delete x.oto[t.id]; })); }
  });

  /* ---------- mulai ---------- */
  gambarKepala(); isiOto(); gambar();
  const ro = new ResizeObserver(() => { const rh = RH() + 'px'; $$('.arr-h', kiri).forEach(h => { h.style.height = rh; }); minta(); }); ro.observe(cv.parentElement);
  async function muatPuncak() { for (const t of T().slice()) { if (!hidup) return; hitungPuncak(t); minta(); await new Promise(r => setTimeout(r, 0)); } }
  muatPuncak(); let laguLalu = E.song;
  const mt = {}; let lama = 0;
  function ulang() { laguLalu = E.song; if (!T().length) return; gambarKepala(); isiOto(); minta(); muatPuncak(); }
  return {
    segarkan() { segarkanKepala(); minta(); },
    /** Track / penanda berubah dari luar: susun ulang. */
    ulang,
    frame(i) {
      if (E.song !== laguLalu) ulang(); if (!T().length) return;
      tKini = i.t; if (i.playing && V.span < dur() && !tekan && (i.t > V.t0 + V.span * 0.92 || i.t < V.t0)) { V.t0 = i.t - V.span * 0.08; batasi(); minta(); } posisi(i.t);
      if (!i.playing && !lama) return; lama = 0;
      T().forEach((t, k) => { const v = Math.max(Math.min(1, Pemain.puncak(t.a)), (mt[k] || 0) * 0.88), m = kiri.querySelector(`[data-amt="${k}"]`); mt[k] = v < 0.002 ? 0 : v; if (mt[k]) lama = 1; if (m) m.style.transform = 'scaleX(' + mt[k].toFixed(3) + ')'; });
      if (i.playing) lama = 1;
    },
    lepas() { hidup = false; ro.disconnect(); cancelAnimationFrame(raf); }
  };
}
