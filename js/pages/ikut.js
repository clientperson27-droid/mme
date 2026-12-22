/* Chart pemusik (C1, C4, E4): ikuti posisi operator; tanpa sinyal, pilih lagu sendiri. */
import { Sesi } from '../core/sesi.js';
import { DB } from '../core/db.js';
import { Setelan, simpanSetelan } from '../core/setelan.js';
import { ChartView } from '../core/chartview.js';
import { Live } from '../core/live.js';
import { modelLagu } from '../core/pemain.js';
import { esc, uuid, $, $$ } from '../core/util.js';
import { ic } from '../core/ikon.js';
import { dialog } from '../core/ui.js';
import { lagu, setlist, pref } from './bersama.js';
import { nadaAudio } from '../core/nada.js';

export const Ikut = {
  id: 'ikut', nav: 'acara', penuh: true,
  render(ctx) {
    const evId = ctx.param[0], ev = DB.get('events', evId);
    if (!ev) { ctx.el.innerHTML = `<div class="layar-penuh"><div class="pg-atas"><a class="btn" href="#/acara">${ic('x')} Keluar</a></div><div class="kosong"><b>Acara tidak ditemukan.</b></div><div></div></div>`; return; }
    let items = setlist(evId).filter(x => lagu(x.song_id)), songId = items[0] ? items[0].song_id : null, model = null, m = null, raf = 0, wake = null, tpSetlist = items[0] ? items[0].transpose || 0 : 0;
    ctx.el.innerHTML = `<div class="layar-penuh" style="grid-template-rows:auto auto minmax(0,1fr)" data-ik>
      <div class="pg-atas"><a class="btn kotak" href="#/acara/${evId}" aria-label="Keluar">${ic('x')}</a>
        <div class="t"><b data-judul>–</b><small><span class="status-live" data-live><i></i><span>Menunggu operator…</span></span></small></div>
        <button class="btn kecil" data-pilih>${ic('list-music', 'sm')} <span class="sembunyi-hp">Pilih lagu</span></button></div>
      <div class="chart-alat" style="padding:8px 12px;margin:0;background:var(--transport);border-bottom:1px solid var(--line-soft);overflow-x:auto;flex-wrap:nowrap">
        <span class="seg" role="group" aria-label="Tampilan">${[['semua', 'Semua'], ['chord', 'Chord saja'], ['lirik', 'Lirik saja']].map(([k, t]) => `<button data-view="${k}" aria-pressed="${k === Setelan.tampil}">${t}</button>`).join('')}</span>
        <button class="btn kecil" data-as aria-pressed="${!!Setelan.autoscroll}">Auto-scroll</button>
        <button class="btn kecil" data-lampu aria-pressed="${Setelan.lampuChord !== false}" title="Chord yang sedang berbunyi menyala">Chord light</button>
        <span class="tp" role="group" aria-label="Transpose pribadi"><button class="btn kotak kecil" data-tp="-1" aria-label="Turunkan setengah nada">${ic('minus', 'sm')}</button><output data-key class="num" style="min-width:76px">–</output><button class="btn kotak kecil" data-tp="1" aria-label="Naikkan setengah nada">${ic('plus', 'sm')}</button></span>
        <span class="tp" role="group" aria-label="Ukuran huruf"><button class="btn kotak kecil" data-fs="-2" aria-label="Perkecil huruf">A−</button><button class="btn kotak kecil" data-fs="2" aria-label="Perbesar huruf">A+</button></span></div>
      <div class="chart" data-chart style="border:0;border-radius:0"></div></div>`;
    const ik = $('[data-ik]', ctx.el), cv = new ChartView($('[data-chart]', ik)); cv.lampu = Setelan.lampuChord !== false;
    const live = new Live(evId, 'ikut');
    live.onpos = msg => {
      if (msg.selesai) { m = null; status('Operator keluar dari mode panggung', false); return; }
      m = msg;
      if (msg.song_id !== songId && lagu(msg.song_id)) { songId = msg.song_id; tpSetlist = msg.tp || 0; muatLagu(); }
      status(msg.playing ? 'Mengikuti operator' : 'Terhubung · operator berhenti', true);
    };
    function status(t, on) { const l = $('[data-live]', ik); l.classList.toggle('on', !!on); l.lastChild.textContent = t; }
    function muatLagu() {
      const s = lagu(songId); if (!s) return;
      model = modelLagu(s, []);
      const p = pref(songId) || {}, tp = nadaAudio(s, tpSetlist) + (+p.transpose || 0);     // nada lagu + setlist + pribadi
      $('[data-judul]', ik).textContent = s.title;
      $('[data-key]', ik).textContent = s.song_key ? 'Kunci ' + window.mmeTpKey(s.song_key, tp) : (tp ? (tp > 0 ? '+' : '') + tp : 'Kunci –');
      cv.set({ teks: s.chart || '', sections: model.sections, ketuk: model.ketukBar, beats: model.beats, tp, capo: +p.capo || 0, view: Setelan.tampil, fs: +p.font || Setelan.fs, kosong: 'Lagu ini belum punya chart.' });
    }
    /** Hitung posisi sendiri dari pesan terakhir + beat map lagu (tampilan tetap mulus di antara pesan) */
    function infoDariLive() {
      if (!m || !model || m.song_id !== songId) return null;
      const S = model.sections, secOf = b => S.find(x => b >= x.start && b < x.end) || S[S.length - 1];
      if (!m.playing) { const c = secOf(Math.min(m.bar || 0, model.total - 1)); return { cur: null, nowI: -1, curI: S.indexOf(c), nextI: -1, hot: false, lbl: '', bar: m.bar, f: 0 }; }
      if (m.pre) { const c = secOf(m.startBar || 0); return { cur: null, nowI: -1, curI: -1, pre: true, nextI: S.indexOf(c), hot: false, lbl: m.lbl, bar: 0, f: 0 }; }
      let bar = m.bar, f = m.f + (performance.now() - m.tiba) / 1000 / (m.bl || model.barLen(bar));
      if (f >= 1 && bar + 1 < model.total && !m.loop && !m.hot) { bar++; f -= 1; }       // maks 1 bar ke depan; pesan berikutnya mengoreksi
      f = Math.min(f, 0.999);
      const cur = secOf(bar);
      return { cur, nowI: S.indexOf(cur), curI: -1, nextI: m.nextI, hot: m.hot, lbl: m.lbl, bar, f };
    }
    function frame() {
      if (ctx.basi()) return; raf = requestAnimationFrame(frame);
      if (m && performance.now() - m.tiba > 9000 && m.playing) { m = null; status('Sinyal operator hilang · gulir manual', false); }
      const i = infoDariLive(); if (i) cv.update(i);
    }
    ik.onclick = async e => {
      const v = e.target.closest('[data-view]'); if (v) { simpanSetelan({ tampil: v.dataset.view }); $$('[data-view]', ik).forEach(x => x.setAttribute('aria-pressed', x === v)); cv.tampil(v.dataset.view); }
      if (e.target.closest('[data-lampu]')) { const on = Setelan.lampuChord === false; simpanSetelan({ lampuChord: on }); cv.lampu = on; cv.last = {}; e.target.closest('[data-lampu]').setAttribute('aria-pressed', on); }
      if (e.target.closest('[data-as]')) { simpanSetelan({ autoscroll: !Setelan.autoscroll }); e.target.closest('[data-as]').setAttribute('aria-pressed', Setelan.autoscroll); }
      const f = e.target.closest('[data-fs]'); if (f && songId) { const n = Math.max(14, Math.min(64, (+(pref(songId) || {}).font || Setelan.fs) + +f.dataset.fs)); simpanSetelan({ fs: n }); await simpanPref({ font: n }); cv.tampil(null, n); }
      const t = e.target.closest('[data-tp]'); if (t && songId) { const p = pref(songId) || {}; await simpanPref({ transpose: Math.max(-11, Math.min(11, (+p.transpose || 0) + +t.dataset.tp)) }); muatLagu(); }
      if (e.target.closest('[data-pilih]')) pilih();
    };
    async function simpanPref(ubah) { const p0 = pref(songId); await DB.simpan('user_song_prefs', Object.assign({ id: p0 ? p0.id : uuid(), team_id: Sesi.tim, email: Sesi.email, song_id: songId, transpose: 0, capo: 0, font: 0, view: 'semua', notes: '' }, p0 || {}, ubah)); }
    function pilih() {
      const d = dialog({ judul: 'Pilih lagu', lebar: 460, isi: `<p class="mut kecil">Saat operator memutar lagu, chart pindah otomatis.</p><div class="tumpuk" style="gap:6px">${items.map((x, i) => `<button class="sl-item ${x.song_id === songId ? 'aktif' : ''}" data-i="${i}"><span class="no">${String(i + 1).padStart(2, '0')}</span><span class="t"><b>${esc(lagu(x.song_id).title)}</b><small>${esc(lagu(x.song_id).song_key || '–')}</small></span></button>`).join('')}</div>` });
      d.el.onclick = e => { const b = e.target.closest('[data-i]'); if (!b) return; const x = items[+b.dataset.i]; songId = x.song_id; tpSetlist = x.transpose || 0; m = null; muatLagu(); d.tutup(); };
    }
    (async () => { try { wake = await navigator.wakeLock.request('screen'); } catch (e) { } })();   // layar tetap menyala (B11)
    ctx.saatLepas(() => { cancelAnimationFrame(raf); live.tutup(); try { wake && wake.release(); } catch (e) { } });
    if (!items.length) { cv.el.innerHTML = '<div class="kosong"><b>Setlist masih kosong.</b></div>'; return; }
    muatLagu(); raf = requestAnimationFrame(frame);
    ctx.onData(() => { items = setlist(evId).filter(x => lagu(x.song_id)); muatLagu(); }, 800);
  }
};
