/* Komponen bersama: editor peta lagu, alat koreksi ketukan, gambar gelombang, ringkasan analisis. */
import { esc } from '../core/util.js';
import { ic } from '../core/ikon.js';

/** Editor peta lagu: nama, panjang (bar), catatan per section (A5, C5). */
export function editorPeta(el, o) {
  let L = (o.sections || []).map(x => ({ name: x.name, bars: x.bars, note: x.note || '' }));
  const total = o.total;
  const gambar = () => {
    const sum = L.reduce((a, x) => a + (+x.bars || 0), 0);
    el.innerHTML = `<div class="peta-edit">${L.map((x, i) => `<div class="r" data-i="${i}"><span class="no">${i + 1}</span>
      <input class="in" data-k="name" value="${esc(x.name)}" maxlength="40" aria-label="Nama section ${i + 1}" ${o.bisa ? '' : 'disabled'}>
      <input class="in num" data-k="bars" type="number" min="1" max="999" value="${x.bars}" aria-label="Panjang section ${i + 1} (bar)" ${o.bisa ? '' : 'disabled'}>
      <input class="in ctt" data-k="note" value="${esc(x.note)}" maxlength="120" placeholder="Catatan (mis. drum masuk)" aria-label="Catatan section ${i + 1}" ${o.bisa ? '' : 'disabled'}>
      ${o.bisa ? `<button class="btn hantu kotak" data-hapus="${i}" aria-label="Hapus section ${esc(x.name)}" title="Gabung ke section sebelumnya">${ic('trash-2', 'sm')}</button>` : '<span></span>'}</div>`).join('')}</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:10px">
        <span class="mut kecil" style="flex:1">${total ? 'Total ' + sum + ' dari ' + total + ' bar' + (sum < total ? ' · sisa ' + (total - sum) + ' bar masuk "Sisa"' : sum > total ? ' · <span class="bahaya">kelebihan ' + (sum - total) + ' bar</span>' : ' · pas') : sum + ' bar'}</span>
        ${o.bisa ? `<button class="btn kecil" data-tambah>${ic('plus', 'sm')} Section</button><button class="btn kecil utama" data-simpan ${total && sum > total ? 'disabled' : ''}>${ic('save', 'sm')} Terapkan peta</button>` : ''}</div>`;
  };
  el.oninput = e => { const r = e.target.closest('.r'); if (!r) return; const i = +r.dataset.i, k = e.target.dataset.k; L[i][k] = k === 'bars' ? Math.max(1, Math.round(+e.target.value || 1)) : e.target.value; if (k === 'bars') { const s = el.querySelector('.mut.kecil'), b = el.querySelector('[data-simpan]'), sum = L.reduce((a, x) => a + x.bars, 0); if (s && total) s.innerHTML = 'Total ' + sum + ' dari ' + total + ' bar' + (sum < total ? ' · sisa ' + (total - sum) + ' bar masuk "Sisa"' : sum > total ? ' · <span class="bahaya">kelebihan ' + (sum - total) + ' bar</span>' : ' · pas'); if (b) b.disabled = total && sum > total; } };
  el.onclick = e => {
    const h = e.target.closest('[data-hapus]');
    if (h) { const i = +h.dataset.hapus; if (L.length < 2) return; if (i > 0) L[i - 1].bars += L[i].bars; else L[1].bars += L[0].bars; L.splice(i, 1); gambar(); return; }
    if (e.target.closest('[data-tambah]')) { L.push({ name: 'Bagian ' + (L.length + 1), bars: 4, note: '' }); gambar(); el.querySelector('.r:last-child input').focus(); return; }
    if (e.target.closest('[data-simpan]')) o.onSimpan(L.filter(x => x.name.trim()).map(x => ({ name: x.name.trim(), bars: +x.bars, note: x.note.trim() })));
  };
  gambar();
  return { set(s) { L = s.map(x => ({ name: x.name, bars: x.bars, note: x.note || '' })); gambar(); } };
}

