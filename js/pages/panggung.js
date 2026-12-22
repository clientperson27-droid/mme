/* Mode panggung (Perform): kartu Bagian · Chord · Bar·Beat · Status, chart besar dengan chord menyala,
   panel setlist (NOW/NEXT, klik = berikutnya, klik dua kali = buka sekarang), mixer vertikal, bilah transport, tombol Panik.
   Chord memakai transpose setlist + transpose & capo pribadi (sama dengan panel "Tampilan di panggung" di Chord & Lirik). */
import { Sesi } from '../core/sesi.js';
import { DB } from '../core/db.js';
import { Pemain } from '../core/pemain.js';
import { Setelan, simpanSetelan } from '../core/setelan.js';
import { ChartView } from '../core/chartview.js';
import { pasangTransport } from '../core/transport.js';
import { kotakMuat } from '../core/muat.js';
import { panHtml, setPanUi } from '../core/pan.js';
import { warnaBagian, nomorBar } from '../core/peta.js';
import { Live } from '../core/live.js';
import { esc, $, $$, uuid } from '../core/util.js';
import { ic } from '../core/ikon.js';
import { toast } from '../core/ui.js';
import { lagu, setlist, kunciTampil, pref } from './bersama.js';
import { nadaAudio, teksGeser } from '../core/nada.js';
import { tempoLagu } from '../core/tempo.js';
import { bukaEq } from './eq.js';

