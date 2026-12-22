/* Bilah transport bawah (dipakai halaman lagu & mode panggung):
   peta bagian berwarna menurut waktu + playhead, tombol main/lompat/loop/vamp, Click, Count-in, Aba-aba, waktu & bar·beat. */
import { Pemain } from './pemain.js';
import { Setelan, simpanSetelan } from './setelan.js';
import { warnaBagian, nomorBar } from './peta.js';
import { TEMPO_MIN, TEMPO_MAKS } from './tempo.js';
import { esc, $, $$ } from './util.js';
import { ic } from './ikon.js';

export const fmtPersepuluh = t => { t = Math.max(0, t || 0); const m = Math.floor(t / 60), s = t - m * 60; return m + ':' + (s < 10 ? '0' : '') + s.toFixed(1); };

export function pasangTransport(el, o = {}) {
  const E = Pemain.E;
  el.classList.add('tpb');
  el.innerHTML = `<div class="tpb-peta" data-strip aria-label="Peta lagu: klik bagian untuk lompat"><div class="tpb-blok" data-blok></div><div class="tpb-garis" data-garis></div><i class="tpb-ph" data-ph></i></div>
    <div class="tpb-alat" role="group" aria-label="Transport">
      <span class="tpb-grup">
        <button class="btn kotak" data-t="awal" aria-label="Ke awal lagu" title="Ke awal lagu">${ic('skip-back')}</button>
        <button class="btn kotak" data-t="sebelum" aria-label="Bagian sebelumnya" title="Bagian sebelumnya (←)">${ic('rewind')}</button>
        <button class="btn utama tpb-main" data-t="main" aria-label="Main / berhenti (Spasi)">${ic('play')}</button>
        <button class="btn kotak" data-t="berikut" aria-label="Bagian berikutnya" title="Bagian berikutnya (→)">${ic('fast-forward')}</button>
        <button class="btn kotak loop" data-t="loop" aria-pressed="false" aria-label="Loop bagian (L)" title="Loop bagian (L)">${ic('repeat')}</button>
        <button class="btn" data-t="vamp" title="Keluar loop di bar berikutnya (V)">${ic('infinity')}<span class="sembunyi-hp"> Vamp</span></button>
        ${o.tandai ? `<button class="btn" data-t="tandai" title="Tandai awal bagian baru (M)">${ic('flag')}<span> M</span></button>` : ''}
      </span>
      <span class="tpb-grup tpb-opsi">
        <span class="tg"><button class="btn kecil" data-tg="klik" aria-pressed="${!!Setelan.klikOn}">Click</button><input type="range" min="0" max="100" value="${Setelan.klik}" data-vol="klik" aria-label="Volume click"></span>
        <label class="tg"><span class="sembunyi-hp mut kecil">Count-in</span><select class="in" data-ci aria-label="Count-in (bar)">${[0, 1, 2].map(n => `<option value="${n}" ${+Setelan.countIn === n ? 'selected' : ''}>${n ? n + ' bar' : 'Tanpa'}</option>`).join('')}</select></label>
        <span class="tg"><button class="btn kecil" data-tg="aba" aria-pressed="${!!Setelan.cues}">Aba-aba</button><input type="range" min="0" max="100" value="${Setelan.aba}" data-vol="aba" aria-label="Volume aba-aba"></span>
        <span class="tg tempo" role="group" aria-label="Tempo latihan"><button class="btn kecil kotak" data-tm="-5" aria-label="Pelankan 5%" title="Pelankan 5% (nada tetap)">${ic('minus', 'sm')}</button><button class="btn kecil tempo-v num" data-tm="0" title="Tekan untuk kembali ke tempo asli"><small>TEMPO</small><b data-tmv>100%</b></button><button class="btn kecil kotak" data-tm="5" aria-label="Cepatkan 5%" title="Cepatkan 5% (nada tetap)">${ic('plus', 'sm')}</button></span>
      </span>
      <span class="tpb-waktu"><b class="num" data-w>0:00.0</b><small class="num" data-dur></small></span>
      <span class="tpb-bb" title="Bar · ketukan"><small>BAR · BEAT</small><b class="num" data-bb>1.1</b></span>
    </div>`;
  let song = null, last = '';
  const blok = $('[data-blok]', el), garis = $('[data-garis]', el), ph = $('[data-ph]', el);
  const durOf = s => Math.max(1, s.barT[s.total]);
  const xOf = (s, t) => Math.max(0, Math.min(1, t / durOf(s)));
  function gambarPeta(s) {
    song = s; last = '';
    if (!s) { blok.innerHTML = ''; garis.innerHTML = ''; return; }
    blok.innerHTML = s.sections.map((x, k) => { const a = xOf(s, s.barT[x.start]), b = xOf(s, s.barT[x.end]); return `<button class="tpb-sec" data-sec="${k}" style="left:${(a * 100).toFixed(3)}%;width:${Math.max(0.2, (b - a) * 100).toFixed(3)}%;--c:${warnaBagian(x.name)}" title="${esc(x.name)} · ${x.bars} bar"><span>${esc(x.name)}</span></button>`; }).join('');
    const d = durOf(s), step = d > 300 ? 30 : d > 120 ? 15 : d > 40 ? 10 : 5; let h = '';
    for (let t = 0; t <= d; t += step) h += `<span style="left:${(t / d * 100).toFixed(3)}%">${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}</span>`;
    garis.innerHTML = h;
    $('[data-dur]', el).textContent = '/ ' + fmtPersepuluh(d);
  }
  let tempoTampil = 0;
  function tulisTempo(p) { const b = $('[data-tm="0"]', el); tempoTampil = p; $('[data-tmv]', b).textContent = p + '%'; b.classList.toggle('beda', p !== 100); b.setAttribute('aria-label', 'Tempo ' + p + '%' + (song && song.bpm ? ', ' + Math.round(song.bpm * p / 100) + ' BPM' : '') + '. Tekan untuk 100%'); $('[data-tm="-5"]', el).disabled = p <= TEMPO_MIN; $('[data-tm="5"]', el).disabled = p >= TEMPO_MAKS; }
  tulisTempo(Pemain.tempo());
  let tundaTempo = 0, tempoMinta = 0;
  el.addEventListener('click', async e => {
    const tm = e.target.closest('[data-tm]');
    if (tm) {                                                    // tekan cepat beberapa kali: hanya tempo terakhir yang diterapkan
      const d = +tm.dataset.tm, dasar = tempoMinta || Pemain.tempo(); tempoMinta = d ? Math.max(TEMPO_MIN, Math.min(TEMPO_MAKS, dasar + d)) : 100; tulisTempo(tempoMinta);
      clearTimeout(tundaTempo); tundaTempo = setTimeout(async () => { const p = tempoMinta; tempoMinta = 0; await Pemain.aturTempo(p); o.saatUbah && o.saatUbah(); }, 220); return;
    }
    const sec = e.target.closest('[data-sec]');
    if (sec && song) { E.jumpTo(song.sections[+sec.dataset.sec].start); last = ''; o.saatUbah && o.saatUbah(); return; }
    const st = e.target.closest('[data-strip]');
    if (st && song && !sec) { const r = st.getBoundingClientRect(), t = (e.clientX - r.left) / r.width * durOf(song); let b = 0; while (b < song.total - 1 && song.barT[b + 1] <= t) b++; E.jumpTo(b); last = ''; return; }
    const b = e.target.closest('[data-t]');
    if (b) {
      if (o.sebelumAksi && (await o.sebelumAksi()) === false) return;
      const a = b.dataset.t;
      if (a === 'main') await Pemain.main(); else if (a === 'loop') E.toggleLoop(); else if (a === 'vamp') E.vamp();
      else if (a === 'berikut') E.nav(1); else if (a === 'sebelum') E.nav(-1); else if (a === 'tandai') (o.tandai || (() => Pemain.tandai()))();
      else if (a === 'awal') E.jumpTo(0);
      last = ''; o.saatUbah && o.saatUbah(); return;
    }
    const tg = e.target.closest('[data-tg]');
    if (tg) { const k = tg.dataset.tg, on = tg.getAttribute('aria-pressed') !== 'true'; tg.setAttribute('aria-pressed', on); simpanSetelan(k === 'klik' ? { klikOn: on } : { cues: on }); Pemain.terapkanSetelan(); }
  });
  el.addEventListener('input', e => { const k = e.target.dataset.vol; if (k) { simpanSetelan({ [k]: +e.target.value }); Pemain.terapkanSetelan(); } });
  el.addEventListener('change', e => { if (e.target.matches('[data-ci]')) { simpanSetelan({ countIn: +e.target.value }); Pemain.terapkanSetelan(); } });
  function update(i) {
    if (!tempoMinta && Pemain.tempo() !== tempoTampil) tulisTempo(Pemain.tempo());
    if (!song || !i) return;
    ph.style.left = (xOf(song, i.t) * 100).toFixed(3) + '%';
    $('[data-w]', el).textContent = fmtPersepuluh(i.t);
    const pre = song.pre || 0, bb = i.pre ? '−' + (Math.max(1, (+Setelan.countIn || 1))) + '.' + (i.beat + 1) : i.cur ? nomorBar(i.bar, pre) + '.' + (Math.max(0, i.beat) + 1) : nomorBar(song.sections[Math.max(0, i.curI)] ? song.sections[Math.max(0, i.curI)].start : 0, pre) + '.1';
    $('[data-bb]', el).textContent = bb;
    const key = i.playing + '|' + i.nowI + '|' + i.curI + '|' + i.nextI + '|' + !!i.loop + '|' + i.hot;
    if (key === last) return; last = key;
    $('[data-t=main]', el).innerHTML = i.playing ? ic('square') : ic('play');
    $('[data-t=main]', el).classList.toggle('jalan', i.playing);
    $('[data-t=loop]', el).setAttribute('aria-pressed', !!i.loop);
    $$('[data-sec]', el).forEach((b, k) => { b.classList.toggle('now', k === i.nowI || (!i.playing && k === i.curI)); b.classList.toggle('nxt', k === i.nextI); b.classList.toggle('loop', !!i.loop && song.sections[k].start === i.loop.start); });
  }
  return { gambarPeta, update, segarkan: () => { last = ''; } };
}
