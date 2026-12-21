/* Mesin audio MME (dari prototipe tahap 1, teruji: 0 jadwal telat, loop/vamp/lompat tepat di awal bar).
   Penjadwal berjalan di Web Worker timer; semua bunyi dijadwalkan di jam AudioContext. */
const LOOK = 0.2, XF = 0.012;

/** Model lagu dari beat map (barT = waktu awal tiap bar, detik). */
export function makeSong(o) {
  let barT = o.barT;
  if (!barT || barT.length < 2) {
    const bd = 60 / (o.bpm || 90) * o.beats, n = Math.max(1, o.bars || o.sections.reduce((a, x) => a + x.bars, 0));
    barT = Array.from({ length: n + 1 }, (_, i) => (o.offset || 0) + i * bd);
  }
  const total = barT.length - 1;
  const song = Object.assign({}, o, { sub: o.sub || 1, barT, total, barLen: b => { b = Math.max(0, Math.min(b, total - 1)); return barT[b + 1] - barT[b]; }, barDur: (barT[total] - barT[0]) / total });
  setSections(song, o.sections || []);
  return song;
}
export function setSections(song, list) {
  let acc = 0; const out = [];
  for (const x of list) { if (acc >= song.total) break; const bars = Math.min(x.bars, song.total - acc); if (bars < 1) continue; const o = { name: x.name, bars, note: x.note || '', start: acc, end: acc + bars }; if (x.cue && x.cue !== 'auto') o.cue = x.cue; if (x.klik === false) o.klik = false; out.push(o); acc += bars; }
  if (acc < song.total) out.push({ name: out.length ? 'Sisa' : 'Lagu', bars: song.total - acc, note: '', start: acc, end: song.total });
  song.sections = out; song.starts = new Set(out.map(x => x.start));
}
/** Kata aba-aba dari nama bagian. Nomor di nama ikut diucapkan bila suaranya ada ("Chorus 2" → chorus2,
 *  "Verse 3" → verse3); bila tidak ada, Engine.cueFor memakai kata tanpa nomor. */
export function cueKey(name) {
  const n = String(name).toLowerCase().trim(), m = n.match(/(?:^|\s)(\d)\s*$/), no = m ? m[1] : '';
  if (/^intro/.test(n)) return 'intro';
  if (/^pre/.test(n)) return 'pre' + no;
  if (/^(verse|ayat|bait)/.test(n)) return 'verse' + no;
  if (/^(chorus|reff?|refrain)/.test(n)) return 'chorus' + no;
  if (/^bridge/.test(n)) return 'bridge' + no;
  if (/^(inst|interlude|musik)/.test(n)) return 'inst' + no;
  if (/^tag/.test(n)) return 'tag';
  if (/^outro/.test(n)) return 'outro';
  if (/^(ending|coda|akhir|penutup)/.test(n)) return 'ending';
  if (/^vamp/.test(n)) return 'vamp';
  return null;
}

