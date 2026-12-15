/* Mode panggung operator (C7, D5, B9, E4): layar penuh, setlist, transport besar, mixer cepat, siaran posisi live. */
import { Sesi } from '../core/sesi.js';
import { DB } from '../core/db.js';
import { Pemain } from '../core/pemain.js';
import { Setelan, simpanSetelan } from '../core/setelan.js';
import { ChartView } from '../core/chartview.js';
import { Live } from '../core/live.js';
import { esc, fmt, $, $$ } from '../core/util.js';
import { ic } from '../core/ikon.js';
import { toast } from '../core/ui.js';
import { lagu, setlist, kunciTampil } from './bersama.js';

export const Panggung = {
  id: 'panggung', nav: 'acara', penuh: true,
  async render(ctx) {
    const evId = ctx.param[0], ev = evId !== '-' ? DB.get('events', evId) : null;
    if (!Sesi.boleh('panggung')) { ctx.el.innerHTML = `<div class="layar-penuh"><div class="pg-atas"><a class="btn" href="#/">${ic('x')} Keluar</a></div><div class="kosong"><b>Mode panggung khusus Operator, MD, dan Admin.</b>Anggota bisa membuka <a href="#/ikut/${esc(evId)}">Ikuti chart</a>.</div><div></div></div>`; return; }
    let items = ev ? setlist(evId).filter(x => lagu(x.song_id)) : (ctx.q.lagu && lagu(ctx.q.lagu) ? [{ id: '-', song_id: ctx.q.lagu, transpose: 0, transition: 'stop' }] : []);
    let idx = Math.max(0, Math.min(items.length - 1, +ctx.q.i || 0)), mode = Setelan.pgMode || 'besar', raf = 0, lastKey = '', jedaTimer = null, live = null, lastSend = '';
    const kembali = ev ? '#/acara/' + evId : ctx.q.lagu ? '#/lagu/' + ctx.q.lagu : '#/';
    ctx.el.innerHTML = `<div class="layar-penuh" data-pg>
      <div class="pg-atas"><a class="btn" href="${kembali}" aria-label="Keluar mode panggung">${ic('x')} <span class="sembunyi-hp">Keluar</span></a>
        <div class="t"><b data-judul></b><small data-sub></small></div>
        <span class="status-live" data-live title="Perangkat yang mengikuti"><i></i><span></span></span>
        <span class="seg sembunyi-hp" role="group" aria-label="Tampilan"><button data-mode="besar" aria-pressed="${mode === 'besar'}">Section</button><button data-mode="chart" aria-pressed="${mode === 'chart'}">Chart</button></span>
        <button class="btn kotak sembunyi-pc" data-sisi aria-label="Setlist & mixer">${ic('list-music')}</button>
        <button class="btn kotak sembunyi-hp" data-fs aria-label="Layar penuh">${ic('maximize')}</button></div>
      <div class="pg-isi"><div class="pg-tengah">
          <div class="besar" data-besar><span class="lbl">Bagian aktif</span><div class="sek diam" data-sek>–</div><div class="dots" data-dots></div><div class="bb" data-bb></div><div class="berikut" data-berikut></div><p class="pesan" data-pesan role="status" style="margin:0"></p></div>
          <div class="chart" data-chart hidden style="flex:1"></div>
          <div class="grid-sec" data-secs></div></div>
        <aside class="pg-sisi" data-aside><div><div class="panel-kepala"><span class="label">Setlist</span><span class="mut kecil" data-n></span></div><div class="tumpuk" style="gap:6px" data-setlist></div></div>
          <div><div class="panel-kepala"><span class="label">Mixer cepat</span></div><div class="mini-mix" data-mix></div></div></aside></div>
      <div class="pg-bawah"><button class="btn stop" data-t="main">${ic('play', 'lg')}<span>Main</span><small>Spasi</small></button><button class="btn loop" data-t="loop" aria-pressed="false">${ic('repeat', 'lg')}<span>Loop</span><small>L</small></button><button class="btn" data-t="vamp">${ic('infinity', 'lg')}<span>Vamp</span><small>V</small></button><button class="btn" data-t="lagu">${ic('skip-forward', 'lg')}<span>Lagu berikutnya</span><small>N</small></button></div></div>`;
    const E = await Pemain.siapkan();
    const pg = $('[data-pg]', ctx.el), cvEl = $('[data-chart]', ctx.el), cv = new ChartView(cvEl);
    const pesan = m => { const p = $('[data-pesan]', pg); if (p) p.textContent = m || ''; };
    ctx.on('pesan', pesan);
    ctx.on('memuat', m => { if (m.on && m.teks) pesan(m.teks); });
    if (ev) { live = new Live(evId, 'operator'); live.onjumlah = n => { const l = $('[data-live]', pg); l.classList.toggle('on', n > 0); l.lastChild.textContent = n + ' mengikuti'; }; live.onjumlah(0); }
    else $('[data-live]', pg).hidden = true;

    async function muatItem(i, opsi = {}) {
      if (!items.length) return;
      clearTimeout(jedaTimer); jedaTimer = null;
      idx = Math.max(0, Math.min(items.length - 1, i)); const it = items[idx], s = lagu(it.song_id);
      Pemain.stop();
      history.replaceState(null, '', '#/panggung/' + evId + '?' + (ev ? 'i=' + idx : 'lagu=' + it.song_id));
      $('[data-judul]', pg).textContent = s.title;
      $('[data-sub]', pg).textContent = [ev ? ev.title : 'Lagu', 'Kunci ' + kunciTampil(s, it.transpose || 0), s.bpm ? Math.round(s.bpm) + ' BPM' : '', s.meter || '4/4'].filter(Boolean).join(' · ');
      gambarSetlist();
      try { await Pemain.muat(it.song_id, { mix: it.mix || null, simpan: items[idx + 1] ? [items[idx + 1].song_id] : [] }); pesan(E.song.tracks.length ? '' : 'Tanpa audio: click & aba-aba saja.'); }
      catch (e) { pesan(e.message); toast(e.message, 'bad'); return; }
      gambarSecs(); gambarMix(); setChart(); lastKey = ''; kirimLive(true);
      if (items[idx + 1]) setTimeout(() => Pemain.siapkanLatar(items[idx + 1].song_id), 1500);
      if (opsi.main) Pemain.main();
    }
    function setChart() { const it = items[idx], s = lagu(it.song_id); cv.set({ teks: s.chart || '', sections: E.song.sections, tp: it.transpose || 0, fs: Math.max(28, Setelan.fs + 6), autoscroll: true, kosong: 'Lagu ini belum punya chart.' }); }
    function gambarSetlist() {
      $('[data-n]', pg).textContent = items.length + ' lagu';
      $('[data-setlist]', pg).innerHTML = items.map((x, i) => { const s = lagu(x.song_id); return `<button class="sl-item ${i === idx ? 'aktif' : ''}" data-item="${i}"><span class="no">${String(i + 1).padStart(2, '0')}</span><span class="t"><b>${esc(s.title)}</b><small>${esc(kunciTampil(s, x.transpose || 0))} · ${s.bpm ? Math.round(s.bpm) + ' BPM' : '–'}${x.transition === 'auto' ? ' · lanjut otomatis' : x.transition === 'gap' ? ' · jeda ' + (x.gap_sec || 0) + ' dtk' : ''}</small></span>${i === idx ? '<span class="chip ok">Aktif</span>' : i === idx + 1 ? '<span class="chip">Berikutnya</span>' : ''}</button>`; }).join('');
    }
    function gambarSecs() { $('[data-secs]', pg).innerHTML = E.song.sections.map((x, k) => `<button class="sec" data-sec="${k}">${esc(x.name)}</button>`).join(''); }
    function gambarMix() {
      const r = (k, n, v, m) => `<div class="r"><span title="${esc(n)}" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(n)}</span><input type="range" min="0" max="100" value="${Math.round(v)}" data-v="${k}" aria-label="Volume ${esc(n)}"><button class="ms m" data-m="${k}" aria-pressed="${!!m}" aria-label="Mute ${esc(n)}">M</button><span></span></div>`;
      $('[data-mix]', pg).innerHTML = E.tracks.map((t, k) => r(k, t.name, t.vol * 100, t.mute)).join('') + r('klik', 'Click', Setelan.klik, false) + r('aba', 'Aba-aba', Setelan.aba, false) + r('master', 'Master', Setelan.master, false);
    }
    $('[data-mix]', pg).oninput = e => { const k = e.target.dataset.v; if (k == null) return; const v = +e.target.value; if (k === 'klik' || k === 'aba' || k === 'master') { simpanSetelan({ [k]: v }); Pemain.terapkanSetelan(); } else { E.tracks[+k].vol = v / 100; E.applyMix(); } };
    $('[data-mix]', pg).onclick = e => { const b = e.target.closest('[data-m]'); if (!b) return; const k = b.dataset.m, on = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', on); if (k === 'klik' || k === 'aba' || k === 'master') { const g = k === 'klik' ? E.clickBus : k === 'aba' ? E.cueBus : E.master; g.gain.setTargetAtTime(on ? 0 : Setelan[k] / 100, E.ctx.currentTime, 0.02); } else { E.tracks[+k].mute = on; E.applyMix(); } };

    function laguBerikut() { if (idx < items.length - 1) muatItem(idx + 1); else toast('Ini lagu terakhir di setlist.'); }
    Pemain.kendali = { laguBerikut };
    ctx.on('selesai', sid => {                                         // transisi antarlagu (B9)
      const it = items[idx]; if (!it || sid !== it.song_id || idx >= items.length - 1) { kirimLive(true); return; }
      if (it.transition === 'auto') muatItem(idx + 1, { main: true });
      else if (it.transition === 'gap') { let n = it.gap_sec || 4; muatItem(idx + 1).then(() => { const hit = () => { if (n <= 0) { jedaTimer = null; Pemain.main(); return; } pesan('Lagu berikutnya mulai dalam ' + n + ' dtk… (tekan Main untuk mulai sekarang)'); n--; jedaTimer = setTimeout(hit, 1000); }; hit(); }); }
      else muatItem(idx + 1);
    });

    pg.onclick = async e => {
      const t = e.target.closest('[data-t]');
      if (t) { const a = t.dataset.t; if (a === 'main') { clearTimeout(jedaTimer); jedaTimer = null; await Pemain.main(); } else if (a === 'loop') E.toggleLoop(); else if (a === 'vamp') E.vamp(); else if (a === 'lagu') laguBerikut(); lastKey = ''; kirimLive(true); return; }
      const s = e.target.closest('[data-sec]'); if (s) { E.jumpTo(E.song.sections[+s.dataset.sec].start); lastKey = ''; kirimLive(true); return; }
      const it = e.target.closest('[data-item]'); if (it) { muatItem(+it.dataset.item); $('[data-aside]', pg).classList.remove('buka'); return; }
      const m = e.target.closest('[data-mode]'); if (m) { mode = m.dataset.mode; simpanSetelan({ pgMode: mode }); terapkanMode(); return; }
      if (e.target.closest('[data-sisi]')) $('[data-aside]', pg).classList.toggle('buka');
      if (e.target.closest('[data-fs]')) { try { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen(); } catch (er) { } }
    };
    function terapkanMode() { $$('[data-mode]', pg).forEach(b => b.setAttribute('aria-pressed', b.dataset.mode === mode)); $('[data-besar]', pg).hidden = mode === 'chart'; cvEl.hidden = mode !== 'chart'; lastKey = ''; }
    terapkanMode();

    /** Siaran posisi: tiap awal bar dan setiap ada lompat/loop/stop */
    function kirimLive(paksa) {
      if (!live || !E.song) return;
      const i = E.info(), it = items[idx];
      const m = { song_id: it.song_id, idx, bar: i.bar, playing: i.playing, pre: !!i.pre, startBar: E.startBar || 0, f: i.f || 0, bl: E.song.barLen(i.bar), beats: E.song.beats, nextI: i.nextI, hot: i.hot, lbl: i.lbl, loop: E.loop, tp: it.transpose || 0 };
      const key = [m.song_id, m.bar, m.playing, m.pre, m.nextI, m.hot, m.lbl].join('|');
      if (!paksa && key === lastSend) return; lastSend = key; live.kirim(m);
    }
    const detak = setInterval(() => kirimLive(true), 3000);      // untuk perangkat yang baru bergabung
    function frame() {
      if (ctx.basi()) return; raf = requestAnimationFrame(frame);
      if (!E.song || Pemain.memuat) return;
      const i = E.info(), s = E.song;
      kirimLive(false);
      const key = [i.playing, i.nowI, i.beat, i.lbl, !!E.loop, E.exitReq, i.curI, !!i.pre, Math.floor(i.t)].join('|');
      if (key !== lastKey) {
        lastKey = key;
        const sek = $('[data-sek]', pg), nm = i.cur ? i.cur.name : i.pre ? (i.pre.sub === 'count' ? 'Count-in' : 'A cappella') : (s.sections[i.curI] || s.sections[0]).name;
        sek.textContent = nm; sek.classList.toggle('diam', !i.playing);
        $('[data-dots]', pg).innerHTML = Array.from({ length: s.beats }, (_, k) => `<i class="${i.playing && k <= i.beat ? 'on' : ''}${k === 0 ? ' satu' : ''}"></i>`).join('');
        $('[data-bb]', pg).textContent = (i.cur ? 'Bar ' + (i.bar - i.cur.start + 1) + '/' + i.cur.bars + ' · Beat ' + (i.beat + 1) + '   ' : '') + fmt(i.t) + ' / ' + fmt(i.dur);
        const b = $('[data-berikut]', pg); b.innerHTML = i.lbl ? ic(i.hot ? 'repeat' : 'chevron-right', 'sm') + esc(i.lbl) : ''; b.classList.toggle('hot', !!i.hot);
        const pb = $('[data-t=main]', pg); pb.innerHTML = i.playing ? ic('square', 'lg') + '<span>Stop</span><small>Spasi</small>' : ic('play', 'lg') + '<span>Main</span><small>Spasi</small>';
        $('[data-t=loop]', pg).setAttribute('aria-pressed', !!E.loop);
        $$('[data-sec]', pg).forEach((el, k) => { el.classList.toggle('now', k === i.nowI || (!i.playing && k === i.curI)); el.classList.toggle('loop', !!E.loop && s.sections[k].start === E.loop.start); });
      }
      if (mode === 'chart') cv.update(i);
    }
    ctx.saatLepas(() => { cancelAnimationFrame(raf); clearInterval(detak); clearTimeout(jedaTimer); Pemain.stop(); Pemain.kendali = null; if (live) { live.kirim({ song_id: items[idx] && items[idx].song_id, playing: false, bar: 0, selesai: true }); live.tutup(); } try { if (document.fullscreenElement) document.exitFullscreen(); } catch (e) { } });
    if (!items.length) { $('[data-sek]', pg).textContent = 'Setlist kosong'; $('[data-bb]', pg).innerHTML = `<a class="btn" href="${kembali}">Kembali dan tambah lagu</a>`; return; }
    await muatItem(idx);
    raf = requestAnimationFrame(frame);
  }
};
