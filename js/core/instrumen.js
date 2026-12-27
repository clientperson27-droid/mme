/* Instrumen virtual untuk Iringan otomatis: sampel FluidR3 GM (Frank Wen, lisensi MIT) + efek WebAudio, dirender offline jadi track audio.
   Gitar distorsi dibuat dari sampel gitar bersih: power chord dijumlahkan dulu, baru masuk distorsi dan "kabinet", seperti ampli sungguhan. */
const SR = 44100, DIR = new URL('../../audio/instrumen/', import.meta.url).href;
let PETA = null; const BUF = new Map();

async function ambil(nama) {
  if (BUF.has(nama)) return BUF.get(nama);
  const p = (async () => {
    if (!PETA) { const r = await fetch(DIR + 'peta.json'); if (!r.ok) throw new Error('Suara instrumen belum bisa diunduh. Periksa internet.'); PETA = await r.json(); }
    const r = await fetch(DIR + nama + '.mp3'); if (!r.ok) throw new Error('Suara ' + nama + ' belum bisa diunduh. Periksa internet.');
    const b = await new OfflineAudioContext(1, 1, SR).decodeAudioData(await r.arrayBuffer()), d = b.getChannelData(0);
    // ketukan sinkron di 0,05 dtk: geseran dekoder MP3 beda-beda antar browser
    let k = 0, m = 0; for (let i = 0; i < SR * .15; i++) if (Math.abs(d[i]) > m) { m = Math.abs(d[i]); k = i; }
    const geser = m > .2 ? k / SR - .05 : 0;
    return { b, L: PETA[nama].map(([n, o, l]) => ({ n, o: o + geser, l })) };
  })();
  BUF.set(nama, p); p.catch(() => BUF.delete(nama)); return p;
}
const dekat = (S, n, lain) => { const L = S.L.slice().sort((a, b) => Math.abs(a.n - n) - Math.abs(b.n - n)); return L[lain && L[1] && Math.abs(L[1].n - n) <= 3 ? 1 : 0]; };
function gema(oc, dur, terang) {   // ruang buatan: derau yang meluruh
  const n = Math.floor(SR * dur), b = oc.createBuffer(2, n, SR); let s = 9; const r = () => { s = s * 16807 % 2147483647; return s / 1073741823.5 - 1; };
  for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); let y = 0; for (let i = 0; i < n; i++) { const t = i / n; y += (r() - y) * (terang * (1 - t) + .06); d[i] = y * Math.pow(1 - t, 2.6) * (i < 300 ? i / 300 : 1); } }
  const v = oc.createConvolver(); v.buffer = b; return v;
}
const EQ = (oc, type, f, g = 0, Q = .8) => { const x = oc.createBiquadFilter(); x.type = type; x.frequency.value = f; x.gain.value = g; x.Q.value = Q; return x; };
const G = (oc, v) => { const g = oc.createGain(); g.gain.value = v; return g; };
const rantai = (...n) => { for (let i = 0; i + 1 < n.length; i++) n[i].connect(n[i + 1]); return n[0]; };
function kurva(k, bias = 0) { const n = 4096, c = new Float32Array(n), o = Math.tanh(bias * k); for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; c[i] = (Math.tanh((x + bias) * k) - o) * .92; } return c; }
function bunyi(oc, S, L, e, ke, { rate = 1, vol = 1, serang = .002, lepas = .05, maks = 1e9 } = {}) {
  const s = oc.createBufferSource(), g = oc.createGain(), r = rate, d = Math.min(e.d == null ? L.l : e.d, L.l / r, maks); s.buffer = S.b; s.playbackRate.value = r;
  const v = vol, t = e.t; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + serang); g.gain.setValueAtTime(v, t + Math.max(serang, d)); g.gain.linearRampToValueAtTime(0, t + Math.max(serang, d) + lepas);
  s.connect(g); g.connect(ke); s.start(t, L.o, Math.min(L.l, (d + lepas + .01) * r));
}

