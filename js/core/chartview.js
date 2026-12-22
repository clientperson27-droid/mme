/* Tampilan chord & lirik yang ikut lagu: bagian aktif hijau, baris aktif, chord aktif menyala (Chord light),
   baris bar "| D | % |", label Next · N bar lagi, auto-scroll. Auto-scroll berhenti 4 detik saat pengguna menggulir sendiri. */
import { esc } from './util.js';
import { Setelan } from './setelan.js';

const P = () => window;   // fungsi parser chart.js (global): mmeParseChart, mmeTp, mmeTpKey, mmeUseFlat, mmeFindBlock, mmeLinimasa
const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

export class ChartView {
  constructor(el) {
    this.el = el; this.peta = []; this.last = {}; this.tahan = 0; this.chart = null; this.lampu = true;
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
  tp(c) { const o = this.o, c0 = this.chart; return P().mmeTp(c, o.tp - (o.capo || 0), P().mmeUseFlat(c0 && c0.key, o.tp)); }
  render() {
    const el = this.el, o = this.o, c = this.chart; this.last = {};
    this.tampil();
    if (!c || !c.blocks.length) { el.innerHTML = '<div class="kosong"><b>Belum ada chord untuk lagu ini.</b>' + (o.kosong || 'Buka langkah Chord & Lirik untuk menempel chord & lirik.') + '</div>'; this.peta = []; return; }
    const pendek = b => { const n = o.ketuk && b != null ? o.ketuk(b) : 0; return n && n !== o.beats ? '<sup class="kt" title="Bar ' + n + ' ketukan">' + n + '/4</sup>' : ''; };
    const line = (l, awal) => {
      if (l.bar) return '<div class="cl co br">' + '<span class="bs">|</span>' + l.cells.map((cell, q) => '<span class="bcell">' + pendek(awal == null ? null : awal + q) + cell.map(x => x === '%' ? '<b class="pc">%</b>' : '<b>' + esc(this.tp(x)) + '</b>').join(' ') + '</span><span class="bs">|</span>').join('') + '</div>';
      return '<div class="cl' + (l.co ? ' co' : '') + (l.segs.some(x => x.c) ? '' : ' nc') + '">' + l.segs.map(x => '<span class="sg"><b>' + esc(x.c ? this.tp(x.c) : '') + '</b><span>' + esc(x.l) + '</span></span>').join('') + '</div>';
    };
    const S = o.sections || [], match = S.map(x => P().mmeFindBlock(c, x.name)), sinkron = match.some(Boolean);
    if (sinkron) {
      let acc = 0; const mulai = S.map(x => { const a = acc; acc += +x.bars || 0; return a; }), baris = (b, i) => { let p = mulai[i]; return b.lines.map(l => { const h = line(l, p); if (l.bar) p += l.cells.length; return h; }).join(''); };
      el.innerHTML = S.map((x, i) => { const b = match[i]; return '<div class="cb" data-i="' + i + '" style="--c:var(--sec-' + i % 2 + ')"><h3><span>' + esc(x.name) + '</span><small>' + x.bars + ' bar</small><em></em></h3>' + (x.note ? '<div class="catatan">' + esc(x.note) + '</div>' : '') + (b && b.lines.length ? baris(b, i) : '<p class="miss">Belum ada chord untuk bagian ini.</p>') + '</div>'; }).join('');
      this.peta = [...el.querySelectorAll('.cb')].map((bEl, i) => {
        const lines = [...bEl.querySelectorAll('.cl')], ev = P().mmeLinimasa ? P().mmeLinimasa(match[i], S[i].bars) : [];
        const chordEl = lines.map(l => [...l.querySelectorAll('b')].filter(b => b.textContent.trim()));
        return { el: bEl, lines, ev, chordEl };
      });
    } else {
      el.innerHTML = (S.length ? '<p class="miss">Nama bagian di chart belum cocok dengan peta lagu, jadi chart belum ikut lagu. Samakan namanya, mis. "Verse 1" dan "Chorus".</p>' : '') + c.blocks.map(b => '<div class="cb"><h3><span>' + esc(b.name) + '</span></h3>' + b.lines.map(l => line(l)).join('') + '</div>').join('');
      this.peta = [];
    }
    this.sinkron = sinkron; this.cocok = match.filter(Boolean).length;
  }
  /** Chord yang sedang berbunyi & berikutnya (sudah ditranspose) dari posisi lagu. */
  chordKini(info) {
    if (!info || !this.peta.length) return { kini: '', berikut: '' };
    const { nowI, cur, bar, f, pre, nextI, curI } = info;
    let si = nowI, pos = 0;
    if (cur && nowI >= 0) pos = bar - cur.start + (f || 0); else if (pre && nextI >= 0) { si = nextI; pos = -1; } else { si = curI >= 0 ? curI : 0; pos = 0; }
    const b = this.peta[si]; if (!b) return { kini: '', berikut: '' };
    let k = -1; for (let j = 0; j < b.ev.length; j++) if (b.ev[j].pos <= pos + 1e-6) k = j;
    const kini = k >= 0 ? b.ev[k] : null;
    let nx = null; for (let j = k + 1; j < b.ev.length; j++) if (!kini || b.ev[j].c !== kini.c) { nx = b.ev[j]; break; }
    if (!nx) for (let s2 = si + 1; s2 < this.peta.length && !nx; s2++) nx = this.peta[s2].ev[0] || null;
    return { kini: kini ? this.tp(kini.c) : '', berikut: nx ? this.tp(nx.c) : '', ev: kini, si };
  }
  /** info dari Engine.info() atau dari pesan live */
  update(info) {
    if (!info || !this.peta.length) return;
    const { nowI, nextI, hot, lbl, curI, cur, bar, f, pre } = info;
    const ck = this.lampu ? this.chordKini(info) : null, b0 = this.peta[nowI];
    let li = -1;
    if (cur && b0) { if (ck && ck.ev && ck.si === nowI) li = ck.ev.li; else { const n = b0.lines.length; if (n) li = Math.min(n - 1, Math.floor((bar - cur.start + f) / cur.bars * n)); } }
    const cKey = ck && ck.ev && ck.si === nowI ? ck.ev.li + ':' + ck.ev.ci : '';
    const key = nowI + '|' + li + '|' + nextI + '|' + hot + '|' + curI + '|' + lbl + '|' + cKey;
    if (this.last.k === key) return; this.last.k = key;
    this.peta.forEach((b, i) => { const c = b.el.classList; c.toggle('now', i === nowI); c.toggle('cur', i === curI); c.toggle('nxt', i === nextI); c.toggle('hot', i === nextI && hot); const em = b.el.querySelector('h3 em'); if (em) em.textContent = i === nextI ? lbl.replace(/^Next: [^·]+· /, 'Next · ') : ''; });
    for (const x of this.el.querySelectorAll('.cl.on, b.nyala')) x.classList.remove('on', 'nyala');
    if (cKey && b0) { const el = (b0.chordEl[ck.ev.li] || [])[ck.ev.ci]; if (el) el.classList.add('nyala'); }
    let tgt = null;
    if (nowI >= 0 && b0) { const L = b0.lines; if (li >= 0 && L[li]) { L[li].classList.add('on'); tgt = L[li]; const lr = L[li + 1]; if (L[li].classList.contains('br') && lr && lr.classList.contains('nc')) lr.classList.add('on'); } else tgt = b0.el; }   // lirik di bawah baris bar ikut menyala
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