export class Engine {
  constructor(ctx) {
    const c = this.ctx = ctx;
    this.master = c.createGain(); this.master.connect(c.destination);
    this.merger = c.createChannelMerger(2); this.merger.connect(this.master);
    this.pa = c.createGain(); this.pa.gain.value = 0.62;
    this.paMono = c.createGain(); this.paMono.channelCount = 1; this.paMono.channelCountMode = 'explicit'; this.paMono.channelInterpretation = 'speakers';
    this.pa.connect(this.paMono);
    this.ear = c.createGain(); this.ear.channelCount = 1; this.ear.channelCountMode = 'explicit'; this.ear.channelInterpretation = 'speakers';
    this.clickBus = c.createGain(); this.cueBus = c.createGain();
    this.panKlik = c.createStereoPanner(); this.panAba = c.createStereoPanner();     // pan click & aba-aba: hanya di mode Stereo
    this.aPa = c.createAnalyser(); this.aEar = c.createAnalyser(); this.aPa.fftSize = this.aEar.fftSize = 256;
    this.aClick = c.createAnalyser(); this.aCue = c.createAnalyser(); this.aClick.fftSize = this.aCue.fftSize = 256;
    this.clickBus.connect(this.aClick); this.cueBus.connect(this.aCue);
    this.paMono.connect(this.aPa); this.ear.connect(this.aEar);
    this.mode = 'split'; this.swap = false; this.route();
    this.clicks = this.makeClicks(); this.cueBufs = {};
    this.tracks = []; this.shots = []; this.spans = []; this.log = [];
    this.playing = false; this.cursor = 0; this.loop = null; this.exitReq = false; this.jump = null;
    this.opt = { countIn: 1, acap: 0, cues: true, sub: true, hitung: true, gaya: 'kata' };   // gaya aba-aba: 'kata' | 'katahitung'   // hitung = suara 1-2-3-4 di bar count-in
    this.late = 0; this.maxGap = 0; this.loopCount = 0; this.onmsg = () => { }; this.onselesai = () => { };
    this.timer = null;
    try {
      const src = 'let i=null;onmessage=e=>{if(e.data==="go"){if(!i)i=setInterval(()=>postMessage(0),20)}else{clearInterval(i);i=null}}';
      this.worker = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
      this.worker.onmessage = () => this.tick(); this.timerKind = 'Web Worker';
    } catch (e) { this.worker = null; this.timerKind = 'main thread'; }
  }
  emit(m) { this.onmsg(m); }
  /** Split: in-ear (click, aba-aba, track In-ear) mono di satu sisi, PA mono di sisi lain; pan tidak dipakai.
   *  Stereo: semua ke dua telinga; tiap track, click, dan aba-aba bisa digeser kiri/kanan (pan). */
  route() {
    const sambungan = [[this.pa, this.master], [this.paMono, this.merger], [this.ear, this.merger], [this.ear, this.master], [this.clickBus, this.ear], [this.cueBus, this.ear], [this.clickBus, this.panKlik], [this.cueBus, this.panAba], [this.panKlik, this.master], [this.panAba, this.master]];
    for (const [a, b] of sambungan) { try { a.disconnect(b); } catch (e) { } }
    if (this.mode === 'split') { const L = this.swap ? 1 : 0; this.ear.connect(this.merger, 0, L); this.paMono.connect(this.merger, 0, 1 - L); this.clickBus.connect(this.ear); this.cueBus.connect(this.ear); }
    else { this.pa.connect(this.master); this.ear.connect(this.master); this.clickBus.connect(this.panKlik); this.panKlik.connect(this.master); this.cueBus.connect(this.panAba); this.panAba.connect(this.master); }
    for (const t of this.tracks || []) this.sambungTrack(t);
  }
  sambungTrack(t) {
    try { t.g.disconnect(); } catch (e) { } try { if (t.p) t.p.disconnect(); } catch (e) { }
    t.g.connect(t.a);
    if (this.mode === 'split') { t.g.connect(t.output === 'In-ear' ? this.ear : this.pa); return; }
    if (!t.p) t.p = this.ctx.createStereoPanner();
    t.p.pan.value = Math.max(-1, Math.min(1, +t.pan || 0));
    t.g.connect(t.p); t.p.connect(t.output === 'In-ear' ? this.master : this.pa);
  }
  setPan(i, v) { const t = this.tracks[i]; if (!t) return; t.pan = Math.max(-1, Math.min(1, +v || 0)); if (t.p) t.p.pan.setTargetAtTime(t.pan, this.ctx.currentTime, 0.02); }
  makeClicks() {
    const sr = this.ctx.sampleRate, n = Math.floor(sr * 0.05);
    const mk = (f, a) => { const b = this.ctx.createBuffer(1, n, sr), d = b.getChannelData(0); for (let i = 0; i < n; i++) { const t = i / sr; d[i] = a * Math.sin(2 * Math.PI * f * t) * Math.exp(-t * 90) * (1 - Math.exp(-t * 3000)); } return b; };
    return { hi: mk(1760, 0.9), lo: mk(1175, 0.65), sub: mk(880, 0.32) };
  }
  setSong(song) {
    this.stop();
    for (const t of this.tracks) { try { t.g.disconnect(); } catch (e) { } try { if (t.p) t.p.disconnect(); } catch (e) { } }
    this.song = song;
    this.tracks = song.tracks.map(t => {
      const g = this.ctx.createGain(), a = this.ctx.createAnalyser(); a.fftSize = 256;
      const tr = Object.assign({}, t, { g, a, p: null, vol: t.vol ?? 0.85, mute: !!t.mute, solo: !!t.solo, pan: +t.pan || 0 });
      this.sambungTrack(tr); return tr;
    });
    this.applyMix(); this.cursor = 0; this.loop = null;
  }
  setOutput(i, out) { const t = this.tracks[i]; if (!t) return; t.output = out; this.sambungTrack(t); }
  applyMix() {
    const any = this.tracks.some(t => t.solo), now = this.ctx.currentTime;
    for (const t of this.tracks) t.g.gain.setTargetAtTime(t.mute || (any && !t.solo) ? 0 : t.vol, now, 0.015);
  }
  secOf(b) { const S = this.song.sections; for (const s of S) if (b >= s.start && b < s.end) return s; return S[S.length - 1]; }
  memMB() { let n = 0; for (const t of this.tracks) n += t.buffer.length * t.buffer.numberOfChannels * 4; return n / 1048576; }
  async play() {
    if (this.playing || !this.song) return;
    try { await this.ctx.resume(); } catch (e) { }
    const start = this.cursor, cnt = +this.opt.countIn, acap = start === 0 ? +this.opt.acap : 0, pre = [];
    for (let i = 0; i < cnt; i++) pre.push({ kind: 'pre', sub: 'count', speak: i === cnt - 1 ? 'full' : 'half' });
    for (let i = 0; i < acap; i++) pre.push({ kind: 'pre', sub: 'acap', speak: i === acap - 1 ? 'full' : 'none' });
    this.preQ = pre; this.startBar = start; this.prevBar = null; this.run = null; this.spans = []; this.shots = []; this.loopCount = 0; this.endTime = null;
    this.nextItem = pre.length ? pre.shift() : { kind: 'start' };
    this.nextTime = this.ctx.currentTime + 0.12; this.lastTick = this.ctx.currentTime; this.playing = true;
    if (this.worker) this.worker.postMessage('go'); else this.timer = setInterval(() => this.tick(), 20);
    this.tick();
  }
  tick() {
    if (!this.playing) return;
    const now = this.ctx.currentTime, gap = now - this.lastTick;
    if (gap > this.maxGap && this.ctx.state === 'running') this.maxGap = gap;
    this.lastTick = now;
    let g = 0;
    while (this.nextItem && this.nextTime < now + LOOK && g++ < 16) {
      let it = this.nextItem;
      if (it.kind === 'cont') it = this.decide(this.prevBar);
      else if (it.kind === 'start') it = { kind: 'song', bar: this.startBar };
      this.sched(it, this.nextTime);
    }
    if (this.endTime != null && now > this.endTime + 0.3) this.finish();
    const cut = now - 4;
    if (this.spans.length > 12) this.spans = this.spans.filter(x => x.t1 > cut);
    if (this.shots.length > 64) this.shots = this.shots.filter(x => x.end > now);
  }
  sched(it, t) {
    const s = this.song, now = this.ctx.currentTime;
    if (t < now - 0.003) this.late++;
    if (it.kind === 'end') { this.endTime = t; this.nextItem = null; if (this.run) this.fadeRun(this.run, t, 1.5); return; }
    const bd = it.kind === 'pre' ? s.barLen(this.startBar) : s.barLen(it.bar), beat = bd / s.beats, sub = this.opt.sub ? s.sub : 1;
    const klik = it.kind === 'pre' || this.secOf(it.bar).klik !== false;      // click bisa dimatikan per bagian
    if (klik) for (let i = 0; i < s.beats; i++) { this.shot(this.clicks[i === 0 ? 'hi' : 'lo'], t + i * beat, this.clickBus); for (let j = 1; j < sub; j++) this.shot(this.clicks.sub, t + (i + j / sub) * beat, this.clickBus); }
    if (it.kind === 'pre') {
      if (this.opt.hitung === false) { /* count-in click saja (aba-aba dimatikan / pilihan Click saja) */ }
      else if (it.speak === 'full') for (let i = 0; i < Math.min(4, s.beats); i++) this.cue('c' + (i + 1), t + i * beat);
      else if (it.speak === 'half') { this.cue('c1', t); if (s.beats >= 4) this.cue('c2', t + 2 * beat); }
      this.spans.push({ t0: t, t1: t + bd, kind: 'pre', sub: it.sub });
      this.nextItem = this.preQ.length ? this.preQ.shift() : { kind: 'start' };
    } else {
      const b = it.bar;
      if (!this.run || this.run.nextBar !== b) this.startRun(b, t);
      this.run.nextBar = b + 1; this.prevBar = b;
      this.spans.push({ t0: t, t1: t + bd, kind: 'song', bar: b });
      this.log.push([+t.toFixed(4), b]); if (this.log.length > 400) this.log.shift();
      const nb = this.peek(b);
      if (this.opt.cues && nb != null && s.starts.has(nb)) {
        const k = this.cueFor(this.secOf(nb));
        if (k === 'hitung') for (let i = 0; i < Math.min(4, s.beats); i++) this.cue('c' + (i + 1), t + i * beat);
        else if (k) this.ucap(k, t, beat, s.beats);
      }
      this.nextItem = { kind: 'cont' };
    }
    this.nextTime = t + bd;
  }
  peek(b) {
    const T = this.song.total;
    if (this.jump != null) return this.jump;
    if (this.loop) {
      if (this.exitReq) return this.loop.end < T ? this.loop.end : null;
      if (b + 1 >= this.loop.end || b + 1 < this.loop.start) return this.loop.start;
    }
    return b + 1 < T ? b + 1 : null;
  }
  decide(b) {
    const nb = this.peek(b);
    if (this.jump != null) { this.jump = null; this.emit('Lompat ke ' + this.secOf(nb).name); }
    else if (this.loop) {
      if (this.exitReq) { const nm = nb != null ? this.secOf(nb).name : 'akhir lagu'; this.exitReq = false; this.loop = null; this.emit('Keluar vamp, lanjut ke ' + nm); }
      else if (nb === this.loop.start && b + 1 !== this.loop.start) this.loopCount++;
    }
    return nb == null ? { kind: 'end' } : { kind: 'song', bar: nb };
  }
  startRun(b, t) {
    const c = this.ctx, s = this.song, old = this.run, now = c.currentTime, run = { nextBar: b, items: [] };
    let when = old ? t - XF / 2 : t, off = s.barT[b] - (old ? XF / 2 : 0);
    if (when < now) { off += now - when; when = now; }
    if (off < 0) { when -= off; off = 0; }
    for (const tr of this.tracks) {
      const src = c.createBufferSource(), g = c.createGain(); src.buffer = tr.buffer; src.connect(g); g.connect(tr.g);
      if (old) { g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(1, when + XF); }
      if (off < tr.buffer.duration) src.start(when, off);
      run.items.push({ src, g });
    }
    if (old) this.fadeRun(old, t);
    this.run = run;
  }
  fadeRun(run, t, len = XF) {
    const a = Math.max(t - XF / 2, this.ctx.currentTime);
    for (const { src, g } of run.items) { try { g.gain.setValueAtTime(1, a); g.gain.linearRampToValueAtTime(0, a + len); src.stop(a + len + 0.02); } catch (e) { } }
  }
  shot(buf, t, bus) {
    const c = this.ctx; if (!buf) return; if (t < c.currentTime) t = c.currentTime;
    const s = c.createBufferSource(); s.buffer = buf; s.connect(bus); s.start(t); this.shots.push({ s, t, end: t + buf.duration });
  }
  cue(k, t) { this.shot(this.cueBufs[k], t, this.cueBus); }
  /** Aba-aba untuk satu bagian: pilihan manual (cue) atau otomatis dari namanya. */
  cueFor(sec) {
    if (!sec) return null; if (sec.cue === 'none') return null; if (sec.cue && sec.cue !== 'auto') return sec.cue;
    const k = cueKey(sec.name); if (!k || !this.cueBufs || !Object.keys(this.cueBufs).length || this.cueBufs[k] || !/\d$/.test(k)) return k;
    return k.replace(/\d+$/, '');             // nomor tanpa suara (mis. Verse 5) → kata saja
  }
  /** Kata aba-aba di ketukan 1, lalu (gaya "kata + hitungan") angka di ketukan berikutnya yang tidak bertabrakan dengan katanya. */
  ucap(k, t, beat, beats) {
    this.cue(k, t);
    if (this.opt.gaya !== 'katahitung') return;
    const pj = (this.cueBufs[k] || {}).duration || 0;
    for (let i = 1; i < Math.min(4, beats); i++) if (i * beat >= pj + 0.04) this.cue('c' + (i + 1), t + i * beat);
  }
  /** Dengar satu aba-aba sekarang (pratinjau di editor). */
  coba(k) { try { this.ctx.resume(); } catch (e) { } const t = this.ctx.currentTime + 0.05, b = 0.42; if (k === 'hitung') { for (let i = 0; i < 4; i++) this.cue('c' + (i + 1), t + i * b); } else if (k) this.ucap(k, t, b, 4); }
  stop() {
    if (!this.playing) return;
    const p = this.pos();
    this.playing = false;
    if (this.worker) this.worker.postMessage('stop'); else clearInterval(this.timer);
    const now = this.ctx.currentTime;
    if (this.run) for (const { src, g } of this.run.items) { try { g.gain.cancelScheduledValues(now); g.gain.setValueAtTime(g.gain.value, now); g.gain.linearRampToValueAtTime(0, now + 0.04); src.stop(now + 0.06); } catch (e) { } }
    for (const o of this.shots) { try { if (o.t > now) o.s.stop(); } catch (e) { } }
    if (p && p.kind === 'song') this.cursor = this.secOf(p.bar).start;
    this.run = null; this.spans = []; this.shots = []; this.loop = null; this.exitReq = false; this.jump = null; this.nextItem = null;
  }
  finish() {
    this.playing = false; if (this.worker) this.worker.postMessage('stop'); else clearInterval(this.timer);
    this.run = null; this.spans = []; this.cursor = 0; this.loop = null; this.exitReq = false; this.jump = null; this.nextItem = null;
    this.emit('Lagu selesai'); this.onselesai();
  }
  pos() {
    if (!this.playing) return null;
    const c = this.ctx, t = c.currentTime - (c.outputLatency || 0);
    for (const x of this.spans) if (t >= x.t0 && t < x.t1) { const f = (t - x.t0) / (x.t1 - x.t0); return Object.assign({}, x, { f, beat: Math.floor(f * this.song.beats) }); }
    return { kind: 'wait' };
  }
  refBar() { const p = this.pos(); if (p && p.kind === 'song') return p.bar; return this.playing ? this.startBar : this.cursor; }
  toggleLoop() {
    if (!this.song) return;
    if (this.loop) { this.loop = null; this.exitReq = false; this.emit('Loop mati. Lagu lanjut normal.'); return; }
    const sec = this.secOf(this.refBar()); this.loop = { start: sec.start, end: sec.end }; this.jump = null; this.loopCount = 0;
    this.emit('Loop ' + sec.name + '. Tekan V untuk keluar di bar berikutnya.');
  }
  vamp() {
    if (!this.loop) { this.emit('Belum ada loop. Tekan L dulu.'); return; }
    if (!this.playing) { this.loop = null; this.emit('Loop dibatalkan.'); return; }
    this.exitReq = true; this.emit('Keluar vamp di awal bar berikutnya…');
  }
  jumpTo(bar) {
    if (!this.playing) { this.cursor = bar; this.loop = null; return; }
    this.loop = null; this.exitReq = false;
    if (this.prevBar == null) { this.startBar = bar; return; }
    this.jump = bar; this.emit('Lompat ke ' + this.secOf(bar).name + ' di bar berikutnya…');
  }
  nav(dir) {
    if (!this.song) return;
    const S = this.song.sections, p = this.pos(), b = this.refBar(), sec = this.secOf(b), i = S.indexOf(sec);
    let tgt;
    if (dir > 0) tgt = S[i + 1] ? S[i + 1].start : null;
    else { const into = this.playing && p && p.kind === 'song' ? b - sec.start >= 1 : b !== sec.start; tgt = into ? sec.start : (S[i - 1] ? S[i - 1].start : 0); }
    if (tgt != null) this.jumpTo(tgt);
  }
  /** Ringkasan posisi untuk tampilan (dipanggil tiap frame). */
  info() {
    const s = this.song; if (!s) return null;
    const p = this.pos(), S = s.sections;
    let cur = null, bar = this.cursor, f = 0, beat = -1, pre = null;
    if (p && p.kind === 'song') { bar = p.bar; f = p.f; beat = p.beat; cur = this.secOf(bar); }
    else if (p && p.kind === 'pre') { pre = p; beat = p.beat; f = p.f; }
    const nowI = cur ? S.indexOf(cur) : -1;
    let nextI = -1, hot = false, lbl = '';
    if (cur) {
      const left = cur.end - bar, lb = left + (left === 1 ? ' bar' : ' bars');
      if (this.jump != null) { nextI = S.indexOf(this.secOf(this.jump)); hot = true; lbl = 'Lompat · bar berikutnya'; }
      else if (this.loop && this.exitReq) { if (this.loop.end < s.total) nextI = S.indexOf(this.secOf(this.loop.end)); hot = true; lbl = 'Keluar · bar berikutnya'; }
      else if (this.loop) { nextI = S.indexOf(this.secOf(this.loop.start)); hot = true; lbl = 'Ulang · ' + lb + ' left'; }
      else if (cur.end < s.total) { nextI = nowI + 1; lbl = 'Next: ' + S[nextI].name + ' · ' + lb + ' left'; }
      else lbl = 'Bagian terakhir · ' + lb + ' left';
    } else if (pre) { nextI = S.indexOf(this.secOf(this.startBar)); lbl = pre.sub === 'count' ? 'Count-in · mulai ' + S[nextI].name : 'A cappella · click saja'; }
    const t = Math.max(0, cur ? s.barT[bar] + f * s.barLen(bar) : s.barT[this.cursor]);      // waktu audio sebenarnya (detik)
    return { playing: this.playing, cur, nowI, bar, f, beat, pre, nextI, hot, lbl, t, dur: s.barT[s.total], curI: !this.playing ? S.indexOf(this.secOf(this.cursor)) : -1, loop: this.loop };
  }
}