/** Tiap kombinasi senar yang sama dirender sekali saja ("cap"), lalu dipakai ulang: jauh lebih cepat daripada menjadwalkan tiap senar. */
async function buatCap(E, S, { lain = false, det = 1, sela = .011, dur = 2.6 } = {}) {
  const K = new Map(), kunci = e => e.s.join() + (e.naik ? 'u' : ''); for (const e of E) { const k = kunci(e), d = Math.min(dur, e.d + .1); K.set(k, { s: e.s, d: Math.max(d, K.has(k) ? K.get(k).d : 0) }); }
  if (!K.size) return null;
  let t = .05; for (const x of K.values()) { x.o = t; t += x.d + .15; }
  const oc = new OfflineAudioContext(1, Math.ceil(t * SR), SR), L = new Map();
  for (const [k, x] of K) { x.s.forEach((n, j) => { const q = dekat(S, n, lain); bunyi(oc, S, q, { t: x.o + j * sela, d: x.d - j * sela }, oc.destination, { rate: Math.pow(2, (n - q.n) / 12) * det, vol: .5 * (sela ? 1 - j * .05 : 1), serang: .0015, lepas: .03 }); }); L.set(k, { o: x.o, l: x.d }); }
  return { b: await oc.startRendering(), cari: e => L.get(kunci(e)) };
}
const POT = { kick: [0, 1.0], kick2: [0, .9], snare: [.04, .92], snare2: [.04, .8], rim: [.05, .7], hat: [.3, .34], hato: [.3, .27], hatp: [.3, .3], tom1: [-.3, .8], tom2: [0, .85], tom3: [.38, .95], crash: [-.4, .42], crash2: [.45, .36], ride: [.4, .42], bell: [.4, .4], china: [.5, .4], tamb: [.25, .4], clap: [0, .8], msnare: [-.08, .8], mkick: [.08, .95], shaker: [.3, .4], conga1: [-.2, .6], conga2: [.2, .6] };
async function rDrum(oc, E, keluar, band) {
  const S = await ambil('drum'), M = new Map(S.L.map(x => [x.n, x])), bus = G(oc, .8), pan = {};
  const komp = oc.createDynamicsCompressor(); komp.threshold.value = -16; komp.ratio.value = 4; komp.attack.value = .012; komp.release.value = .12;
  const kotor = oc.createWaveShaper(); kotor.curve = kurva(1.05); const rv = gema(oc, band ? 1.5 : .8, .5), ks = G(oc, band ? .24 : .08);
  rantai(bus, komp, kotor, EQ(oc, 'lowshelf', 90, 2), EQ(oc, 'peaking', 380, -3, .9), EQ(oc, 'highshelf', 6500, -2.5), keluar); rantai(bus, EQ(oc, 'highpass', 180), ks, rv, keluar);
  for (const e of E) {
    const L = M.get(e.p); if (!L) continue; const [pn, g] = POT[e.p] || [0, .7]; if (!pan[e.p]) { pan[e.p] = oc.createStereoPanner(); pan[e.p].pan.value = pn; pan[e.p].connect(bus); }
    const pelan = e.v < .6 && /snare/.test(e.p); let ke = pan[e.p]; if (pelan) { ke = EQ(oc, 'lowpass', 3500 + e.v * 6000); ke.connect(pan[e.p]); }
    let maks = 1e9; if (e.p === 'hato') { for (let j = E.indexOf(e) + 1; j < Math.min(E.length, E.indexOf(e) + 40); j++) if (E[j].t > e.t + .02 && /^hat/.test(E[j].p)) { maks = E[j].t - e.t; break; } }
    bunyi(oc, S, L, { t: e.t, d: maks }, ke, { vol: g * Math.pow(e.v, 1.3), rate: 1 + (e.t * 977 % 1 - .5) * .012, serang: .0005, lepas: .03 });
  }
}
/* Respons kabinet 4x12 (Hz, dB): tebal di 110-250, tetap berisi di mid, menonjol di 2-3 kHz, lalu jatuh curam di atas 4,5 kHz supaya distorsi tidak mendesis. */
const KABINET = [[20, -40], [55, -16], [80, -4], [110, 2.5], [160, 2.5], [250, .5], [400, -2], [650, -1], [1000, 0], [1500, 1.2], [2200, 4], [2900, 4.5], [3600, 3.2], [4300, 0], [5200, -8], [6800, -21], [9500, -38], [22050, -70]];
let KAB = null;
/** Kurva respons → impuls fase minimum 1024 sampel (lewat cepstrum), dipakai sebagai convolver seperti IR kabinet. */
function impulsKabinet() {
  if (KAB) return KAB; const N = 2048, C = new Float64Array(N), S = new Float64Array(N); for (let i = 0; i < N; i++) { C[i] = Math.cos(2 * Math.PI * i / N); S[i] = Math.sin(2 * Math.PI * i / N); }
  const L = new Float64Array(N); for (let k = 0; k <= N / 2; k++) { const f = Math.max(20, k * SR / N); let j = 1; while (j < KABINET.length - 1 && KABINET[j][0] < f) j++; const [f0, a] = KABINET[j - 1], [f1, b] = KABINET[j], x = Math.log(f / f0) / Math.log(f1 / f0), riak = f > 300 && f < 5000 ? 1.1 * Math.sin(f / 210) + .8 * Math.sin(f / 87 + 1) : 0; L[k] = L[(N - k) % N] = (a + (b - a) * x + riak) / 20 * Math.LN10; }
  const c = new Float64Array(N); for (let n = 0; n <= N / 2; n++) { let s = 0; for (let k = 0; k < N; k++) s += L[k] * C[k * n % N]; c[n] = s / N * (n === 0 || n === N / 2 ? 1 : 2); }
  const X = new Float64Array(N), Y = new Float64Array(N); for (let k = 0; k <= N / 2; k++) { let r = 0, m = 0; for (let n = 0; n <= N / 2; n++) { const q = k * n % N; r += c[n] * C[q]; m -= c[n] * S[q]; } const e = Math.exp(r); X[k] = e * Math.cos(m); Y[k] = e * Math.sin(m); if (k && k < N / 2) { X[N - k] = X[k]; Y[N - k] = -Y[k]; } }
  KAB = new Float32Array(1024); for (let n = 0; n < 1024; n++) { let s = 0; for (let k = 0; k < N; k++) { const q = k * n % N; s += X[k] * C[q] - Y[k] * S[q]; } KAB[n] = s / N * (n > 700 ? (1024 - n) / 324 : 1); }
  return KAB;
}
/** Ampli gain tinggi: pickup humbucker + boost mid → dua tahap distorsi → tone → kabinet. Tebal dan rapat, bukan nyaring. */
function ampli(oc, B, L) {
  const masuk = G(oc, L ? .8 : .6), mPm = G(oc, .8), g1 = G(oc, L ? 2.6 : 2.2), s1 = oc.createWaveShaper(), s2 = oc.createWaveShaper(), kab = oc.createConvolver(), ib = oc.createBuffer(1, 1024, SR), akhir = G(oc, .4);
  s1.curve = kurva(L ? 7 : 6, .07); s2.curve = kurva(L ? 5 : 4.5, -.05); s1.oversample = '4x'; s2.oversample = '2x'; ib.copyToChannel(impulsKabinet(), 0); kab.normalize = false; kab.buffer = ib;
  rantai(masuk, EQ(oc, 'highpass', L ? 170 : 92, 0, .7), EQ(oc, 'peaking', L ? 950 : B ? 620 : 720, L ? 7 : 6, .6), EQ(oc, 'lowpass', 4200, 0, .6), g1);
  rantai(mPm, EQ(oc, 'highpass', 70, 0, .7), EQ(oc, 'peaking', 115, 1.5, 1), EQ(oc, 'peaking', 900, 9, .5), EQ(oc, 'lowpass', 4500, 0, .6), g1);
  rantai(g1, s1, EQ(oc, 'highpass', L ? 150 : 85, 0, .6), EQ(oc, 'peaking', 800, 2, .7), EQ(oc, 'lowpass', 5200, 0, .6), G(oc, 1.1), s2, EQ(oc, 'lowshelf', 140, L ? 0 : 3), EQ(oc, 'peaking', B ? 480 : 400, L ? 0 : -2, .8), EQ(oc, 'peaking', L ? 1500 : 1250, L ? 3 : 1, .8), kab, EQ(oc, 'highpass', L ? 150 : 72, 0, .8), akhir);
  return { masuk, mPm, akhir };
}
/** Satu nada gitar melodi: 'geser' = masuk dari setengah nada di bawah, nada panjang bergetar (vibrato) setelah 0,18 dtk. */
function nadaLead(oc, S, e, ke) {
  const x = dekat(S, e.n), r = Math.pow(2, (e.n - x.n) / 12), s = oc.createBufferSource(), g = oc.createGain(), d = Math.min(e.d, x.l / r), t = e.t; s.buffer = S.b; s.playbackRate.value = r;
  if (e.a === 'geser') { s.playbackRate.setValueAtTime(r * .944, t); s.playbackRate.linearRampToValueAtTime(r, t + .055); }
  if (d > .38) { const lf = oc.createOscillator(), lg = oc.createGain(); lf.frequency.value = 5.6; lg.gain.setValueAtTime(0, t + .18); lg.gain.linearRampToValueAtTime(r * .011, t + .36); lf.connect(lg); lg.connect(s.playbackRate); lf.start(t); lf.stop(t + d + .05); }
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(e.v, t + .002); g.gain.setValueAtTime(e.v, t + Math.max(.002, d)); g.gain.linearRampToValueAtTime(0, t + Math.max(.002, d) + .025); s.connect(g); g.connect(ke); s.start(t, x.o, Math.min(x.l, (d + .04) * r * 1.02));
}
/** Ritem direkam dua lapis tiap sisi (nada, waktu, dan setelan ampli sedikit beda), seperti dobel take di studio: tebal tanpa keras. */
async function rGitar(oc, E, keluar, jenis) {
  if (jenis === 'lead') return lapisGitar(oc, E, keluar, jenis, 0);
  await lapisGitar(oc, E, keluar, jenis, 0); await lapisGitar(oc, E.map((e, i) => Object.assign({}, e, { t: Math.max(0, e.t + .007 + (i * 7919 % 17 - 8) * .0008), v: e.v * (.92 + (i * 31 % 9) * .015) })), keluar, jenis, 1);
}
async function lapisGitar(oc, E, keluar, jenis, lapis) {
  const S = await ambil('gitar'), Mt = await ambil('mute'), B = (jenis === 'gitarB') !== !!lapis, L = jenis === 'lead', sisi = jenis === 'gitarB' ? 1 : -1, { masuk, mPm, akhir } = ampli(oc, B, L), pn = oc.createStereoPanner(); pn.pan.value = L ? .12 : sisi * (lapis ? .6 : 1);
  rantai(akhir, G(oc, lapis ? .75 : 1), pn, keluar);
  if (L) { const dl = oc.createDelay(1), fb = G(oc, .28), w = G(oc, .2); dl.delayTime.value = .32; rantai(akhir, dl, fb, dl); rantai(dl, EQ(oc, 'lowpass', 2600), w, keluar); const rv = gema(oc, 1.2, .4); rantai(akhir, G(oc, .13), rv, keluar); } else { const rv = gema(oc, .3, .45); rantai(akhir, G(oc, .05), rv, keluar); }
  const det = L ? 1 : (B ? 1.0026 : .9988) * (lapis ? 1.0016 : 1), PM = E.filter(e => e.a === 'pm'), LP = E.filter(e => e.s && e.a !== 'pm'), C1 = LP.length ? await buatCap(LP, S, { lain: B, det, sela: 0 }) : null, C2 = PM.length ? await buatCap(PM, Mt, { lain: B, det, sela: 0, dur: .5 }) : null;
  for (const e of E) {
    const pm = e.a === 'pm';
    if (e.s) { const C = pm ? C2 : C1; bunyi(oc, C, C.cari(e), e, pm ? mPm : masuk, { vol: (pm ? 2.5 : 1.6) * e.v, lepas: pm ? .035 : .02 }); }
    else if (L) nadaLead(oc, S, e, masuk);
    else { const x = dekat(S, e.n, B); bunyi(oc, S, x, e, masuk, { rate: Math.pow(2, (e.n - x.n) / 12) * det, vol: .8 * e.v, serang: .0015, lepas: .02 }); }
  }
}
async function rNada(oc, E, keluar, sampel, o) {
  const S = await ambil(sampel), bus = G(oc, o.g || .5), pn = oc.createStereoPanner(); pn.pan.value = o.pan || 0;
  let u = bus; for (const f of o.fx ? o.fx(oc) : []) { u.connect(f); u = f; } u.connect(pn); pn.connect(keluar);
  if (o.rv) { const rv = gema(oc, o.rv[0], .4); rantai(u, G(oc, o.rv[1]), rv, keluar); }
  for (const e of E) { if (e.s) { bunyi(oc, o.cap, o.cap.cari(e), e, bus, { vol: 2 * Math.pow(e.v, 1.2), lepas: o.lepas || .08 }); continue; } const x = dekat(S, e.n); bunyi(oc, S, x, e, bus, { rate: Math.pow(2, (e.n - x.n) / 12), vol: Math.pow(e.v, 1.2), serang: o.serang || .003, lepas: o.lepas || .08 }); }
}
async function rHiasan(oc, E, keluar) {
  const S = await ambil('drum'), M = new Map(S.L.map(x => [x.n, x])), rv = gema(oc, 2.2, .4), ks = G(oc, .3), bus = G(oc, .7); bus.connect(keluar); rantai(ks, rv, keluar);
  const nz = oc.createBuffer(2, SR * 4, SR); let s = 5; for (let c = 0; c < 2; c++) { const d = nz.getChannelData(c); for (let i = 0; i < d.length; i++) { s = s * 16807 % 2147483647; d[i] = s / 1073741823.5 - 1; } }
  const L = M.get('crash'), bl = Math.floor(L.l * SR), blk = oc.createBuffer(1, bl, SR), a = blk.getChannelData(0), b = S.b.getChannelData(0), o0 = Math.floor(L.o * SR); for (let i = 0; i < bl; i++) a[i] = b[o0 + bl - 1 - i] || 0;
  for (const e of E) {
    if (e.p === 'riser') { const n = oc.createBufferSource(), f = oc.createBiquadFilter(), g = oc.createGain(); n.buffer = nz; n.loop = true; f.type = 'bandpass'; f.Q.value = 1.4; f.frequency.setValueAtTime(350, e.t); f.frequency.exponentialRampToValueAtTime(6500, e.t + e.d); g.gain.setValueAtTime(.004, e.t); g.gain.exponentialRampToValueAtTime(.34 * e.v, e.t + e.d - .02); g.gain.linearRampToValueAtTime(0, e.t + e.d + .01); rantai(n, f, g, bus); g.connect(ks); n.start(e.t); n.stop(e.t + e.d + .05); }
    else if (e.p === 'rcrash') { const n = oc.createBufferSource(), g = oc.createGain(), d = Math.min(e.d, blk.duration); n.buffer = blk; g.gain.setValueAtTime(0, e.t + e.d - d); g.gain.linearRampToValueAtTime(.5 * e.v, e.t + e.d); rantai(n, g, bus); n.start(e.t + e.d - d, blk.duration - d); }
    else if (e.p === 'boom') { const n = oc.createOscillator(), g = oc.createGain(); n.frequency.setValueAtTime(110, e.t); n.frequency.exponentialRampToValueAtTime(36, e.t + .5); g.gain.setValueAtTime(0, e.t); g.gain.linearRampToValueAtTime(.6 * e.v, e.t + .008); g.gain.exponentialRampToValueAtTime(.002, e.t + e.d); rantai(n, g, bus); n.start(e.t); n.stop(e.t + e.d + .05); }
    else { const x = M.get(e.p); if (!x) continue; const p = oc.createStereoPanner(); p.pan.value = e.p === 'tamb' ? .45 : 0; p.connect(bus); if (e.p === 'clap') p.connect(ks); bunyi(oc, S, x, { t: e.t }, p, { vol: (POT[e.p] || [0, .6])[1] * e.v, serang: .0005 }); }
  }
}
const komp = (oc, th, r) => { const k = oc.createDynamicsCompressor(); k.threshold.value = th; k.ratio.value = r; k.attack.value = .008; k.release.value = .15; return k; };
const RESEP = {
  hiasan: (oc, E, k) => rHiasan(oc, E, k), drum: (oc, E, k) => rDrum(oc, E, k, false), marching: (oc, E, k) => rDrum(oc, E, k, true),
  gitarA: (oc, E, k) => rGitar(oc, E, k, 'gitarA'), gitarB: (oc, E, k) => rGitar(oc, E, k, 'gitarB'), lead: (oc, E, k) => rGitar(oc, E, k, 'lead'),
  bass: (oc, E, k) => rNada(oc, E, k, 'bass', { g: .75, lepas: .03, fx: c => { const w = c.createWaveShaper(); w.curve = kurva(2.4, .05); w.oversample = '2x'; return [EQ(c, 'highpass', 35), w, EQ(c, 'peaking', 800, 3, .8), EQ(c, 'lowpass', 4200), komp(c, -18, 4)]; } }),
  // dua petikan kiri-kanan yang sedikit beda waktu & nada, seperti direkam dua kali
  akustik: async (oc, E, k) => { const S = await ambil('akustik'); for (const s of [-1, 1]) await rNada(oc, s < 0 ? E : E.map((e, i) => Object.assign({}, e, { t: Math.max(0, e.t + .009 + (i * 7919 % 13 - 6) * .0009), v: e.v * (.9 + (i * 31 % 7) * .02) })), k, 'akustik', { cap: await buatCap(E.filter(e => e.s), S, { lain: s > 0, det: s > 0 ? 1.0023 : 1 }), g: .42, pan: s * .62, lepas: .05, rv: [.7, .06], fx: c => [EQ(c, 'highpass', 130), EQ(c, 'peaking', 260, -4), EQ(c, 'peaking', 3200, 2.5, .8), EQ(c, 'highshelf', 7000, 4), komp(c, -20, 3)] }); },
  brass: async (oc, E, k) => { await rNada(oc, E, k, 'brass', { g: .34, serang: .012, rv: [1.6, .22], fx: c => [EQ(c, 'highpass', 140), EQ(c, 'peaking', 2500, 2), komp(c, -20, 3)] }); await rNada(oc, E.filter(e => e.n >= 62), k, 'trompet', { g: .2, pan: .2, serang: .01, rv: [1.6, .2] }); },
  string: (oc, E, k) => rNada(oc, E, k, 'string', { g: .32, serang: .09, lepas: .3, rv: [2, .3], fx: c => [EQ(c, 'highpass', 180)] }),
  piano: (oc, E, k) => rNada(oc, E, k, 'piano', { g: .42, pan: .12, lepas: .18, rv: [1.1, .12], fx: c => [EQ(c, 'highpass', 70), EQ(c, 'highshelf', 4000, 2), komp(c, -20, 2.5)] }),
  organ: (oc, E, k) => rNada(oc, E, k, 'organ', { g: .3, pan: .2, lepas: .03, rv: [.7, .1], fx: c => [EQ(c, 'highpass', 160), EQ(c, 'lowpass', 4500)] }),
  lyra: (oc, E, k) => rNada(oc, E, k, 'lyra', { g: .34, pan: -.25, lepas: .4, rv: [1.6, .25] })
};
/** RMS bagian yang berbunyi (dBFS) yang dituju tiap track, supaya seimbang tanpa menyentuh mixer. */
const TUJU = { drum: -17, marching: -20, bass: -19, gitarA: -22, gitarB: -22, lead: -21, akustik: -22, brass: -23, string: -28, piano: -23, organ: -25, lyra: -29, hiasan: -27 };

/** Render satu instrumen → AudioBuffer stereo sepanjang lagu. */
export async function renderTrack(nama, not, dur) {
  const oc = new OfflineAudioContext(2, Math.ceil(dur * SR), SR), k = G(oc, 1); k.connect(oc.destination);
  await RESEP[nama](oc, not.filter(e => e.t < dur - .02), k);
  const b = await oc.startRendering(), L = b.getChannelData(0), R = b.getChannelData(1), blok = SR * .4 | 0; let s = 0, n = 0, mx = 0;
  for (let i = 0; i + blok < L.length; i += blok) { let x = 0; for (let j = i; j < i + blok; j++) { x += L[j] * L[j] + R[j] * R[j]; const a = Math.max(Math.abs(L[j]), Math.abs(R[j])); if (a > mx) mx = a; } x /= 2 * blok; if (x > 1e-5) { s += x; n++; } }
  if (n) { let g = Math.pow(10, TUJU[nama] / 20) / Math.sqrt(s / n); if (mx * g > .97) g = .97 / mx; for (const d of [L, R]) for (let i = 0; i < d.length; i++) d[i] *= g; }
  return b;
}
export const instrumenSiap = () => !!PETA;
