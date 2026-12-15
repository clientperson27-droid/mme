/* Tampilan chord & lirik yang ikut lagu (C1): section aktif hijau, baris aktif, label Next · N bars left, auto-scroll.
   Auto-scroll berhenti 4 detik saat pengguna menggulir sendiri. */
import { esc } from './util.js';
import { Setelan } from './setelan.js';

const P = () => window;   // fungsi parser chart.js (global): mmeParseChart, mmeTp, mmeTpKey, mmeUseFlat, mmeFindBlock
const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

export class ChartView {
  constructor(el) {
    this.el = el; this.peta = []; this.last = {}; this.tahan = 0; this.chart = null;
    const sentuh = () => { this.tahan = performance.now() + 4000; };
    for (const ev of ['wheel', 'touchmove', 'pointerdown']) el.addEventListener(ev, sentuh, { passive: true });
    el.addEventListener('keydown', e => { if (/Arrow|Page|Home|End/.test(e.key)) sentuh(); });
    el.tabIndex = 0;
  }
  /** teks chart, sections [{name,bars,note}], tp (semitone), capo, view ('semua'|'chord'|'lirik'), fs */
  set(o) {
    this.o = Object.assign({ tp: 0, capo: 0, view: 'semua', fs: Setelan.fs }, o);
    const teks = String(o.teks || '');
    this.chart = teks.trim() ? P().mmeParseChart(teks) : null;
    this.render();
  }
  kunci() { const c = this.chart, n = this.o.tp; return c && c.key ? P().mmeTpKey(c.key, n) : ''; }
  tampil(view, fs) { this.o.view = view || this.o.view; if (fs) this.o.fs = fs; this.el.classList.toggle('v-chord', this.o.view === 'chord'); this.el.classList.toggle('v-lirik', this.o.view === 'lirik'); this.el.style.setProperty('--fs', this.o.fs + 'px'); }
  render() {
    const el = this.el, o = this.o, c = this.chart; this.last = {};
    this.tampil();
    if (!c || !c.blocks.length) { el.innerHTML = '<div class="kosong"><b>Belum ada chord untuk lagu ini.</b>' + (o.kosong || 'Buka tab Chart untuk menempel chord & lirik.') + '</div>'; this.peta = []; return; }
    const n = o.tp - (o.capo || 0), flat = P().mmeUseFlat(c.key, o.tp);
    const line = l => '<div class="cl' + (l.co ? ' co' : '') + (l.segs.some(x => x.c) ? '' : ' nc') + '">' + l.segs.map(x => '<span class="sg"><b>' + esc(x.c ? P().mmeTp(x.c, n, flat) : '') + '</b><span>' + esc(x.l) + '</span></span>').join('') + '</div>';
    const S = o.sections || [], match = S.map(x => P().mmeFindBlock(c, x.name)), sinkron = match.some(Boolean);
    if (sinkron) {
      el.innerHTML = S.map((x, i) => { const b = match[i]; return '<div class="cb" data-i="' + i + '"><h3><span>' + esc(x.name) + '</span><small>' + x.bars + ' bar</small><em></em></h3>' + (x.note ? '<div class="catatan">' + esc(x.note) + '</div>' : '') + (b && b.lines.length ? b.lines.map(line).join('') : '<p class="miss">Belum ada chord untuk section ini.</p>') + '</div>'; }).join('');
      this.peta = [...el.querySelectorAll('.cb')].map(b => ({ el: b, lines: [...b.querySelectorAll('.cl')] }));
    } else {
      el.innerHTML = (S.length ? '<p class="miss">Nama section di chart belum cocok dengan peta lagu, jadi chart belum ikut lagu. Samakan namanya, mis. "Verse 1" dan "Chorus".</p>' : '') + c.blocks.map(b => '<div class="cb"><h3><span>' + esc(b.name) + '</span></h3>' + b.lines.map(line).join('') + '</div>').join('');
      this.peta = [];
    }
    this.sinkron = sinkron; this.cocok = match.filter(Boolean).length;
  }
  /** info dari Engine.info() atau dari pesan live */
  update(info) {
    if (!info || !this.peta.length) return;
    const { nowI, nextI, hot, lbl, curI, cur, bar, f, pre } = info;
    let li = -1; if (cur && this.peta[nowI]) { const n = this.peta[nowI].lines.length; if (n) li = Math.min(n - 1, Math.floor((bar - cur.start + f) / cur.bars * n)); }
    const key = nowI + '|' + li + '|' + nextI + '|' + hot + '|' + curI + '|' + lbl;
    if (this.last.k === key) return; this.last.k = key;
    this.peta.forEach((b, i) => { const c = b.el.classList; c.toggle('now', i === nowI); c.toggle('cur', i === curI); c.toggle('nxt', i === nextI); c.toggle('hot', i === nextI && hot); const em = b.el.querySelector('h3 em'); if (em) em.textContent = i === nextI ? lbl.replace(/^Next: [^·]+· /, 'Next · ') : ''; });
    for (const x of this.el.querySelectorAll('.cl.on')) x.classList.remove('on');
    let tgt = null;
    if (nowI >= 0 && this.peta[nowI]) { const L = this.peta[nowI].lines; if (li >= 0 && L[li]) { L[li].classList.add('on'); tgt = L[li]; } else tgt = this.peta[nowI].el; }
    else if (pre && nextI >= 0 && this.peta[nextI]) tgt = this.peta[nextI].el;
    else if (curI >= 0 && this.peta[curI]) tgt = this.peta[curI].el;
    if (tgt && tgt !== this.last.tgt && (this.o.autoscroll ?? Setelan.autoscroll) && performance.now() > this.tahan) {
      this.last.tgt = tgt;
      this.el.scrollTo({ top: Math.max(0, tgt.offsetTop - this.el.clientHeight * 0.28), behavior: reduce ? 'auto' : 'smooth' });
    }
  }
}
/** Kerangka chart dari peta lagu */
export function kerangka(sections, key) { return (key ? '{key: ' + key + '}\n' : '') + sections.map(x => '[' + x.name + ']\n').join('\n'); }