export const Panggung = {
  id: 'panggung', nav: 'acara', penuh: true,
  async render(ctx) {
    const evId = ctx.param[0], ev = evId !== '-' ? DB.get('events', evId) : null;
    if (!Sesi.boleh('panggung')) { ctx.el.innerHTML = `<div class="layar-penuh"><div class="pg-atas"><a class="btn" href="#/">${ic('x')} Keluar</a></div><div class="kosong"><b>Mode panggung khusus Operator, MD, dan Admin.</b>Anggota bisa membuka <a href="#/ikut/${esc(evId)}">Ikuti chart</a>.</div><div></div></div>`; return; }
    let items = ev ? setlist(evId).filter(x => lagu(x.song_id)) : (ctx.q.lagu && lagu(ctx.q.lagu) ? [{ id: '-', song_id: ctx.q.lagu, transpose: 0, transition: 'stop' }] : []);
    let idx = Math.max(0, Math.min(items.length - 1, +ctx.q.i || 0)), antre = null, raf = 0, lastKey = '', jedaTimer = null, live = null, lastSend = '', fs = Math.max(26, Setelan.fs + 6);
    const dimainkan = new Set(); let km = null;
    const kembali = ev ? '#/acara/' + evId : ctx.q.lagu ? '#/lagu/' + ctx.q.lagu : '#/';
    const sisiAwal = Setelan.pgSisi || (innerWidth >= 1100 ? 'setlist' : '');
    ctx.el.innerHTML = `<div class="layar-penuh pg2" data-pg>
      <div class="pg-atas"><a class="btn" href="${kembali}" aria-label="Keluar mode panggung">${ic('x')}<span class="sembunyi-hp"> Keluar</span></a>
        <div class="t"><b data-judul></b><small data-sub></small></div>
        <span class="status-live" data-live title="Perangkat yang mengikuti"><i></i><span></span></span>
        <span class="btn-grup sl-nav"><button class="btn kotak" data-pindah="-1" aria-label="Lagu sebelumnya">${ic('chevron-left')}</button><span class="sl-lbl sembunyi-hp">Setlist</span><button class="btn kotak" data-pindah="1" aria-label="Lagu berikutnya (N)">${ic('chevron-right')}</button></span>
        <button class="btn kotak" data-sisi="mixer" aria-pressed="${sisiAwal === 'mixer'}" aria-label="Mixer" title="Mixer">${ic('sliders-vertical')}</button>
        <button class="btn kotak" data-sisi="setlist" aria-pressed="${sisiAwal === 'setlist'}" aria-label="Setlist" title="Setlist">${ic('list-music')}</button>
        <button class="btn kotak sembunyi-hp" data-fs aria-label="Layar penuh">${ic('maximize')}</button>
        <button class="btn panik" data-panik title="Hentikan semua bunyi sekarang">${ic('octagon-x')}<span class="sembunyi-hp"> Panik</span></button></div>
      <div class="pg-kartu">
        <div class="kartu-pg" data-kbag><span class="lbl">Bagian</span><b class="nilai" data-bag>–</b><small data-bagsub></small></div>
        <div class="kartu-pg"><span class="lbl">Chord</span><b class="nilai"><span data-ch>–</span><small class="nx" data-chnx></small></b><small data-chsub></small></div>
        <div class="kartu-pg"><span class="lbl">Bar · Beat</span><b class="nilai num" data-bb>–</b><span class="dots" data-dots></span></div>
        <div class="kartu-pg sembunyi-hp"><span class="lbl">Status</span><b class="sedang" data-st>Siap</b><small data-stsub></small></div></div>
      <div class="pg-badan">
        <section class="pg-chart"><div class="pg-chart-alat"><button class="btn kecil tg-btn" data-lampu aria-pressed="${Setelan.lampuChord !== false}">Chord light</button><span class="tp" role="group" aria-label="Ukuran huruf"><button class="btn kotak kecil" data-fsz="-2" aria-label="Perkecil huruf">A−</button><button class="btn kotak kecil" data-fsz="2" aria-label="Perbesar huruf">A+</button></span>
          <span class="tp" role="group" aria-label="Transpose chord"><button class="btn kotak kecil" data-tpz="-1" aria-label="Turunkan chord setengah nada" title="Turunkan chord ½ nada">−</button><b class="kunci-pg num" data-kunci title="Kunci chord yang tampil">–</b><button class="btn kotak kecil" data-tpz="1" aria-label="Naikkan chord setengah nada" title="Naikkan chord ½ nada">+</button></span>
          <label class="capo-pg">Capo <select class="in" data-capo aria-label="Capo">${[0, 1, 2, 3, 4, 5, 6, 7].map(n => `<option>${n}</option>`).join('')}</select></label>
          <p class="pesan" data-pesan role="status"></p></div>
          <div class="chart pg-chartview" data-chart></div></section>
        <aside class="pg-panel" data-panel="mixer" ${sisiAwal === 'mixer' ? '' : 'hidden'}><div class="panel-kepala"><span class="label">Mixer</span><button class="btn hantu kotak kecil" data-tutupsisi aria-label="Tutup mixer">${ic('x', 'sm')}</button></div><div class="mixer pg-mixer" data-mix></div></aside>
        <aside class="pg-panel" data-panel="setlist" ${sisiAwal === 'setlist' ? '' : 'hidden'}><div class="panel-kepala"><span class="label">Setlist <span class="mut" data-n></span></span><button class="btn hantu kotak kecil" data-tutupsisi aria-label="Tutup setlist">${ic('x', 'sm')}</button></div>
          <p class="mut kecil" style="margin:0 0 6px">Klik = main berikutnya · Klik dua kali = buka sekarang</p><div class="tumpuk" style="gap:6px" data-setlist></div></aside></div>
      <div data-transport></div></div>`;
    const E = await Pemain.siapkan();
    const pg = $('[data-pg]', ctx.el), cv = new ChartView($('[data-chart]', pg)); cv.lampu = Setelan.lampuChord !== false;
    const pesan = m => { const p = $('[data-pesan]', pg); if (p) p.textContent = m || ''; };
    ctx.on('pesan', pesan);
    ctx.on('tempo', () => { lastKey = ''; if (items.length && !Pemain.memuat) tulisSub(); });
    const tp = pasangTransport($('[data-transport]', pg), { saatUbah: () => { lastKey = ''; kirimLive(true); } });
    if (ev) { live = new Live(evId, 'operator'); live.onjumlah = n => { const l = $('[data-live]', pg); l.classList.toggle('on', n > 0); l.lastChild.textContent = n + ' mengikuti'; }; live.onjumlah(0); }
    else $('[data-live]', pg).hidden = true;

    async function muatItem(i, opsi = {}) {
      if (!items.length) return;
      clearTimeout(jedaTimer); jedaTimer = null;
      idx = Math.max(0, Math.min(items.length - 1, i)); const it = items[idx], s = lagu(it.song_id);
      if (antre === idx) antre = null;
      Pemain.stop();
      history.replaceState(null, '', '#/panggung/' + evId + '?' + (ev ? 'i=' + idx : 'lagu=' + it.song_id));
      $('[data-judul]', pg).textContent = s.title + (s.artist ? ' — ' + s.artist : '');
      tulisSub();
      gambarSetlist();
      if (km) km.tutup(); const kmIni = km = kotakMuat($('.pg-chart', pg), it.song_id, 'Menyiapkan ' + s.title);
      try { await Pemain.muat(it.song_id, { mix: it.mix || null, nada: tpAudio(it), tempo: tempoLagu(s), simpan: items[idx + 1] ? [items[idx + 1].song_id] : [] }); pesan(E.song.tracks.length ? '' : 'Tanpa audio: click & aba-aba saja.'); }
      catch (e) { if (e.batal) return; pesan(e.message); toast(e.message, 'bad'); return; }
      finally { kmIni.tutup(); }
      if (ctx.basi()) return;
      tulisSub(); tp.gambarPeta(E.song); gambarMix(); setChart(); lastKey = ''; kirimLive(true);
      if (items[idx + 1]) setTimeout(() => Pemain.siapkanLatar(items[idx + 1].song_id, tpAudio(items[idx + 1])), 1500);
      if (opsi.main) Pemain.main();
    }
    /** Transpose total = transpose lagu di setlist acara + transpose pribadi (Chord & Lirik / di sini). Capo & tampilan pribadi. */
    const tpAudio = x => nadaAudio(lagu(x.song_id), x.transpose);                        // nada audio = nada lagu + transpose setlist
    const tpTotal = x => tpAudio(x) + (+(pref(x.song_id) || {}).transpose || 0);       // chord = nada audio + transpose pribadi
    function tulisSub() {
      const it = items[idx], s = lagu(it.song_id), n = tpTotal(it), na = tpAudio(it), p = pref(it.song_id) || {};
      const adaAudio = !!(s.duration || (E.song && E.song.tracks.length)), kAudio = s.song_key && window.mmeTpKey ? window.mmeTpKey(s.song_key, na) : teksGeser(na);
      const audio = adaAudio && n !== na ? ' (chord pribadi; audio di ' + kAudio + ')' : '';
      $('[data-sub]', pg).textContent = [ev ? 'Lagu ' + (idx + 1) + ' dari ' + items.length : 'Lagu', 'Kunci ' + kunciTampil(s, n) + audio, +p.capo ? 'Capo ' + p.capo : '', s.bpm ? Math.round(s.bpm * Pemain.tempo() / 100) + ' BPM' + (Pemain.tempo() !== 100 ? ' (tempo ' + Pemain.tempo() + '%)' : '') : '', s.meter || '4/4'].filter(Boolean).join(' · ');
      const k = $('[data-kunci]', pg); if (k) k.textContent = s.song_key ? (window.mmeTpKey ? window.mmeTpKey(s.song_key, n) : s.song_key) : (n > 0 ? '+' + n : String(n));
      const c = $('[data-capo]', pg); if (c) c.value = String(+p.capo || 0);
    }
    function setChart() { const it = items[idx], s = lagu(it.song_id), p = pref(it.song_id) || {}; cv.set({ teks: s.chart || '', sections: E.song.sections, ketuk: E.song.ketukBar, beats: E.song.beats, tp: tpTotal(it), capo: +p.capo || 0, view: p.view || Setelan.tampil || 'semua', fs, autoscroll: true, kosong: 'Lagu ini belum punya chart. Isi di halaman lagu → Chord & Lirik.' }); }
    async function simpanPref(songId, ubah) {
      const p0 = pref(songId);
      await DB.simpan('user_song_prefs', Object.assign({ id: p0 ? p0.id : uuid(), team_id: Sesi.tim, email: Sesi.email, song_id: songId, transpose: 0, capo: 0, font: 0, view: 'semua', notes: '' }, p0 || {}, ubah));
    }
    function gambarSetlist() {
      $('[data-n]', pg).textContent = '· ' + items.length + ' lagu';
      $('[data-setlist]', pg).innerHTML = items.map((x, i) => { const s = lagu(x.song_id); return `<button class="sl-item ${i === idx ? 'aktif' : ''} ${i === antre ? 'antre' : ''}" data-item="${i}"><span class="no">${dimainkan.has(i) && i !== idx ? ic('check', 'sm') : String(i + 1).padStart(2, '0')}</span><span class="t"><b>${esc(s.title)}</b><small>${esc(kunciTampil(s, tpTotal(x)))} · ${s.bpm ? Math.round(s.bpm) + ' BPM' : '–'}${x.transition === 'auto' ? ' · lanjut otomatis' : x.transition === 'gap' ? ' · jeda ' + (x.gap_sec || 0) + ' dtk' : ''}</small></span>${i === idx ? '<span class="chip ok">NOW</span>' : i === (antre != null ? antre : idx + 1) ? '<span class="chip warn-chip">NEXT</span>' : ''}</button>`; }).join('');
    }
    function gambarMix() {
      const stereo = Setelan.mode === 'stereo';
      const panEl = (k, v, nama) => stereo && v != null ? `<div class="pan-st">${panHtml('pv', k, v, nama)}</div>` : '';
      const strip = (k, nama, warna, vol, out, mute, solo, kelas, pan) => `<div class="strip ${kelas || ''}" style="--c:${warna}" data-s="${k}"><div class="nm" title="${esc(nama)}">${esc(nama)}</div>
        ${out != null ? `<button class="btn kecil" data-ear="${k}" aria-pressed="${out === 'In-ear'}" style="min-height:30px;padding:0 8px;font-size:12px">In-ear</button>` : `<span class="rt">${kelas === 'master' ? 'Semua' : 'In-ear'}</span>`}
        <div style="display:flex;gap:4px"><button class="ms m" data-m="${k}" aria-pressed="${!!mute}" aria-label="Mute ${esc(nama)}">M</button>${solo != null ? `<button class="ms s" data-so="${k}" aria-pressed="${!!solo}" aria-label="Solo ${esc(nama)}">S</button>` : ''}</div>
        ${solo != null ? `<button class="ms eq" data-eq="${k}" aria-pressed="${!!E.tracks[k].eq}" aria-label="EQ ${esc(nama)}">EQ</button>` : kelas === 'master' ? `<button class="ms lim" data-lim aria-pressed="${Setelan.limiter !== false}" title="Limiter: menahan puncak suara agar tidak pecah di PA">LIM</button>` : ''}
        <div class="fader"><input class="vr" type="range" min="0" max="100" value="${Math.round(vol)}" data-v="${k}" aria-label="Volume ${esc(nama)}"><div class="meter"><i data-mt="${k}"></i></div></div><span class="db" data-db="${k}">${Math.round(vol)}</span>${panEl(k, pan, nama)}</div>`;
      $('[data-mix]', pg).innerHTML = E.tracks.map((t, k) => strip(k, t.name, t.color || '#7D8693', t.vol * 100, t.output || 'PA', t.mute, t.solo, '', (t.pan || 0) * 100)).join('')
        + strip('klik', 'Click', 'var(--t-click)', Setelan.klik, null, Setelan.klikOn === false, null, 'ear', +Setelan.panKlik || 0) + strip('aba', 'Aba-aba', 'var(--t-click)', Setelan.aba, null, !Setelan.cues, null, 'ear', +Setelan.panAba || 0) + strip('master', 'Master', 'var(--ink)', Setelan.master, null, false, null, 'master');
    }
    const mix = $('[data-mix]', pg);
    const aturPan = (k, v) => {
      setPanUi(mix, 'pv', k, v);
      if (k === 'klik' || k === 'aba') { simpanSetelan({ [k === 'klik' ? 'panKlik' : 'panAba']: v }); Pemain.terapkanSetelan(); } else E.setPan(+k, v / 100);
    };
    mix.ondblclick = e => { const p = e.target.closest('[data-pv]'); if (p) aturPan(p.dataset.pv, 0); };
    mix.oninput = e => { if (e.target.dataset.pv != null) return aturPan(e.target.dataset.pv, Math.round(+e.target.value)); const k = e.target.dataset.v; if (k == null) return; const v = +e.target.value; $(`[data-db="${k}"]`, mix).textContent = v; if (k === 'klik' || k === 'aba' || k === 'master') { simpanSetelan({ [k]: v }); Pemain.terapkanSetelan(); } else { E.tracks[+k].vol = v / 100; E.applyMix(); } };
    mix.onclick = e => {
      const p0 = e.target.closest('[data-pan0]'); if (p0) return aturPan(p0.dataset.pan0, 0);
      const lm = e.target.closest('[data-lim]'); if (lm) { const on = Setelan.limiter === false; simpanSetelan({ limiter: on }); Pemain.terapkanSetelan(); lm.setAttribute('aria-pressed', on); return; }
      const eq = e.target.closest('[data-eq]');
      if (eq) {
        const k = +eq.dataset.eq, t = E.tracks[k], sid = items[idx].song_id, boleh = Sesi.boleh('konten');
        bukaEq({ E, k, ket: 'Langsung terdengar. Berlaku sampai lagu diganti' + (boleh ? ', kecuali disimpan ke lagu.' : '. Admin/MD bisa menyimpannya di halaman lagu.'), kaki: boleh ? '<button class="btn" type="button" data-simpaneq>Simpan ke lagu</button>' : '',
          saatUbah: v => eq.setAttribute('aria-pressed', !!v),
          saatKaki: async (ev, v, tutup) => { if (!ev.target.closest('[data-simpaneq]')) return; const m = Object.assign({}, lagu(sid).mix || {}); m[t.id] = Object.assign({}, m[t.id] || {}, { eq: v || undefined }); await DB.simpan('songs', { id: sid, mix: m }); toast('EQ ' + t.name + ' disimpan ke lagu.', 'ok'); tutup(); } });
        return;
      }
      const ear = e.target.closest('[data-ear]'); if (ear) { const k = +ear.dataset.ear, on = E.tracks[k].output !== 'In-ear'; E.setOutput(k, on ? 'In-ear' : 'PA'); ear.setAttribute('aria-pressed', on); return; }
      const b = e.target.closest('[data-m],[data-so]'); if (!b) return; const k = b.dataset.m || b.dataset.so, on = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', on);
      if (k === 'klik') { simpanSetelan({ klikOn: !on }); Pemain.terapkanSetelan(); } else if (k === 'aba') { simpanSetelan({ cues: !on }); Pemain.terapkanSetelan(); }
      else if (k === 'master') E.master.gain.setTargetAtTime(on ? 0 : Setelan.master / 100, E.ctx.currentTime, 0.02);
      else { const t = E.tracks[+k]; if (b.dataset.m != null) t.mute = on; else t.solo = on; E.applyMix(); }
    };
    const mv = {};
    function meter() {
      const set = (k, v) => { const el = mix.querySelector(`[data-mt="${k}"]`); if (!el) return; const s = Math.min(1, v); mv[k] = Math.max(s, (mv[k] || 0) * 0.9); el.style.transform = 'scaleY(' + mv[k].toFixed(3) + ')'; el.classList.toggle('clip', v >= 0.99); };
      E.tracks.forEach((t, k) => set(k, Pemain.puncak(t.a))); set('klik', Pemain.puncak(E.aClick)); set('aba', Pemain.puncak(E.aCue)); set('master', Math.max(Pemain.puncak(E.aPa), Pemain.puncak(E.aEar)));
    }

    function laguBerikut() { const n = antre != null ? antre : idx + 1; if (n < items.length) { dimainkan.add(idx); muatItem(n); } else toast('Ini lagu terakhir di setlist.'); }
    Pemain.kendali = { laguBerikut };
    ctx.on('selesai', sid => {                                         // transisi antarlagu
      const it = items[idx]; if (!it || sid !== it.song_id) { kirimLive(true); return; }
      dimainkan.add(idx); const n = antre != null ? antre : idx + 1;
      if (n >= items.length) { gambarSetlist(); kirimLive(true); return; }
      if (it.transition === 'auto') muatItem(n, { main: true });
      else if (it.transition === 'gap') { let c = it.gap_sec || 4; muatItem(n).then(() => { const hit = () => { if (c <= 0) { jedaTimer = null; Pemain.main(); return; } pesan('Lagu berikutnya mulai dalam ' + c + ' dtk… (tekan Main untuk mulai sekarang)'); c--; jedaTimer = setTimeout(hit, 1000); }; hit(); }); }
      else muatItem(n);
    });
    let tunda = 0;
    pg.addEventListener('click', async e => {
      const it = e.target.closest('[data-item]');
      if (it) { const i = +it.dataset.item; clearTimeout(tunda); tunda = setTimeout(() => { if (i === idx) return; if (!E.playing) { dimainkan.add(idx); muatItem(i); } else { antre = antre === i ? null : i; gambarSetlist(); toast(antre === i ? '"' + lagu(items[i].song_id).title + '" dimainkan berikutnya.' : 'Antrean dibatalkan.'); } }, 230); return; }
      const pd = e.target.closest('[data-pindah]'); if (pd) { const n = idx + +pd.dataset.pindah; if (n >= 0 && n < items.length) { dimainkan.add(idx); muatItem(n); } return; }
      const sd = e.target.closest('[data-sisi]'); if (sd) { const k = sd.dataset.sisi, buka = sd.getAttribute('aria-pressed') !== 'true'; aturSisi(buka ? k : ''); return; }
      if (e.target.closest('[data-tutupsisi]')) return aturSisi('');
      if (e.target.closest('[data-fs]')) { try { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen(); } catch (er) { } return; }
      if (e.target.closest('[data-panik]')) { clearTimeout(jedaTimer); jedaTimer = null; Pemain.stop(); try { E.master.gain.cancelScheduledValues(E.ctx.currentTime); E.master.gain.setValueAtTime(0, E.ctx.currentTime); E.master.gain.setTargetAtTime(Setelan.master / 100, E.ctx.currentTime + 0.4, 0.05); } catch (er) { } lastKey = ''; kirimLive(true); toast('Semua bunyi dihentikan.'); return; }
      const l = e.target.closest('[data-lampu]'); if (l) { const on = l.getAttribute('aria-pressed') !== 'true'; l.setAttribute('aria-pressed', on); simpanSetelan({ lampuChord: on }); cv.lampu = on; cv.last = {}; return; }
      const z = e.target.closest('[data-fsz]'); if (z) { fs = Math.max(18, Math.min(72, fs + +z.dataset.fsz)); cv.tampil(null, fs); return; }
      const t = e.target.closest('[data-tpz]');
      if (t && items.length) {
        const it = items[idx], s = lagu(it.song_id), p = pref(it.song_id) || {}, n = Math.max(-11, Math.min(11, (+p.transpose || 0) + +t.dataset.tpz));
        await simpanPref(it.song_id, { transpose: n }); setChart(); tulisSub(); gambarSetlist();
        if (n && E.song && E.song.tracks.length && !Panggung._infoTp) { Panggung._infoTp = true; toast('Ini hanya mengubah chord di layar Anda; audio tidak ikut. Untuk mengubah nada lagu (audio + chord), pakai "Nada lagu" di langkah Lagu & Track. Untuk gitar, pakai Capo.'); }
        return;
      }
    });
    pg.addEventListener('change', async e => {
      const c = e.target.closest('[data-capo]'); if (!c || !items.length) return;
      await simpanPref(items[idx].song_id, { capo: +c.value || 0 }); setChart(); tulisSub();
    });
    pg.addEventListener('dblclick', e => { const it = e.target.closest('[data-item]'); if (it) { clearTimeout(tunda); const i = +it.dataset.item; dimainkan.add(idx); muatItem(i); } });
    function aturSisi(k) { simpanSetelan({ pgSisi: k }); $$('[data-sisi]', pg).forEach(b => b.setAttribute('aria-pressed', b.dataset.sisi === k)); $$('[data-panel]', pg).forEach(p => { p.hidden = p.dataset.panel !== k; }); pg.classList.toggle('ada-sisi', !!k); }
    aturSisi(sisiAwal);

    /** Siaran posisi: tiap awal bar dan setiap ada lompat/loop/stop */
    function kirimLive(paksa) {
      if (!live || !E.song) return;
      const i = E.info(), it = items[idx];
      const m = { song_id: it.song_id, idx, bar: i.bar, playing: i.playing, pre: !!i.pre, startBar: E.startBar || 0, f: i.f || 0, bl: E.song.barLen(i.bar) / E.rate, beats: i.cur ? E.song.ketukBar(i.bar) : E.song.beats, nextI: i.nextI, hot: i.hot, lbl: i.lbl, loop: E.loop, tp: it.transpose || 0 };
      const key = [m.song_id, m.bar, m.playing, m.pre, m.nextI, m.hot, m.lbl].join('|');
      if (!paksa && key === lastSend) return; lastSend = key; live.kirim(m);
    }
    const detak = setInterval(() => kirimLive(true), 3000);
    function frame() {
      if (ctx.basi()) return; raf = requestAnimationFrame(frame);
      if (!E.song || Pemain.memuat) return;
      const i = E.info(), s = E.song;
      kirimLive(false); tp.update(i); cv.update(i);
      if (!$('[data-panel="mixer"]', pg).hidden) meter();
      const ck = cv.chordKini(i);
      const key = [i.playing, i.nowI, i.beat, i.lbl, !!E.loop, E.exitReq, i.curI, !!i.pre, i.bar, ck.kini, ck.berikut].join('|');
      if (key === lastKey) return; lastKey = key;
      const sec = i.cur || (i.pre ? null : s.sections[i.curI] || s.sections[0]), nm = i.cur ? i.cur.name : i.pre ? (i.pre.sub === 'count' ? 'Count-in' : 'A cappella') : sec.name;
      $('[data-bag]', pg).textContent = nm; $('[data-kbag]', pg).style.setProperty('--c', sec ? warnaBagian(sec.name) : 'var(--warn)');
      $('[data-bagsub]', pg).textContent = i.lbl ? i.lbl.replace(/^Next: /, 'Berikutnya ').replace(/ bars? left$/, ' bar lagi').replace(/ left$/, ' lagi') : (i.playing ? '' : 'Tekan Main (Spasi)');
      $('[data-ch]', pg).textContent = ck.kini || '–'; $('[data-chnx]', pg).textContent = ck.berikut ? '→ ' + ck.berikut : '';
      $('[data-chsub]', pg).textContent = cv.chart ? (cv.sinkron ? '' : 'Nama bagian chart belum cocok') : 'Belum ada chart';
      const pre = s.pre || 0;
      $('[data-bb]', pg).textContent = i.pre ? '−' + (+Setelan.countIn || 1) + '.' + (i.beat + 1) : i.cur ? nomorBar(i.bar, pre) + '.' + (Math.max(0, i.beat) + 1) : nomorBar(sec ? sec.start : 0, pre) + '.1';
      $('[data-dots]', pg).innerHTML = Array.from({ length: i.cur ? s.ketukBar(i.bar) : s.beats }, (_, k) => `<i class="${i.playing && k <= i.beat ? 'on' : ''}${k === 0 ? ' satu' : ''}"></i>`).join('');
      $('[data-st]', pg).textContent = E.loop ? (E.exitReq ? 'Keluar loop' : 'Loop · ' + (E.secOf(E.loop.start) || {}).name) : i.playing ? 'Main' : 'Siap';
      $('[data-st]', pg).classList.toggle('loop', !!E.loop);
      $('[data-stsub]', pg).textContent = ['Click ' + (Setelan.klikOn === false ? 'mati' : 'nyala'), 'Aba-aba ' + (Setelan.cues ? 'nyala' : 'mati'), Setelan.mode === 'split' ? 'Split' : 'Stereo', Pemain.tempo() !== 100 ? 'Tempo ' + Pemain.tempo() + '%' : ''].filter(Boolean).join(' · ');
    }
    ctx.saatLepas(() => { if (km) km.tutup(); cancelAnimationFrame(raf); clearInterval(detak); clearTimeout(jedaTimer); Pemain.stop(); Pemain.kendali = null; Pemain.lepasTempo(); if (live) { live.kirim({ song_id: items[idx] && items[idx].song_id, playing: false, bar: 0, selesai: true }); live.tutup(); } try { if (document.fullscreenElement) document.exitFullscreen(); } catch (e) { } });
    if (!items.length) { $('[data-bag]', pg).textContent = 'Setlist kosong'; $('[data-bagsub]', pg).innerHTML = `<a href="${kembali}">Kembali dan tambah lagu</a>`; return; }
    ctx.pasang();
    await muatItem(idx);
    if (ctx.basi()) return;
    raf = requestAnimationFrame(frame);
  }
};