/** Alat koreksi analisis (A4): ketukan 1 maju/mundur, geser click ±10 ms, tempo ½× / 2×, ketukan per bar, ketukan kecil */
export function alatGrid(el, g, onUbah) {
  el.innerHTML = `<div class="alat-grid">
    <span class="btn-grup"><button class="btn kecil" data-a="downL" title="Ketukan 1 mundur">${ic('chevron-left', 'sm')}</button><button class="btn kecil" disabled style="opacity:1">Ketukan 1</button><button class="btn kecil" data-a="downR" title="Ketukan 1 maju">${ic('chevron-right', 'sm')}</button></span>
    <span class="btn-grup"><button class="btn kecil" data-a="shL" title="Geser click lebih awal 10 ms">−10 ms</button><button class="btn kecil" disabled style="opacity:1" data-shift>${(g.shift > 0 ? '+' : '') + Math.round((g.shift || 0) * 1000)} ms</button><button class="btn kecil" data-a="shR" title="Geser click lebih lambat 10 ms">+10 ms</button></span>
    <span class="btn-grup"><button class="btn kecil" data-a="half" title="Tempo setengah">½×</button><button class="btn kecil" data-a="double" title="Tempo dua kali">2×</button></span>
    <label class="f" style="display:flex;align-items:center;gap:6px">Ketukan/bar <select class="in" data-a="beats" style="width:76px;min-height:36px;padding:4px 28px 4px 10px">${[2, 3, 4, 5, 6, 7].map(n => `<option ${g.beats === n ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <label class="f" style="display:flex;align-items:center;gap:6px">Ketukan kecil <select class="in" data-a="sub" style="width:96px;min-height:36px;padding:4px 28px 4px 10px"><option value="1" ${g.sub === 1 ? 'selected' : ''}>Tidak</option><option value="2" ${g.sub === 2 ? 'selected' : ''}>2 (1/8)</option><option value="3" ${g.sub === 3 ? 'selected' : ''}>3 (triol)</option></select></label>
  </div>`;
  el.onclick = e => { const b = e.target.closest('button[data-a]'); if (b) onUbah(b.dataset.a); };
  el.onchange = e => { const s = e.target.closest('select[data-a]'); if (s) onUbah(s.dataset.a, +s.value); };
}

/** Gambar gelombang + blok section */
export function gambarGelombang(cv, peaks, o = {}) {
  const dpr = Math.min(2, window.devicePixelRatio || 1), w = cv.clientWidth || 600, h = cv.clientHeight || 120;
  cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
  const g = cv.getContext('2d'); g.scale(dpr, dpr); g.clearRect(0, 0, w, h);
  const top = o.sections ? 22 : 0, ht = h - top, dur = o.dur || 1;
  if (o.sections && o.barT) {
    o.sections.forEach((s, i) => {
      const x0 = (o.barT[s.start] - o.barT[0]) / dur * w, x1 = (o.barT[s.end] - o.barT[0]) / dur * w;
      g.fillStyle = i % 2 ? '#2C3139' : '#363C45'; g.fillRect(x0, 0, x1 - x0 - 1, 20);
      g.fillStyle = '#E6E9EE'; g.font = '600 12px "Barlow Condensed", sans-serif'; g.save(); g.beginPath(); g.rect(x0, 0, x1 - x0 - 4, 20); g.clip(); g.fillText(s.name.toUpperCase(), x0 + 5, 14); g.restore();
    });
  }
  if (o.barT && o.garisBar !== false) { g.fillStyle = 'rgba(168,176,188,.18)'; const n = o.barT.length; const step = Math.max(1, Math.ceil(n / (w / 6))); for (let i = 0; i < n; i += step) { const x = (o.barT[i] - o.barT[0]) / dur * w; g.fillRect(x, top, 1, ht); } }
  if (!peaks) return;
  const off = o.offset || 0, total = o.panjang || dur;      // peaks mencakup 0..panjang detik
  g.fillStyle = o.warna || '#539BF5';
  const mid = top + ht / 2;
  for (let x = 0; x < w; x++) {
    const t = o.barT ? o.barT[0] + x / w * dur : x / w * total;
    const i = Math.floor((t - off) / total * peaks.length); if (i < 0 || i >= peaks.length) continue;
    const v = Math.min(1, peaks[i] * 1.15) * (ht / 2 - 2);
    g.fillRect(x, mid - v, 1, Math.max(1, v * 2));
  }
}

export function infoAnalisis(A, g, total) {
  if (!A) return '';
  const lo = Math.min(...A.segs), hi = Math.max(...A.segs);
  const meter = A.compound ? 'terasa bertriol (12/8 atau 6/8)' : 'lurus (4/4)';
  const tempo = A.steady ? '<b>stabil</b>, seperti direkam pakai click.' : (hi - lo >= 0.8 ? '<span class="peringatan">bergeser ' + lo.toFixed(0) + '–' + hi.toFixed(0) + ' BPM</span> (rekaman tanpa click). Click mengikuti beat map lagu.' : 'sedikit bervariasi. Click mengikuti beat map lagu.');
  const pd = (A.potong || []).length;
  return 'Tempo <b>' + (A.steady ? '' : '±') + (+A.pulseBpm.toFixed(A.steady ? 2 : 1)) + ' BPM</b>, ' + meter + '. Tempo ' + tempo + ' ' + total + ' bar.' + (pd ? ' Ditemukan <b>' + pd + ' bar pendek (2/4)</b> dari pola chord yang berulang.' : '') + ' Peta lagu adalah <b>usulan otomatis</b>: cek sambil dengar.';
}
