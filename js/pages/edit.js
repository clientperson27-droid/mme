/* Halaman lagu: Arrange · Mixer · Chart · Info (+ transport bersama) */
import { Sesi, DEMO } from '../core/sesi.js';
import { DB } from '../core/db.js';
import { Berkas } from '../core/berkas.js';
import { Cloud } from '../core/cloud.js';
import { gas } from '../core/api.js';
import { Pemain } from '../core/pemain.js';
import { setSections, mixdown, runAnalysis, ringkasAnalisis, puncak, decode } from '../core/engine.js';
import { Setelan, simpanSetelan } from '../core/setelan.js';
import { ChartView, kerangka } from '../core/chartview.js';
import { esc, fmt, uuid, sha256, extDari, namaBersih, warnaTrack, ukuran, $, $$ } from '../core/util.js';
import { ic } from '../core/ikon.js';
import { toast, sibuk, konfirmasi, dialog, tanya } from '../core/ui.js';
import { pergi } from '../core/router.js';
import { lagu, trackLagu, pref, statusAudio } from './bersama.js';
import { editorPeta, alatGrid, gambarGelombang, infoAnalisis } from './komponen.js';

const PUNCAK = new Map();      // hash → Float32Array

export const EditLagu = {
  id: 'edit', nav: 'lagu',
  async render(ctx) {
    const id = ctx.param[0]; let tab = ctx.param[1] || 'arrange';
    const s0 = lagu(id);
    if (!s0) { ctx.el.innerHTML = `<div class="kepala"><a class="btn hantu kotak" href="#/lagu" aria-label="Kembali">${ic('arrow-left')}</a><h1>Lagu tidak ditemukan</h1></div><div class="kosong">Lagu ini mungkin sudah dihapus.</div>`; return; }
    const bisa = Sesi.boleh('konten');
    ctx.el.innerHTML = `<div class="kepala"><a class="btn hantu kotak" href="#/lagu" aria-label="Kembali ke bank lagu">${ic('arrow-left')}</a><h1 data-judul></h1><div class="aksi"><span class="chip" data-meta></span>${Sesi.boleh('panggung') ? `<a class="btn" href="#/panggung/-?lagu=${id}">${ic('maximize')} Mode panggung</a>` : ''}</div></div>
      <div class="transport" role="group" aria-label="Transport">
        <button class="btn utama" data-t="main" aria-label="Main / berhenti (Spasi)" style="min-width:104px">${ic('play')} Main</button>
        <button class="btn kotak" data-t="sebelum" aria-label="Section sebelumnya" title="Section sebelumnya (←)">${ic('skip-back')}</button>
        <button class="btn kotak" data-t="berikut" aria-label="Section berikutnya" title="Section berikutnya (→)">${ic('skip-forward')}</button>
        <button class="btn loop" data-t="loop" aria-pressed="false" title="Loop section (L)">${ic('repeat')} Loop</button>
        <button class="btn" data-t="vamp" title="Keluar vamp di bar berikutnya (V)">${ic('infinity')} Vamp</button>
        ${bisa ? `<button class="btn sembunyi-hp" data-t="tandai" title="Tandai awal section baru (M)">${ic('flag')} M</button>` : ''}
        <span class="waktu" data-waktu>0:00</span><span class="dots" data-dots aria-hidden="true"></span>
        <span class="judul"><small class="mut" data-next></small></span></div>
      <p class="pesan" data-pesan role="status"></p>
      <div class="tabs" role="tablist">${[['arrange', 'Arrange'], ['mixer', 'Mixer'], ['chart', 'Chart'], ['info', 'Info']].map(([k, t]) => `<button role="tab" data-tab="${k}" aria-selected="${k === tab}">${t}</button>`).join('')}</div>
      <div data-isi></div>`;
    const isi = $('[data-isi]', ctx.el), E = await Pemain.siapkan();
    let cv = null, raf = 0, lastKey = '', song = null, galatMuat = '', roArr = null;
    const pesan = m => { const p = $('[data-pesan]', ctx.el); if (p) p.textContent = m || ''; };
    ctx.on('pesan', pesan);
    ctx.on('memuat', m => { if (m.id === id && m.teks) pesan(m.teks); });
    const kepala = () => { const s = lagu(id); if (!s) return; $('[data-judul]', ctx.el).textContent = s.title; $('[data-meta]', ctx.el).textContent = [s.song_key || '–', s.bpm ? Math.round(s.bpm) + ' BPM' : '', s.meter || '4/4'].filter(Boolean).join(' · '); };
    kepala();

    async function muat() {
      galatMuat = '';
      try { song = Pemain.laguId === id && E.song ? E.song : await Pemain.muat(id); pesan(song.tracks.length ? '' : 'Lagu tanpa audio: click dan aba-aba tetap jalan sesuai peta lagu.'); }
      catch (e) { galatMuat = e.message; pesan(''); }
    }
    await muat();
    if (ctx.basi()) return;
    Pemain.kendali = {};
    ctx.saatLepas(() => { cancelAnimationFrame(raf); Pemain.kendali = null; });

    /* ---------- transport ---------- */
    ctx.el.querySelector('.transport').onclick = async e => {
      const b = e.target.closest('[data-t]'); if (!b) return;
      if (!E.song || Pemain.laguId !== id) { if (galatMuat) return toast(galatMuat, 'bad'); await muat(); }
      const a = b.dataset.t;
      if (a === 'main') await Pemain.main(); else if (a === 'loop') E.toggleLoop(); else if (a === 'vamp') E.vamp();
      else if (a === 'berikut') E.nav(1); else if (a === 'sebelum') E.nav(-1); else if (a === 'tandai') Pemain.tandai();
      lastKey = '';
    };
    ctx.on('peta', sid => { if (sid === id) { lastKey = ''; gambarTab(); } });

    function frame() {
      if (ctx.basi()) return;
      raf = requestAnimationFrame(frame);
      const i = Pemain.laguId === id ? E.info() : null; if (!i) return;
      const s = E.song, w = $('[data-waktu]', ctx.el); if (!w) return;
      w.textContent = fmt(i.t) + ' / ' + fmt(i.dur);
      const key = i.playing + '|' + i.nowI + '|' + i.beat + '|' + i.lbl + '|' + i.curI + '|' + !!E.loop + '|' + E.exitReq;
      if (key !== lastKey) {
        lastKey = key;
        const pb = $('[data-t=main]', ctx.el); pb.innerHTML = i.playing ? ic('square') + ' Stop' : ic('play') + ' Main';
        $('[data-t=loop]', ctx.el).setAttribute('aria-pressed', !!E.loop);
        $('[data-dots]', ctx.el).innerHTML = Array.from({ length: s.beats }, (_, k) => `<i class="${k <= i.beat && i.playing ? 'on' : ''}${k === 0 ? ' satu' : ''}"></i>`).join('');
        $('[data-next]', ctx.el).textContent = i.playing ? (i.cur ? i.cur.name + ' · ' : '') + i.lbl : 'Mulai dari ' + (s.sections[i.curI] || s.sections[0]).name;
        $$('.peta .sec', ctx.el).forEach((el, k) => { el.classList.toggle('now', k === i.nowI); el.classList.toggle('nxt', k === i.nextI); el.classList.toggle('cur', k === i.curI); el.classList.toggle('loop', !!E.loop && s.sections[k].start === E.loop.start); });
        $$('.grid-sec .sec', ctx.el).forEach((el, k) => el.classList.toggle('now', k === i.nowI));
      }
      const ph = $('[data-ph]', ctx.el); if (ph) { const lj = ph.parentElement.querySelector('.lajur'), lebar = lj ? lj.clientWidth : 0; ph.style.transform = 'translateX(' + (i.t / (i.dur || 1) * lebar) + 'px)'; }
      if (tab === 'mixer') meter();
      if (cv) cv.update(i);
    }
    raf = requestAnimationFrame(frame);

    /* ---------- tab ---------- */
    ctx.el.querySelector('.tabs').onclick = e => { const b = e.target.closest('[data-tab]'); if (!b) return; tab = b.dataset.tab; $$('[data-tab]', ctx.el).forEach(x => x.setAttribute('aria-selected', x === b)); history.replaceState(null, '', '#/lagu/' + id + '/' + tab); gambarTab(); };
    function gambarTab() { cv = null; lastKey = ''; if (roArr) { roArr.disconnect(); roArr = null; } ({ arrange: tabArrange, mixer: tabMixer, chart: tabChart, info: tabInfo })[tab](); }

    /* ===== Arrange ===== */
    function tabArrange() {
      const s = lagu(id);
      if (galatMuat) { isi.innerHTML = `<div class="info warn">${ic('cloud-off')}<div>${esc(galatMuat)} ${navigator.onLine ? '' : 'Sambungkan internet lalu buka lagi, atau buka tab Chart.'}</div></div>`; return; }
      const so = E.song, dur = so.barT[so.total] - so.barT[0];
      isi.innerHTML = `<div class="tumpuk"><div class="arr" data-arr style="position:relative">
        <div class="arr-baris"><div class="arr-kepala"><span class="label">Peta lagu</span></div><div class="peta" style="padding:4px">${so.sections.map((x, k) => `<button class="sec" data-sec="${k}" style="--n:${x.bars}"><span>${esc(x.name)}</span><small>${x.bars} bar</small></button>`).join('')}</div></div>
        ${E.tracks.map((t, k) => `<div class="arr-baris"><div class="arr-kepala"><span class="warna" style="background:${esc(t.color || '#7D8693')}"></span><span class="nm" title="${esc(t.name)}">${esc(t.name)}</span>
          <button class="ms m" data-mute="${k}" aria-pressed="${!!t.mute}" aria-label="Mute ${esc(t.name)}">M</button><button class="ms s" data-solo="${k}" aria-pressed="${!!t.solo}" aria-label="Solo ${esc(t.name)}">S</button>
          <input class="vol" type="range" min="0" max="100" value="${Math.round(t.vol * 100)}" data-vol="${k}" aria-label="Volume ${esc(t.name)}" style="width:60px;accent-color:var(--play)"></div>
          <div class="lajur" data-lajur="${k}"><canvas></canvas></div></div>`).join('')}
        <div class="arr-baris"><div class="arr-kepala"><span class="warna" style="background:var(--t-click)"></span><span class="nm">Click & aba-aba</span><span class="chip">In-ear</span></div><div class="lajur" data-lajur="click"><canvas></canvas></div></div>
        <div class="playhead" data-ph style="left:230px"></div></div>
        ${s.analysis && bisa ? `<div class="panel"><h3>Koreksi ketukan</h3><p class="mut kecil" data-anainfo>${infoAnalisis(s.analysis, s.beat_map || {}, so.total)}</p><div data-grid></div></div>` : ''}
        <div class="panel"><h3>Peta lagu</h3><p class="mut kecil">${bisa ? 'Ubah nama, panjang, dan catatan section. Saat lagu jalan, tekan M tepat di awal section baru untuk menandainya.' : 'Hanya Admin dan MD yang bisa mengubah peta lagu.'}</p><div data-peta></div></div></div>`;
      const arr = $('[data-arr]', isi);
      const lebarKepala = () => $('.arr-kepala', arr).offsetWidth;
      $('[data-ph]', isi).style.left = lebarKepala() + 'px';
      const gambarLajur = () => {
        E.tracks.forEach((t, k) => {
          const c = $(`[data-lajur="${k}"] canvas`, arr); if (!c) return;
          const tr = trackLagu(id).find(x => x.id === t.id), h = tr && tr.file_hash; let p = PUNCAK.get(h);
          if (!p) { p = puncak(t.buffer, 1600); if (h) PUNCAK.set(h, p); }
          gambarGelombang(c, p, { barT: so.barT, dur, panjang: t.buffer.duration, warna: t.color || '#539BF5' });
        });
        const c = $('[data-lajur="click"] canvas', arr); if (c) gambarGelombang(c, null, { barT: so.barT, dur, sections: so.sections });
      };
      gambarLajur(); roArr = new ResizeObserver(() => { if (!arr.isConnected) return; gambarLajur(); const ph = $('[data-ph]', isi); if (ph) ph.style.left = lebarKepala() + 'px'; }); roArr.observe(arr); ctx.saatLepas(() => roArr && roArr.disconnect());
      arr.onclick = e => {
        const sc = e.target.closest('[data-sec]'); if (sc) { E.jumpTo(so.sections[+sc.dataset.sec].start); lastKey = ''; return; }
        const m = e.target.closest('[data-mute]'), sl = e.target.closest('[data-solo]');
        if (m || sl) { const t = E.tracks[+(m || sl).dataset[m ? 'mute' : 'solo']], on = (m || sl).getAttribute('aria-pressed') !== 'true'; (m || sl).setAttribute('aria-pressed', on); if (m) t.mute = on; else t.solo = on; E.applyMix(); return; }
        const lj = e.target.closest('.lajur'); if (lj) { const r = lj.getBoundingClientRect(), tt = so.barT[0] + (e.clientX - r.left) / r.width * dur; let b = 0; while (b < so.total - 1 && so.barT[b + 1] <= tt) b++; E.jumpTo(b); lastKey = ''; }
      };
      arr.oninput = e => { const v = e.target.dataset.vol; if (v != null) { E.tracks[+v].vol = e.target.value / 100; E.applyMix(); } };
      if (s.analysis && bisa) alatGrid($('[data-grid]', isi), Object.assign({ beats: (s.beat_map || {}).beats || 4, sub: (s.beat_map || {}).sub || 1 }, (s.beat_map || {}).grid || {}), ubahGrid);
      editorPeta($('[data-peta]', isi), { sections: so.sections, total: so.total, bisa, onSimpan: async L => { setSections(E.song, L); await DB.simpan('songs', { id, sections: E.song.sections.map(x => ({ name: x.name, bars: x.bars, note: x.note || '' })) }); toast('Peta lagu disimpan.', 'ok'); gambarTab(); } });
    }
    async function ubahGrid(a, v) {
      const s = lagu(id), bm = s.beat_map || {}, g = Object.assign({ down: 0, shift: 0 }, bm.grid || {}, { beats: bm.beats || 4, sub: bm.sub || 1 });
      let A = s.analysis, petaBaru = true;
      if (a === 'downL') g.down--; else if (a === 'downR') g.down++;
      else if (a === 'shL' || a === 'shR') { g.shift = +(g.shift + (a === 'shL' ? -0.01 : 0.01)).toFixed(3); petaBaru = false; }
      else if (a === 'beats') { g.beats = v; g.down = 0; } else if (a === 'sub') { g.sub = v; petaBaru = false; }
      else if (a === 'half' || a === 'double') {
        if (!E.tracks.length) return toast('Butuh audio lagu untuk analisis ulang.', 'bad');
        pesan('Menganalisis ulang…');
        const mono = await mixdown(E.tracks.map(t => t.buffer)), A2 = await runAnalysis(mono, { pulseBpm: A.pulseBpm * (a === 'half' ? 0.5 : 2) });
        A = ringkasAnalisis(A2); g.down = A.down;
      }
      const was = E.playing; if (was) Pemain.stop();
      const bars = window.mmeBars(A, g.beats, g.down, g.shift); if (!bars) return toast('Ketukan tidak terdeteksi.', 'bad');
      const secs = petaBaru ? skalaPeta(s.sections, E.song.total, bars.total) : s.sections;
      await DB.simpan('songs', { id, analysis: A, bpm: +A.pulseBpm.toFixed(1), meter: g.sub === 3 ? g.beats * 3 + '/8' : g.beats + '/4', beat_map: { barT: bars.barT.map(x => +x.toFixed(4)), beats: g.beats, sub: g.sub, grid: { down: g.down, shift: g.shift } }, sections: secs });
      Pemain.laguId = null; await muat(); kepala(); gambarTab();
      pesan(petaBaru ? 'Ketukan dihitung ulang. Cek lagi peta lagu.' : 'Click digeser. Peta lagu tetap.');
      if (was) Pemain.main();
    }
    function skalaPeta(secs, lama, baru) { if (!secs || !secs.length) return []; const k = baru / lama; let acc = 0; return secs.map((x, i) => { const b = i === secs.length - 1 ? Math.max(1, baru - acc) : Math.max(1, Math.round(x.bars * k)); acc += b; return { name: x.name, bars: b, note: x.note || '' }; }); }

    /* ===== Mixer ===== */
    function tabMixer() {
      if (galatMuat) { isi.innerHTML = `<div class="info warn">${ic('cloud-off')}<div>${esc(galatMuat)}</div></div>`; return; }
      const strip = (k, nama, warna, vol, out, mute, solo, kelas) => `<div class="strip ${kelas || ''}" style="--c:${warna}" data-s="${k}"><div class="nm" title="${esc(nama)}">${esc(nama)}</div>
        ${out != null ? `<select class="in" data-out="${k}" style="min-height:32px;padding:2px 22px 2px 6px;font-size:13px;background-position:right 6px center" aria-label="Output ${esc(nama)}"><option ${out === 'PA' ? 'selected' : ''}>PA</option><option ${out === 'In-ear' ? 'selected' : ''}>In-ear</option></select>` : `<span class="rt">${kelas === 'master' ? 'Semua' : 'In-ear'}</span>`}
        <div style="display:flex;gap:4px"><button class="ms m" data-m="${k}" aria-pressed="${!!mute}" aria-label="Mute ${esc(nama)}">M</button>${solo != null ? `<button class="ms s" data-so="${k}" aria-pressed="${!!solo}" aria-label="Solo ${esc(nama)}">S</button>` : ''}</div>
        <div class="fader"><input class="vr" type="range" min="0" max="100" value="${Math.round(vol)}" data-v="${k}" aria-label="Volume ${esc(nama)}"><div class="meter"><i data-mt="${k}"></i></div></div><span class="db" data-db="${k}">${Math.round(vol)}</span></div>`;
      isi.innerHTML = `<div class="panel"><div class="panel-kepala"><h3>Mixer</h3>${bisa ? `<button class="btn kecil" data-simpanmix>${ic('save', 'sm')} Simpan sebagai mix lagu</button>` : ''}</div>
        <div class="mixer">${E.tracks.map((t, k) => strip(k, t.name, t.color || '#7D8693', t.vol * 100, t.output || 'PA', t.mute, t.solo)).join('')}
        ${strip('klik', 'Click', 'var(--t-click)', Setelan.klik, null, false, null, 'ear')}${strip('aba', 'Aba-aba', 'var(--t-click)', Setelan.aba, null, false, null, 'ear')}${strip('master', 'Master', 'var(--ink)', Setelan.master, null, false, null, 'master')}</div>
        <p class="mut kecil" style="margin-top:10px">Mode output: <b style="color:var(--ink)">${Setelan.mode === 'split' ? 'Split — ' + (Setelan.swap ? 'kanan in-ear, kiri PA' : 'kiri in-ear, kanan PA') : 'Stereo — semua di dua telinga'}</b>. Ubah di Pengaturan → Output.</p></div>`;
      const box = $('.mixer', isi);
      box.oninput = e => { const k = e.target.dataset.v; if (k == null) return; const v = +e.target.value; $(`[data-db="${k}"]`, box).textContent = v;
        if (k === 'klik' || k === 'aba' || k === 'master') { simpanSetelan({ [k]: v }); Pemain.terapkanSetelan(); } else { E.tracks[+k].vol = v / 100; E.applyMix(); } };
      box.onclick = e => { const m = e.target.closest('[data-m]'), so = e.target.closest('[data-so]'); const b = m || so; if (!b) return; const k = b.dataset.m || b.dataset.so, on = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', on);
        if (k === 'klik' || k === 'aba' || k === 'master') { const bus2 = k === 'klik' ? E.clickBus : k === 'aba' ? E.cueBus : E.master; bus2.gain.setTargetAtTime(on ? 0 : Setelan[k] / 100, E.ctx.currentTime, 0.02); }
        else { const t = E.tracks[+k]; if (m) t.mute = on; else t.solo = on; E.applyMix(); } };
      box.onchange = e => { const k = e.target.dataset.out; if (k != null) { E.setOutput(+k, e.target.value); } };
      const sm = $('[data-simpanmix]', isi);
      if (sm) sm.onclick = () => sibuk(sm, async () => { const mix = {}; E.tracks.forEach(t => (mix[t.id] = { vol: +t.vol.toFixed(2), mute: !!t.mute, output: t.output || 'PA' })); await DB.simpan('songs', { id, mix });
        for (const t of E.tracks) { const r = DB.get('song_tracks', t.id); if (r && r.output !== t.output) await DB.simpan('song_tracks', { id: t.id, output: t.output }); } toast('Mix lagu disimpan.', 'ok'); });
    }
    const mv = {};
    function meter() {
      E.tracks.forEach((t, k) => setM(k, Pemain.puncak(t.a)));
      setM('klik', Pemain.puncak(E.aClick)); setM('aba', Pemain.puncak(E.aCue)); setM('master', Math.max(Pemain.puncak(E.aPa), Pemain.puncak(E.aEar)));
    }
    function setM(k, v) { const el = isi.querySelector(`[data-mt="${k}"]`); if (!el) return; const s = Math.min(1, v); mv[k] = Math.max(s, (mv[k] || 0) * 0.9); el.style.transform = 'scaleY(' + mv[k].toFixed(3) + ')'; el.classList.toggle('clip', v >= 0.99); }

    /* ===== Chart ===== */
    function tabChart() {
      const s = lagu(id), p = pref(id) || {}, tp = +p.transpose || 0, capo = +p.capo || 0, view = p.view || Setelan.tampil || 'semua', fs = +p.font || Setelan.fs;
      isi.innerHTML = `<div class="${bisa ? 'grid-chart' : ''}">
        ${bisa ? `<div class="panel"><div class="panel-kepala"><h3>Edit chord & lirik</h3></div>
          <p class="mut kecil">Tempel chord di atas lirik (dari situs chord) atau format ChordPro <code>[G]lirik</code>. Judul section di kurung siku, mis. <code>[Chorus]</code>, agar chart ikut peta lagu.</p>
          <textarea class="in" data-teks style="min-height:46dvh" spellcheck="false" aria-label="Teks chart">${esc(s.chart || '')}</textarea>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px"><button class="btn utama" data-simpanc>${ic('save')} Simpan chart</button><button class="btn" data-kerangka>${ic('layout-template')} Kerangka dari peta lagu</button><button class="btn" data-ai hidden>${ic('wand-sparkles')} Rapikan dengan AI</button></div>
          <p class="mut kecil" data-cinfo style="margin-top:8px"></p></div>` : ''}
        <div class="tumpuk"><div class="chart-alat">
          <span class="tp" role="group" aria-label="Transpose pribadi"><button class="btn kotak kecil" data-tp="-1" aria-label="Turunkan setengah nada">${ic('minus', 'sm')}</button><output class="num" data-key>${esc(s.song_key ? window.mmeTpKey(s.song_key, tp) : (tp > 0 ? '+' + tp : tp || '±0'))}</output><button class="btn kotak kecil" data-tp="1" aria-label="Naikkan setengah nada">${ic('plus', 'sm')}</button></span>
          <label class="f" style="display:flex;align-items:center;gap:6px">Capo <select class="in" data-capo style="width:72px;min-height:36px;padding:4px 26px 4px 10px">${[0, 1, 2, 3, 4, 5, 6, 7].map(n => `<option ${n === capo ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
          <span class="seg" role="group" aria-label="Tampilan">${[['semua', 'Semua'], ['chord', 'Chord saja'], ['lirik', 'Lirik saja']].map(([k, t]) => `<button data-view="${k}" aria-pressed="${k === view}">${t}</button>`).join('')}</span>
          <span class="tp" role="group" aria-label="Ukuran huruf"><button class="btn kotak kecil" data-fs="-2" aria-label="Perkecil huruf">A−</button><button class="btn kotak kecil" data-fs="2" aria-label="Perbesar huruf">A+</button></span></div>
          <div class="chart" data-chart style="height:${bisa ? '58dvh' : '66dvh'}"></div>
          <p class="mut kecil">Transpose, capo, tampilan, dan ukuran huruf ini pribadi untuk Anda. Transpose hanya untuk chord; audio tetap di nada asli (transpose audio di Rilis 2).</p></div></div>`;
      cv = new ChartView($('[data-chart]', isi));
      const secs = () => (E.song && Pemain.laguId === id ? E.song.sections : (s.sections || []));
      const setC = teks => { cv.set({ teks, sections: secs(), tp: +(pref(id) || {}).transpose || 0, capo: +(pref(id) || {}).capo || 0, view: (pref(id) || {}).view || view, fs: +(pref(id) || {}).font || fs, kosong: bisa ? 'Tempel chord & lirik di kolom kiri.' : 'MD atau Admin belum menambahkan chart.' });
        const ci = $('[data-cinfo]', isi); if (ci) ci.textContent = cv.chart ? (cv.sinkron ? cv.cocok + ' dari ' + secs().length + ' section punya chord dan ikut lagu.' : 'Nama section belum cocok dengan peta lagu.') + (cv.chart.key ? ' Kunci: ' + cv.chart.key + '.' : '') : ''; };
      setC(s.chart || '');
      const ta = $('[data-teks]', isi);
      if (ta) {
        let t = 0; ta.oninput = () => { clearTimeout(t); t = setTimeout(() => setC(ta.value), 250); };
        $('[data-simpanc]', isi).onclick = async () => { const ch = window.mmeParseChart(ta.value); const upd = { id, chart: ta.value }; if (ch.key && !lagu(id).song_key) upd.song_key = ch.key; await DB.simpan('songs', upd); kepala(); toast('Chart disimpan.', 'ok'); };
        $('[data-kerangka]', isi).onclick = async () => { if (ta.value.trim() && !(await konfirmasi('Ganti isi editor dengan kerangka dari peta lagu?', { ok: 'Ganti' }))) return; ta.value = kerangka(secs(), lagu(id).song_key); setC(ta.value); };
        const ai = $('[data-ai]', isi);
        if (!DEMO) gas('ai.status', {}).then(r => { if (r.ok && r.data.aktif && ai.isConnected) ai.hidden = false; });
        ai.onclick = () => sibuk(ai, async () => {
          if (!ta.value.trim()) return toast('Tempel chord & lirik dulu.', 'bad');
          const r = await gas('ai.rapikanChart', { teks: ta.value, judul: lagu(id).title, kunci: lagu(id).song_key, sections: secs().map(x => x.name) }, { batasMs: 90000 });
          if (!r.ok) return toast(r.message, 'bad');
          const lama = ta.value; ta.value = r.data.chart; setC(ta.value);
          toast(r.message + (r.data.catatan ? ' Catatan: ' + r.data.catatan : ''), 'ok');
          const d = dialog({ judul: 'Hasil AI', lebar: 440, isi: '<p>Chart di editor sudah diganti hasil AI. Periksa chord dan liriknya, lalu tekan <b>Simpan chart</b>. Hasil AI bisa salah.</p>', kaki: '<button class="btn" data-batal>Kembalikan teks lama</button><button class="btn utama" data-tutup>Periksa</button>' });
          d.el.querySelector('[data-batal]').onclick = () => { ta.value = lama; setC(lama); d.tutup(); };
        }, 'AI merapikan…');
      }
      const simpanPref = async ubah => { const p0 = pref(id); await DB.simpan('user_song_prefs', Object.assign({ id: p0 ? p0.id : uuid(), team_id: Sesi.tim, email: Sesi.email, song_id: id, transpose: 0, capo: 0, font: 0, view: 'semua', notes: '' }, p0 || {}, ubah)); };
      isi.querySelector('.chart-alat').onclick = async e => {
        const t = e.target.closest('[data-tp]'), v = e.target.closest('[data-view]'), f = e.target.closest('[data-fs]');
        if (t) { const n = Math.max(-11, Math.min(11, (+(pref(id) || {}).transpose || 0) + +t.dataset.tp)); await simpanPref({ transpose: n }); $('[data-key]', isi).textContent = lagu(id).song_key ? window.mmeTpKey(lagu(id).song_key, n) : (n > 0 ? '+' + n : n || '±0'); setC(ta ? ta.value : lagu(id).chart); }
        if (v) { await simpanPref({ view: v.dataset.view }); $$('[data-view]', isi).forEach(x => x.setAttribute('aria-pressed', x === v)); cv.tampil(v.dataset.view); }
        if (f) { const n = Math.max(14, Math.min(56, (+(pref(id) || {}).font || Setelan.fs) + +f.dataset.fs)); await simpanPref({ font: n }); cv.tampil(null, n); }
      };
      $('[data-capo]', isi).onchange = async e => { await simpanPref({ capo: +e.target.value }); setC(ta ? ta.value : lagu(id).chart); };
    }

    /* ===== Info ===== */
    function tabInfo() {
      const s = lagu(id), T = trackLagu(id), st = statusAudio(id);
      isi.innerHTML = `<div class="grid2"><div class="panel"><h3>Data lagu</h3><form class="form" data-f style="margin-top:10px">
        <div class="form-2"><label class="f"><span>Judul</span><input class="in" name="title" maxlength="120" value="${esc(s.title)}" ${bisa ? '' : 'disabled'}></label><label class="f"><span>Artis</span><input class="in" name="artist" maxlength="120" value="${esc(s.artist || '')}" ${bisa ? '' : 'disabled'}></label></div>
        <div class="form-3"><label class="f"><span>Kunci asli</span><input class="in" name="song_key" maxlength="6" value="${esc(s.song_key || '')}" ${bisa ? '' : 'disabled'}></label><label class="f"><span>BPM</span><input class="in" name="bpm" type="number" min="30" max="260" step="0.1" value="${s.bpm || ''}" ${bisa && !s.beat_map ? '' : 'disabled'} title="${s.beat_map ? 'Tempo dari beat map; koreksi di tab Arrange' : ''}"></label><label class="f"><span>Birama</span><select class="in" name="meter" ${bisa && !s.beat_map ? '' : 'disabled'}>${['2/4', '3/4', '4/4', '5/4', '6/8', '12/8'].map(m => `<option ${m === (s.meter || '4/4') ? 'selected' : ''}>${m}</option>`).join('')}</select></label></div>
        <div class="form-2"><label class="f"><span>Tag</span><input class="in" name="tags" maxlength="80" value="${esc(s.tags || '')}" ${bisa ? '' : 'disabled'}></label><label class="f"><span>Warna</span><input class="in" type="color" name="color" value="${esc(s.color || '#3DDC84')}" style="padding:4px" ${bisa ? '' : 'disabled'}></label></div>
        <label class="f"><span>Catatan lagu</span><textarea class="in" name="notes" maxlength="2000" style="min-height:80px;font-family:var(--f-b)" ${bisa ? '' : 'disabled'}>${esc(s.notes || '')}</textarea></label>
        ${bisa ? `<div style="display:flex;gap:8px;justify-content:space-between;flex-wrap:wrap"><button class="btn bahaya" type="button" data-hapus>${ic('trash-2')} Hapus lagu</button><button class="btn utama" type="submit">${ic('save')} Simpan</button></div>` : ''}</form></div>
        <div class="panel"><div class="panel-kepala"><h3>Track audio</h3>${bisa ? `<label class="btn kecil">${ic('plus', 'sm')} Tambah track<input type="file" accept="audio/*" multiple hidden data-tambah></label>` : ''}</div>
          ${T.length ? `<div class="daftar">${T.map(t => `<div class="item"><span class="warna" style="background:${esc(t.color || '#7D8693')}"></span><span class="utama-teks"><b>${esc(t.name)}</b><small>${esc((t.file_ext || '').toUpperCase())} · ${ukuran(t.file_size)} · ${esc(t.output || 'PA')} · ${Berkas.ada(t.file_hash) ? 'di perangkat' : 'belum diunduh'}${DEMO ? '' : t.uploaded ? ' · tersimpan di tim' : ' · menunggu unggah'}</small></span>${bisa ? `<button class="btn hantu kotak" data-ubaht="${t.id}" aria-label="Ubah nama track ${esc(t.name)}">${ic('pencil', 'sm')}</button><button class="btn hantu kotak" data-hapust="${t.id}" aria-label="Hapus track ${esc(t.name)}">${ic('trash-2', 'sm')}</button>` : ''}</div>`).join('')}</div>`
          : '<div class="kosong"><b>Belum ada audio</b>Lagu tetap bisa dimainkan dengan click & aba-aba mengikuti peta lagu.</div>'}
          ${st.s === 'awan' || st.s === 'sebagian' ? `<button class="btn" data-unduh style="margin-top:10px">${ic('download')} Unduh audio ke perangkat (${ukuran(st.kurang)})</button>` : ''}</div></div>`;
      const f = $('[data-f]', isi);
      if (bisa) f.onsubmit = async e => { e.preventDefault(); if (!f.title.value.trim()) return toast('Judul wajib diisi.', 'bad'); const u = { id, title: f.title.value.trim(), artist: f.artist.value.trim(), song_key: f.song_key.value.trim(), tags: f.tags.value.trim(), color: f.color.value, notes: f.notes.value }; if (!s.beat_map) { u.bpm = +f.bpm.value || 80; u.meter = f.meter.value; } await DB.simpan('songs', u); if (!s.beat_map) { Pemain.laguId = null; await muat(); } kepala(); toast('Data lagu disimpan.', 'ok'); };
      isi.onclick = async e => {
        if (e.target.closest('[data-hapus]')) { if (await konfirmasi('Hapus lagu <b>' + esc(s.title) + '</b>? Lagu juga hilang dari setlist acara.', { bahaya: true, ok: 'Hapus lagu' })) { Pemain.stop(); await DB.hapus('songs', id); for (const t of T) await DB.hapus('song_tracks', t.id); for (const x of DB.semua('setlist_items').filter(x => x.song_id === id)) await DB.hapus('setlist_items', x.id); toast('Lagu dihapus.'); pergi('/lagu'); } }
        const ht = e.target.closest('[data-hapust]'); if (ht && await konfirmasi('Hapus track ini dari lagu?', { bahaya: true, ok: 'Hapus' })) { await DB.hapus('song_tracks', ht.dataset.hapust); Pemain.laguId = null; await muat(); gambarTab(); }
        const ut = e.target.closest('[data-ubaht]'); if (ut) { const t = DB.get('song_tracks', ut.dataset.ubaht), n = await tanya({ judul: 'Ubah nama track', label: 'Nama track', nilai: t.name }); if (n && n.trim()) { await DB.simpan('song_tracks', { id: t.id, name: n.trim().slice(0, 40), color: warnaTrack(n) }); Pemain.laguId = null; await muat(); gambarTab(); } }
        const un = e.target.closest('[data-unduh]'); if (un) sibuk(un, async () => { try { for (const t of trackLagu(id)) await Cloud.unduh(t); Pemain.laguId = null; await muat(); toast('Audio tersimpan di perangkat.', 'ok'); gambarTab(); } catch (er) { toast(er.message, 'bad'); } }, 'Mengunduh…');
      };
      const tb = $('[data-tambah]', isi);
      if (tb) tb.onchange = async e => {
        const fs = [...e.target.files]; let pos = trackLagu(id).length;
        for (const fl of fs) {
          if (fl.size > 50 * 1048576) { toast(fl.name + ' lebih dari 50 MB.', 'bad'); continue; }
          try { const ab = await fl.arrayBuffer(), buf = await decode(E.ctx, ab.slice(0)), hash = await sha256(ab); await Berkas.simpan(hash, new Blob([ab], { type: fl.type })); await DB.simpan('song_tracks', { id: uuid(), team_id: Sesi.tim, song_id: id, name: namaBersih(fl.name).slice(0, 40), color: warnaTrack(fl.name), file_hash: hash, file_ext: extDari(fl.name), file_size: fl.size, mime: fl.type, duration: +buf.duration.toFixed(2), vol: 0.85, output: 'PA', position: pos++, uploaded: false }); }
          catch (er) { toast('Gagal membuka ' + fl.name + ': ' + (er.message || 'format tidak didukung'), 'bad'); }
        }
        Pemain.laguId = null; await muat(); gambarTab();
      };
    }

    gambarTab();
    /* perubahan dari server (perangkat lain): muat ulang bila data lagu ini berubah */
    const sig = () => { const s = lagu(id); return s ? [s.updated_at, trackLagu(id).map(t => t.id + t.updated_at + Berkas.ada(t.file_hash)).join()].join('|') : 'x'; };
    let sigLama = sig();
    ctx.onData(async () => {
      if (!lagu(id)) return pergi('/lagu');
      const n = sig(); if (n === sigLama) return; sigLama = n; kepala();
      if (!E.playing) { Pemain.laguId = null; await muat(); }
      if (tab !== 'mixer') gambarTab();
    }, 600);
  }
};
