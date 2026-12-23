/* Mesin audio MME (dari prototipe tahap 1, teruji: 0 jadwal telat, loop/vamp/lompat tepat di awal bar).
   Penjadwal berjalan di Web Worker timer; semua bunyi dijadwalkan di jam AudioContext. */
import { buatEq, aturEq, rapikanEq, levelOto, levelAwal } from './mix.js';
import { buatPenggeser } from './tempo.js';
import { polaBagian, isiBar, suaraPola, rapikanPola } from './pola.js';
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
  const K = o.ketuk || {}, P = o.pre || 0; song.ketukBar = b => K[b - P] || song.beats;      // jumlah ketukan bar b (bar 2/4 di lagu 4/4 = 2)
  setSections(song, o.sections || []);
  return song;
}
export function setSections(song, list) {
  let acc = 0; const out = [];
  for (const x of list) { if (acc >= song.total) break; const bars = Math.min(x.bars, song.total - acc); if (bars < 1) continue; const o = { name: x.name, bars, note: x.note || '', start: acc, end: acc + bars }; if (x.cue && x.cue !== 'auto') o.cue = x.cue; if (x.klik === false) o.klik = false; if (x.pola) o.pola = x.pola; if (x.oto) o.oto = x.oto; out.push(o); acc += bars; }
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
  if (/^(solo|melodi)/.test(n)) return 'solo';
  if (/^break/.test(n)) return 'break';
  return null;
}