/* ---------- bantuan audio ---------- */
export const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
export function decode(ctx, ab) { return new Promise((res, rej) => { const p = ctx.decodeAudioData(ab, res, rej); if (p && p.then) p.then(res, rej); }); }
export function render(oc) { return new Promise((res, rej) => { oc.oncomplete = e => res(e.renderedBuffer); try { const p = oc.startRendering(); if (p && p.then) p.then(res, rej); } catch (e) { rej(e); } }); }
/** Gabung semua track jadi mono 22,05 kHz untuk analisis */
export async function mixdown(buffers) {
  const dur = Math.max(...buffers.map(b => b.duration)); let sr = 22050, oc;
  try { oc = new OAC(1, Math.ceil(dur * sr), sr); } catch (e) { sr = 44100; oc = new OAC(1, Math.ceil(dur * sr), sr); }
  for (const b of buffers) { const s = oc.createBufferSource(); s.buffer = b; s.connect(oc.destination); s.start(0); }
  return { data: new Float32Array((await render(oc)).getChannelData(0)), sr };
}
/** Ubah buffer stereo jadi mono (hemat memori di HP RAM kecil) */
export function keMono(ctx, buf) {
  if (buf.numberOfChannels === 1) return buf;
  const m = ctx.createBuffer(1, buf.length, buf.sampleRate), d = m.getChannelData(0), a = buf.getChannelData(0), b = buf.getChannelData(1);
  for (let i = 0; i < d.length; i++) d[i] = (a[i] + b[i]) * 0.5;
  return m;
}
/** Analisis tempo & ketukan di Web Worker (cadangan: thread utama) */
export function runAnalysis(mono, opt) {
  return new Promise((res, rej) => {
    const x = new Float32Array(mono.data);
    const cadangan = () => { try { res(window.mmeAnalyze(mono.data, mono.sr, opt)); } catch (err) { rej(err); } };
    try {
      const w = new Worker('js/ana-worker.js');
      w.onmessage = e => { w.terminate(); e.data.ok ? res(e.data.A) : rej(new Error(e.data.m)); };
      w.onerror = () => { w.terminate(); cadangan(); };
      w.postMessage({ x, sr: mono.sr, opt: opt || {} }, [x.buffer]);
    } catch (e) { cadangan(); }
  });
}
/** Ringkas hasil analisis untuk disimpan (tanpa data per ketukan yang besar) */
export function ringkasAnalisis(A) {
  return { sr: A.sr, firstSound: A.firstSound, lastSound: A.lastSound, duration: A.duration, pulseBpm: A.pulseBpm, compound: A.compound, steady: A.steady, maxDev: A.maxDev, segs: A.segs, beats: A.beats.map(v => +v.toFixed(4)), down: A.down };
}
/** Puncak gelombang (untuk lajur track) */
export function puncak(buf, n) {
  const ch = buf.getChannelData(0), per = Math.max(1, Math.floor(ch.length / n)), out = new Float32Array(n);
  for (let i = 0; i < n; i++) { let m = 0; const a = i * per, b = Math.min(ch.length, a + per); for (let j = a; j < b; j += 4) { const v = Math.abs(ch[j]); if (v > m) m = v; } out[i] = m; }
  return out;
}