export class Engine {
  constructor(ctx) {
    const c = this.ctx = ctx;
    this.master = c.createGain(); this.master.connect(c.destination); this.limiter = null; this.redam = 1;   // redam = gain limiter terakhir (1 = tidak bekerja)
    this.merger = c.createChannelMerger(2); this.merger.connect(this.master);
    // jalur musik: track → pa → [penggeser tempo] → paOut → master; track In-ear → earTrk → [penggeser tempo] → earOut
    const stereo = g => { g.channelCount = 2; g.channelCountMode = 'explicit'; g.channelInterpretation = 'speakers'; return g; };
    this.pa = stereo(c.createGain()); this.pa.gain.value = 0.62; this.paOut = c.createGain(); this.earTrk = stereo(c.createGain()); this.earOut = c.createGain();
    this.rate = 1; this.lat = 0; this.geser = null; this.tKlik = c.createDelay(1); this.tAba = c.createDelay(1);   // click & aba-aba ditunda sebesar jeda penggeser agar tetap rapat dengan musik
    this.paMono = c.createGain(); this.paMono.channelCount = 1; this.paMono.channelCountMode = 'explicit'; this.paMono.channelInterpretation = 'speakers';
    this.ear = c.createGain(); this.ear.channelCount = 1; this.ear.channelCountMode = 'explicit'; this.ear.channelInterpretation = 'speakers';
    this.clickBus = c.createGain(); this.cueBus = c.createGain();
    this.panKlik = c.createStereoPanner(); this.panAba = c.createStereoPanner();     // pan click & aba-aba: hanya di mode Stereo
    this.aPa = c.createAnalyser(); this.aEar = c.createAnalyser(); this.aPa.fftSize = this.aEar.fftSize = 256;
    this.aClick = c.createAnalyser(); this.aCue = c.createAnalyser(); this.aClick.fftSize = this.aCue.fftSize = 256;
    this.mode = 'split'; this.swap = false; this.route();
    this.clicks = this.klikBawaan = this.makeClicks(); this.pukul = suaraPola(c); this.cueBufs = {};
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
    const kunci = [this.mode, this.swap, this.rate !== 1 && this.geser ? this.geser.ch : 0].join();
    if (kunci === this._rute) return; this._rute = kunci;                  // hanya disusun ulang bila benar-benar berubah (menggeser volume tidak memutus suara)
    for (const n of [this.pa, this.paOut, this.paMono, this.ear, this.earTrk, this.earOut, this.clickBus, this.cueBus, this.panKlik, this.panAba, this.tKlik, this.tAba]) { try { n.disconnect(); } catch (e) { } }
    const g = this.rate !== 1 ? this.geser : null; let klik = this.clickBus, aba = this.cueBus;
    this.clickBus.connect(this.aClick); this.cueBus.connect(this.aCue);
    if (g) {
      this.pa.connect(g.paMasuk); try { g.paKeluar.disconnect(); } catch (e) { } g.paKeluar.connect(this.paOut);
      if (g.earMasuk) { this.earTrk.connect(g.earMasuk); try { g.earKeluar.disconnect(); } catch (e) { } g.earKeluar.connect(this.earOut); }
      this.tKlik.delayTime.value = this.tAba.delayTime.value = this.lat;
      this.clickBus.connect(this.tKlik); this.cueBus.connect(this.tAba); klik = this.tKlik; aba = this.tAba;
    } else { this.pa.connect(this.paOut); this.earTrk.connect(this.earOut); }
    this.paOut.connect(this.paMono); this.paMono.connect(this.aPa); this.ear.connect(this.aEar);
    if (this.mode === 'split') { const L = this.swap ? 1 : 0; this.earOut.connect(this.ear); klik.connect(this.ear); aba.connect(this.ear); this.ear.connect(this.merger, 0, L); this.paMono.connect(this.merger, 0, 1 - L); }
    else { this.paOut.connect(this.master); this.earOut.connect(this.master); klik.connect(this.panKlik); this.panKlik.connect(this.master); aba.connect(this.panAba); this.panAba.connect(this.master); }
    if (this.limiter) this.limiter.port.postMessage({ gabung: this.mode !== 'split' });
    for (const t of this.tracks || []) this.sambungTrack(t);
  }
  /** Limiter di ujung (setelah master). Bila worklet galat, jalur kembali langsung ke output. */
  async pasangLimiter(on) {
    if (this.limiter) { this.limiter.port.postMessage({ on }); if (!on) this.redam = 1; return true; }
    if (!on || !this.ctx.audioWorklet) return false;
    await this.ctx.audioWorklet.addModule('js/limiter-worklet.js'); if (this.limiter) return true;
    const n = new AudioWorkletNode(this.ctx, 'mme-limiter', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2], channelCount: 2, channelCountMode: 'explicit', channelInterpretation: 'speakers', processorOptions: { gabung: this.mode !== 'split' } });
    n.port.onmessage = e => { this.redam = e.data; };
    n.onprocessorerror = () => { try { this.master.disconnect(n); } catch (e) { } this.master.connect(this.ctx.destination); this.limiter = null; this.redam = 1; };
    try { this.master.disconnect(this.ctx.destination); } catch (e) { } this.master.connect(n); n.connect(this.ctx.destination); this.limiter = n; return true;
  }
  /** Ubah tempo main (1 = asli). Bila sedang main, lanjut dari bar yang sedang terdengar tanpa count-in. */
  async aturTempo(r) {
    r = Math.max(0.5, Math.min(1.25, +r || 1)); const minta = this._minta = (this._minta || 0) + 1, ch = this.tracks.some(t => t.output === 'In-ear') ? 4 : 2;
    let g = this.geser;
    if (r !== 1 && (!g || g.ch < ch)) g = await buatPenggeser(this.ctx, ch);
    if (r !== 1) await g.atur(r);
    if (minta !== this._minta) { if (g && g !== this.geser) g.buang(); return; }                  // sudah ada permintaan lebih baru
    if (r === this.rate && g === this.geser) return;
    const jalan = this.playing, p = this.pos(), bar = jalan ? (p && p.kind === 'song' ? p.bar : this.prevBar != null ? this.prevBar : this.startBar) : this.cursor, loop = this.loop, keluar = this.exitReq;
    if (jalan) this.stop();
    const lama = this.geser; this.rate = r;
    if (r === 1) { this.geser = null; this.lat = 0; } else { this.geser = g; this.lat = g.lat; }
    this._rute = null; this.route(); if (lama && lama !== this.geser) lama.buang();
    this.cursor = bar; this.loop = loop; this.exitReq = keluar;
    if (jalan) await this.play({ langsung: true });
  }
  sambungTrack(t) {
    try { t.g.disconnect(); } catch (e) { } try { if (t.p) t.p.disconnect(); } catch (e) { }
    t.g.connect(t.a);
    if (this.mode === 'split') { t.g.connect(t.output === 'In-ear' ? this.earTrk : this.pa); return; }
    if (!t.p) t.p = this.ctx.createStereoPanner();
    t.p.pan.value = Math.max(-1, Math.min(1, +t.pan || 0));
    t.g.connect(t.p); t.p.connect(t.output === 'In-ear' ? this.earTrk : this.pa);
  }
  /** Pasang EQ track (null = datar). Filter baru dibuat saat pertama kali dipakai. */
  setEq(i, eq, langsung) {
    const t = this.tracks[i]; if (!t) return; t.eq = rapikanEq(eq);
    if (t.eq && !t.q) { t.q = buatEq(this.ctx); aturEq(t.q, t.eq, this.ctx, true); try { t.au.disconnect(); } catch (e) { } t.au.connect(t.q.masuk); t.q.keluar.connect(t.g); return; }
    if (t.q) aturEq(t.q, t.eq, this.ctx, langsung);
  }
  setPan(i, v) { const t = this.tracks[i]; if (!t) return; t.pan = Math.max(-1, Math.min(1, +v || 0)); if (t.p) t.p.pan.setTargetAtTime(t.pan, this.ctx.currentTime, 0.02); }
  makeClicks() {
    const sr = this.ctx.sampleRate, n = Math.floor(sr * 0.05);
    const mk = (f, a) => { const b = this.ctx.createBuffer(1, n, sr), d = b.getChannelData(0); for (let i = 0; i < n; i++) { const t = i / sr; d[i] = a * Math.sin(2 * Math.PI * f * t) * Math.exp(-t * 90) * (1 - Math.exp(-t * 3000)); } return b; };
    return { hi: mk(1760, 0.9), lo: mk(1175, 0.65), sub: mk(880, 0.32) };
  }
  setSong(song) {
    this.stop();
    for (const t of this.tracks) for (const n of [t.g, t.p, t.au].concat(t.q ? t.q.semua : [])) { try { n && n.disconnect(); } catch (e) { } }
    this.song = song;
    this.tracks = song.tracks.map(t => {
      const g = this.ctx.createGain(), au = this.ctx.createGain(), a = this.ctx.createAnalyser(); a.fftSize = 256; au.connect(g);   // au = otomasi per bagian, g = fader
      const tr = Object.assign({}, t, { g, au, a, p: null, q: null, lv: null, vol: t.vol ?? 0.85, mute: !!t.mute, solo: !!t.solo, pan: +t.pan || 0 });
      this.sambungTrack(tr); return tr;
    });
    this.tracks.forEach((t, i) => { if (t.eq) this.setEq(i, t.eq, true); });
    this.applyMix(); this.cursor = 0; this.loop = null;
  }
  setOutput(i, out) { const t = this.tracks[i]; if (!t) return; t.output = out; this.sambungTrack(t); if (out === 'In-ear' && this.rate !== 1 && this.geser && this.geser.ch < 4) this.aturTempo(this.rate).catch(() => { }); }
  applyMix() {
    const any = this.tracks.some(t => t.solo), now = this.ctx.currentTime;
    for (const t of this.tracks) t.g.gain.setTargetAtTime(t.mute || (any && !t.solo) ? 0 : t.vol, now, 0.015);
  }
  secOf(b) { const S = this.song.sections; for (const s of S) if (b >= s.start && b < s.end) return s; return S[S.length - 1]; }
  memMB() { let n = 0; for (const t of this.tracks) n += t.buffer.length * t.buffer.numberOfChannels * 4; return n / 1048576; }
  async play(o = {}) {
    if (this.playing || !this.song) return;
    try { await this.ctx.resume(); } catch (e) { }
    if (this.playing) return;
    for (const t of this.tracks) { t.lv = null; t.ujung = 0; }
    const start = this.cursor, cnt = o.langsung ? 0 : +this.opt.countIn, acap = start === 0 && !o.langsung ? +this.opt.acap : 0, pre = [];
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
    const pra = it.kind === 'pre', nk = pra ? s.beats : s.ketukBar(it.bar), beat = s.barLen(pra ? this.startBar : it.bar) / s.ketukBar(pra ? this.startBar : it.bar) / this.rate, bd = beat * nk, sub = this.opt.sub ? s.sub : 1;
    const klik = it.kind === 'pre' || this.secOf(it.bar).klik !== false;      // click bisa dimatikan per bagian
    if (klik) this.bunyiBar(polaBagian(s, this.secOf(pra ? this.startBar : it.bar)), t, beat, { nk, sub, denganIsi: this.opt.sub, hitungan: pra });
    if (it.kind === 'pre') {
      if (this.opt.hitung === false) { /* count-in click saja (aba-aba dimatikan / pilihan Click saja) */ }
      else if (it.speak === 'full') for (let i = 0; i < Math.min(4, s.beats); i++) this.cue('c' + (i + 1), t + i * beat);
      else if (it.speak === 'half') { this.cue('c1', t); if (s.beats >= 4) this.cue('c2', t + 2 * beat); }
      this.spans.push({ t0: t, t1: t + bd, kind: 'pre', sub: it.sub });
      this.nextItem = this.preQ.length ? this.preQ.shift() : { kind: 'start' };
    } else {
      const b = it.bar;
      if (!this.run || this.run.nextBar !== b) this.startRun(b, t);
      this.run.nextBar = b + 1; this.prevBar = b; this.jadwalOto(b, t, bd);
      this.spans.push({ t0: t, t1: t + bd, kind: 'song', bar: b });
      this.log.push([+t.toFixed(4), b]); if (this.log.length > 400) this.log.shift();
      if (this.opt.cues) for (const [q, k] of this.rencanaAba(b, beat)) this.cue(k, t + q * beat);
      this.nextItem = { kind: 'cont' };
    }
    this.nextTime = t + bd;
  }
  /** Jadwalkan level otomasi untuk bar ini. Perpindahan langsung selesai tepat sebelum ketukan 1; perpindahan pelan naik/turun bar demi bar. */
  jadwalOto(b, t, bd) {
    const S = this.song.sections, sec = this.secOf(b), i = S.indexOf(sec), k = b - sec.start, now = this.ctx.currentTime;
    for (const tr of this.tracks) {
      const { v, f } = levelOto(sec, tr.id), g = tr.au.gain;
      if (tr.lv == null) { tr.lv = levelAwal(S, i, k, tr.id); g.cancelScheduledValues(0); g.setValueAtTime(tr.lv, Math.max(now, t - 0.05)); }
      if (tr.lv === v) continue;
      const sisa = f - k;
      if (sisa > 0) { const ke = sisa === 1 ? v : tr.lv + (v - tr.lv) / sisa; g.setValueAtTime(tr.lv, Math.max(now, t)); g.linearRampToValueAtTime(ke, t + bd); tr.lv = ke; tr.ujung = t + bd; }
      else { const rapat = (tr.ujung || 0) > t - 0.03, a = rapat ? Math.max(now, t) : Math.max(now, t - 0.03), z = rapat ? a + 0.012 : Math.max(a + 0.004, t - 0.006); g.setValueAtTime(tr.lv, a); g.linearRampToValueAtTime(v, z); tr.lv = v; }
    }
  }
  /** Otomasi diedit saat lagu jalan: langsung ikut di bagian yang sedang main. */
  segarkanOto() {
    if (!this.playing || this.prevBar == null) return;
    const now = this.ctx.currentTime, sec = this.secOf(this.prevBar);
    for (const tr of this.tracks) { const { v } = levelOto(sec, tr.id); if (tr.lv === v) continue; const g = tr.au.gain, x = g.value; g.cancelScheduledValues(now); g.setValueAtTime(x, now); g.linearRampToValueAtTime(v, now + 0.05); tr.lv = v; }
  }
  /** Bar-bar yang akan dimainkan setelah bar b (memperhitungkan lompat, loop, dan keluar vamp). */
  depan(b, n) {
    const T = this.song.total, L = []; let c = b, jump = this.jump, loop = this.loop, keluar = this.exitReq;
    while (L.length < n) {
      let x;
      if (jump != null) { x = jump; jump = null; }
      else if (loop && keluar) { x = loop.end < T ? loop.end : null; loop = null; }
      else if (loop) x = c + 1 >= loop.end || c + 1 < loop.start ? loop.start : c + 1;
      else x = c + 1 < T ? c + 1 : null;
      if (x == null) break; L.push(x); c = x;
    }
    return L;
  }
  /** Aba-aba yang jatuh di bar b: [[ketukan ke-, suara]].
   *  "Kata saja": nama bagian di ketukan 1 bar terakhir. "Nama + hitungan": nama satu bar lebih awal, lalu hitungan PENUH
   *  1-2-3-4 (mengikuti birama) tepat sebelum bagian dimulai, juga bila bar sebelumnya bar pendek 2/4. */
  rencanaAba(b, beat) {
    const s = this.song, B = [b].concat(this.depan(b, 4)), o = [0], isi = s.ketukBar(b), out = [], n = Math.min(4, s.beats);
    for (let k = 1; k < B.length; k++) o[k] = o[k - 1] + s.ketukBar(B[k - 1]);
    const taruh = (q, k) => { if (q > -1e-6 && q < isi - 1e-6) out.push([q, k]); };
    for (let k = 1; k < B.length; k++) {
      if (!s.starts.has(B[k])) continue;
      const key = this.cueFor(this.secOf(B[k])); if (!key) continue;
      if (key !== 'hitung' && this.opt.gaya !== 'katahitung') { taruh(o[k - 1], key); continue; }
      const mulai = o[k] - s.beats; for (let i = 0; i < n; i++) taruh(mulai + i, 'c' + (i + 1));
      if (key === 'hitung') continue;
      let m = -1; for (let j = 0; j < k; j++) if (o[j] <= mulai - 1) m = j; if (m < 0) continue;      // tidak ada bar sebelum hitungan: hitungan saja
      const pj = (this.cueBufs[key] || {}).duration || 0; if (m > 0 && (mulai - o[m]) * beat < pj + 0.05) m--;
      let tabrak = false; for (let j = m + 1; j < k; j++) if (s.starts.has(B[j]) && this.cueFor(this.secOf(B[j]))) tabrak = true;   // bar itu dipakai menghitung bagian lain (bagian 1 bar)
      if (!tabrak) taruh(o[m], key);
    }
    return out;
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
    const c = this.ctx, s = this.song, old = this.run, now = c.currentTime, r = this.rate, run = { nextBar: b, items: [] };
    let when = old ? t - XF / 2 : t, off = s.barT[b] - (old ? XF / 2 * r : 0);      // off = detik di audio asli
    if (when < now) { off += (now - when) * r; when = now; }
    if (off < 0) { when -= off / r; off = 0; }
    for (const tr of this.tracks) {
      const src = c.createBufferSource(), g = c.createGain(); src.buffer = tr.buffer; if (r !== 1) src.playbackRate.value = r; src.connect(g); g.connect(tr.au);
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
  /** Click satu bar menurut pola (lihat pola.js); pola kosong = 1-2-3-4 biasa dengan ketukan kecil lagu. */
  bunyiBar(pola, t, beat, o) { for (const [q, k, v] of isiBar(pola, o)) this.shot(this.clicks[k] || this.pukul[k], t + q * beat, this.clickBus, v); }
  shot(buf, t, bus, keras = 1) {
    const c = this.ctx; if (!buf) return; if (t < c.currentTime) t = c.currentTime;
    const s = c.createBufferSource(); s.buffer = buf;
    if (keras === 1) s.connect(bus); else { const g = c.createGain(); g.gain.value = keras; s.connect(g); g.connect(bus); }
    s.start(t); this.shots.push({ s, t, end: t + buf.duration });
  }
  cue(k, t) { this.shot(this.cueBufs[k], t, this.cueBus); }
  /** Aba-aba untuk satu bagian: pilihan manual (cue) atau otomatis dari namanya. */
  cueFor(sec) {
    if (!sec) return null; if (sec.cue === 'none') return null; if (sec.cue && sec.cue !== 'auto') return sec.cue;
    const k = cueKey(sec.name); if ((k === 'solo' || k === 'break') && !(this.cueBufs && this.cueBufs[k])) return null;   // hanya ada di paket suara
    if (!k || !this.cueBufs || !Object.keys(this.cueBufs).length || this.cueBufs[k] || !/\d$/.test(k)) return k;
    return k.replace(/\d+$/, '');             // nomor tanpa suara (mis. Verse 5) → kata saja
  }
  /** Dengar click sekarang (pratinjau). Tanpa pola: satu bar polos; dengan pola: dua bar di tempo lagu. */
  cobaKlik(pola, bpm) {
    try { this.ctx.resume(); } catch (e) { }
    for (const x of this.contoh || []) { try { x.stop(); } catch (e) { } } const mulai = this.shots.length, P = rapikanPola(pola), t = this.ctx.currentTime + 0.05, b = bpm ? 60 / bpm / (this.rate || 1) : 0.45;
    for (let k = 0; k < (pola != null ? 2 : 1); k++) this.bunyiBar(P, t + k * 4 * b, b, { nk: 4, sub: pola != null ? (this.song && this.song.sub) || 1 : 2, denganIsi: this.opt.sub });
    this.contoh = this.shots.slice(mulai).map(x => x.s);
  }
  /** Dengar satu aba-aba sekarang (pratinjau di editor). */
  coba(k) { try { this.ctx.resume(); } catch (e) { } const t = this.ctx.currentTime + 0.05, b = 0.42; if (k === 'hitung') { for (let i = 0; i < 4; i++) this.cue('c' + (i + 1), t + i * b); } else if (k) { this.cue(k, t); if (this.opt.gaya === 'katahitung') { const m = Math.max(2, Math.ceil(((this.cueBufs[k] || {}).duration || 0) / b)); for (let i = 0; i < 4; i++) this.cue('c' + (i + 1), t + (m + i) * b); } } }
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
    const c = this.ctx, t = c.currentTime - (c.outputLatency || 0) - this.lat;
    for (const x of this.spans) if (t >= x.t0 && t < x.t1) { const f = (t - x.t0) / (x.t1 - x.t0); return Object.assign({}, x, { f, beat: Math.floor(f * (x.kind === 'song' ? this.song.ketukBar(x.bar) : this.song.beats)) }); }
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
/** Ketukan 1 & bar pendek (2/4) dari pergantian chord. Gagal/terlalu lama → hasil analisis tempo saja. */
function cariKetukan1(mono, A) {
  const off = A.beats.findIndex(t => t >= 0), bt = A.beats.slice(Math.max(0, off)); if (off < 0 || bt.length < 48) return Promise.resolve(A);
  return new Promise(res => {
    let w; const selesai = () => { clearTimeout(tm); try { w.terminate(); } catch (e) { } res(A); }, tm = setTimeout(() => selesai(), 60000);
    try {
      w = new Worker('js/chord-worker.js'); w.onerror = selesai;
      w.onmessage = e => { const h = e.data.ok && e.data.hasil; if (h && h.down >= 0) { A.down = h.down + off; A.potong = h.potong.map(q => q + off); } selesai(); };
      const x = new Float32Array(mono.data); w.postMessage({ x, sr: mono.sr, beatT: Float64Array.from(bt.concat([2 * bt[bt.length - 1] - bt[bt.length - 2]])), beatsPerBar: 4, op: { cariKetukan: true } }, [x.buffer]);
    } catch (e) { selesai(); }
  });
}
/** Analisis lagu: tempo & ketukan, lalu ketukan 1 dan bar pendek (lagu bertriol/6-8 dilewati). */
export async function runAnalysis(mono, opt) { const A = await analisisTempo(mono, opt); return A.compound ? A : cariKetukan1(mono, A); }
/** Analisis tempo & ketukan di Web Worker (cadangan: thread utama) */
function analisisTempo(mono, opt) {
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
  return { sr: A.sr, firstSound: A.firstSound, lastSound: A.lastSound, duration: A.duration, pulseBpm: A.pulseBpm, compound: A.compound, steady: A.steady, maxDev: A.maxDev, segs: A.segs, beats: A.beats.map(v => +v.toFixed(4)), down: A.down, v: A.v, potong: A.potong && A.potong.length ? A.potong : undefined };
}
/** Puncak gelombang (untuk lajur track) */
export function puncak(buf, n) {
  const ch = buf.getChannelData(0), per = Math.max(1, Math.floor(ch.length / n)), out = new Float32Array(n);
  for (let i = 0; i < n; i++) { let m = 0; const a = i * per, b = Math.min(ch.length, a + per); for (let j = a; j < b; j += 4) { const v = Math.abs(ch[j]); if (v > m) m = v; } out[i] = m; }
  return out;
}
