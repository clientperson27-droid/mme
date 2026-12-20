/* Pemisah instrumen (Web Worker) — HT-Demucs 6 stem (Meta, MIT) versi ONNX yang bisa jalan di WebGPU (kramp/htdemucs-6s-webgpu-onnx).
   Masukan "mix" [1,2,343980] (7,8 dtk stereo 44,1 kHz) → keluaran "stems" [1,6,2,343980]: drums, bass, other, vocals, guitar, piano.
   Lagu diproses per potongan dengan tumpang tindih 25% + bobot segitiga (seperti Demucs apply_model), dinormalisasi seperti demucs.separate.
   Hasil tiap potongan yang sudah final langsung dikodekan ke Opus (WebCodecs) lalu dibungkus Ogg — hemat memori untuk lagu panjang.
   Bila kartu grafis berhenti di tengah jalan (device lost), mesin pindah ke CPU dan potongan itu diulang. */
import * as ort from './ort/ort.webgpu.bundle.min.mjs';
import { OggOpus, wav16 } from './ogg.js';

const SEG = 343980, SR = 44100, OVERLAP = 0.25, NSTEM = 6, STRIDE = Math.floor(SEG * (1 - OVERLAP));
const STEM = [['drums', 'Drum'], ['bass', 'Bass'], ['other', 'Lainnya'], ['vocals', 'Vokal'], ['guitar', 'Gitar'], ['piano', 'Keys']];
const CACHE = 'mme-model-stem-v1';
let sesi = null, backend = '', batal = false, sumber = null, jedaMs = 0;

const URL_WASM = new URL('./ort/ort-wasm-simd-threaded.asyncify.wasm', import.meta.url).href;
ort.env.wasm.wasmPaths = { mjs: new URL('./ort/ort-wasm-simd-threaded.asyncify.mjs', import.meta.url).href, wasm: URL_WASM };
const inti = navigator.hardwareConcurrency || 2;
ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.max(1, Math.min(8, inti > 2 ? inti - 2 : inti)) : 1;
ort.env.logLevel = 'error';
try { ort.env.webgpu.powerPreference = 'high-performance'; } catch (e) { }
const kirim = (o, t) => self.postMessage(o, t || []);

/** Ambil model: dari Cache Storage bila sudah pernah diunduh, kalau belum unduh sambil melapor kemajuan. */
async function ambilModel(url) {
  let c = null; try { c = await caches.open(CACHE); } catch (e) { }
  let res = c ? await c.match(url) : null, dariCache = !!res;
  if (!res) {
    res = await fetch(url, { mode: 'cors' });
    if (!res.ok) throw new Error('Model gagal diunduh (HTTP ' + res.status + ').');
    const total = +res.headers.get('content-length') || 0, rd = res.body.getReader(), parts = []; let n = 0, tLapor = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; const t = performance.now(); if (t - tLapor > 250) { tLapor = t; kirim({ t: 'unduh', diterima: n, total }); } }
    const blob = new Blob(parts); kirim({ t: 'unduh', diterima: n, total: n });
    if (c) { try { await c.put(url, new Response(blob, { headers: { 'content-type': 'application/octet-stream', 'content-length': String(blob.size) } })); } catch (e) { kirim({ t: 'catatan', pesan: 'Model tidak bisa disimpan di perangkat (penyimpanan penuh?), jadi akan diunduh lagi lain kali.' }); } }
    return { buf: await blob.arrayBuffer(), dariCache: false };
  }
  const buf = await res.arrayBuffer(); kirim({ t: 'unduh', diterima: buf.byteLength, total: buf.byteLength, dariCache: true });
  return { buf, dariCache };
}
async function bytesModel() { if (sumber.buf) return sumber.buf; return (await ambilModel(sumber.url)).buf; }
async function buatSesi(buf, pilihan) {
  const opsi = { graphOptimizationLevel: 'all', enableCpuMemArena: false, enableMemPattern: false };
  const urutan = pilihan === 'wasm' ? ['wasm'] : ['webgpu', 'wasm'];
  let galat = null;
  if (!ort.env.wasm.wasmBinary) { const r = await fetch(URL_WASM); if (!r.ok) throw new Error('Mesin WASM gagal dimuat (' + r.status + ').'); ort.env.wasm.wasmBinary = await r.arrayBuffer(); }
  for (const ep of urutan) {
    try {
      if (ep === 'webgpu' && !(self.navigator && navigator.gpu)) throw new Error('WebGPU tidak tersedia di browser ini.');
      const t0 = performance.now();
      sesi = await ort.InferenceSession.create(new Uint8Array(buf), Object.assign({ executionProviders: [ep] }, opsi));
      backend = ep;
      return { backend: ep, msSesi: Math.round(performance.now() - t0), galatWebgpu: galat ? galat.message : '' };
    } catch (e) { galat = e; sesi = null; }
  }
  throw new Error('Model tidak bisa dijalankan: ' + (galat && galat.message || galat));
}
const gpuHilang = e => backend === 'webgpu' && /device (was )?lost|DeviceLost|mapAsync|GPUBuffer|webgpu/i.test(String(e && e.message || e));

function bobotSegitiga() {
  const w = new Float32Array(SEG), h = Math.floor(SEG / 2);
  for (let i = 0; i < h; i++) w[i] = i + 1;
  for (let i = h; i < SEG; i++) w[i] = SEG - i;
  const m = Math.max(h, SEG - h); for (let i = 0; i < SEG; i++) w[i] /= m;
  return w;
}

/** Penulis per stem: kodekan potongan final ke Opus (atau tampung untuk WAV bila AudioEncoder tidak ada). */
function buatPenulis(sr) {
  const adaOpus = typeof AudioEncoder !== 'undefined';
  return STEM.map(() => {
    const p = { e2: 0, n: 0, og: null, galat: null, L: [], R: [] };
    if (adaOpus) {
      p.enc = new AudioEncoder({ output: (c, m) => { if (!p.og) p.og = new OggOpus(2, m && m.decoderConfig && m.decoderConfig.description ? OggOpus.preSkipDari(m.decoderConfig.description) : 312, sr); const b = new Uint8Array(c.byteLength); c.copyTo(b); p.og.tambah(b, Math.round((c.duration || 20000) * 48000 / 1e6)); }, error: e => { p.galat = e; } });
      p.enc.configure({ codec: 'opus', sampleRate: sr, numberOfChannels: 2, bitrate: 112000 });
    }
    p.tulis = (L, R, mulai) => {
      for (let i = 0; i < L.length; i++) p.e2 += L[i] * L[i] + R[i] * R[i];
      p.n += L.length;
      if (p.enc) { const d = new Float32Array(L.length * 2); d.set(L, 0); d.set(R, L.length); p.enc.encode(new AudioData({ format: 'f32-planar', sampleRate: sr, numberOfFrames: L.length, numberOfChannels: 2, timestamp: Math.round(mulai / sr * 1e6), data: d })); }
      else { p.L.push(Float32Array.from(L)); p.R.push(Float32Array.from(R)); }
    };
    p.tutup = async () => {
      if (p.enc) { await p.enc.flush(); p.enc.close(); if (p.galat) throw p.galat; return p.og.selesai(Math.round(p.n * 48000 / sr)); }
      const L = new Float32Array(p.n), R = new Float32Array(p.n); let o = 0; p.L.forEach((x, i) => { L.set(x, o); R.set(p.R[i], o); o += x.length; }); return wav16(L, R, sr);
    };
    return p;
  });
}

async function pisah(L, R, pilihan) {
  const total = L.length, nSeg = total <= SEG ? 1 : Math.ceil((total - SEG) / STRIDE) + 1;
  let jum = 0, eMix = 0; for (let i = 0; i < total; i++) { jum += (L[i] + R[i]) * .5; eMix += L[i] * L[i] + R[i] * R[i]; }
  const rata = jum / total; let v = 0;
  for (let i = 0; i < total; i++) { const d = (L[i] + R[i]) * .5 - rata; v += d * d; }
  let sb = Math.sqrt(v / Math.max(1, total - 1)); if (!(sb > 1e-8)) sb = 1;
  const pen = buatPenulis(SR), w = bobotSegitiga(), masuk = new Float32Array(2 * SEG);
  const acc = STEM.map(() => [new Float32Array(SEG), new Float32Array(SEG)]), wsum = new Float32Array(SEG);
  const waktu = [], t0 = performance.now();
  const keluarkan = (a, n) => {               // sampel a..a+n final → bagi bobot, kembalikan skala, kirim ke penulis
    for (let s = 0; s < NSTEM; s++) {
      const oL = new Float32Array(n), oR = new Float32Array(n), [aL, aR] = acc[s];
      for (let i = 0; i < n; i++) { const ww = wsum[i] || 1; oL[i] = aL[i] / ww * sb + rata; oR[i] = aR[i] / ww * sb + rata; }
      pen[s].tulis(oL, oR, a);
    }
  };
  for (let k = 0; k < nSeg; k++) {
    if (batal) throw new Error('DIBATALKAN');
    const a = k * STRIDE, n = Math.min(SEG, total - a);
    masuk.fill(0);
    for (let i = 0; i < n; i++) { masuk[i] = (L[a + i] - rata) / sb; masuk[SEG + i] = (R[a + i] - rata) / sb; }
    const ts = performance.now(); let hasil;
    try { hasil = await sesi.run({ mix: new ort.Tensor('float32', masuk, [1, 2, SEG]) }); }
    catch (e) {
      if (!gpuHilang(e)) throw e;
      kirim({ t: 'catatan', pesan: 'Kartu grafis berhenti di tengah proses. Mesin pindah ke CPU dan melanjutkan dari potongan ' + (k + 1) + '.', gpuHilang: true });
      try { await sesi.release(); } catch (x) { }
      const info = await buatSesi(await bytesModel(), 'wasm'); kirim({ t: 'mesin', backend: info.backend, threads: ort.env.wasm.numThreads });
      hasil = await sesi.run({ mix: new ort.Tensor('float32', masuk, [1, 2, SEG]) });
    }
    const out = (hasil.stems || hasil[sesi.outputNames[0]]).data;      // [1,6,2,SEG]
    waktu.push(performance.now() - ts);
    for (let s = 0; s < NSTEM; s++) { const oL = s * 2 * SEG, oR = oL + SEG, [aL, aR] = acc[s]; for (let i = 0; i < n; i++) { const b = w[i]; aL[i] += out[oL + i] * b; aR[i] += out[oR + i] * b; } }
    for (let i = 0; i < n; i++) wsum[i] += w[i];
    for (const nama in hasil) { try { hasil[nama].dispose && hasil[nama].dispose(); } catch (e) { } }
    const akhir = k === nSeg - 1, siap = akhir ? n : Math.min(STRIDE, n);
    keluarkan(a, siap);
    if (!akhir) {                                                    // geser jendela: sisa tumpang tindih ke depan
      for (const [aL, aR] of acc) { aL.copyWithin(0, STRIDE); aL.fill(0, SEG - STRIDE); aR.copyWithin(0, STRIDE); aR.fill(0, SEG - STRIDE); }
      wsum.copyWithin(0, STRIDE); wsum.fill(0, SEG - STRIDE);
    }
    const lalu = performance.now() - t0, rataSeg = lalu / (k + 1);
    kirim({ t: 'progres', seg: k + 1, total: nSeg, msSeg: Math.round(waktu[k]), sisaMs: Math.round(rataSeg * (nSeg - k - 1)), backend, lalu: Math.round(lalu) });
    if (jedaMs && k < nSeg - 1) await new Promise(r => setTimeout(r, jedaMs));   // beri napas ke sistem (layar, tombol Batal) di antara potongan
  }
  kirim({ t: 'catatan', pesan: 'Menyimpan hasil…' });
  const stems = [];
  for (let s = 0; s < NSTEM; s++) { const blob = await pen[s].tutup(); stems.push({ id: STEM[s][0], nama: STEM[s][1], blob, bytes: blob.size, ext: blob.type === 'audio/ogg' ? 'ogg' : 'wav', mime: blob.type, energi: Math.sqrt(pen[s].e2 / Math.max(1e-12, eMix)) }); }
  const urut = waktu.slice().sort((p, q) => p - q);
  return { stems, stat: { segmen: nSeg, msTotal: Math.round(performance.now() - t0), msPertama: Math.round(waktu[0]), msMedian: Math.round(urut[Math.floor(urut.length / 2)]), detikAudio: +(total / SR).toFixed(2), backend, threads: ort.env.wasm.numThreads, opus: typeof AudioEncoder !== 'undefined' } };
}

self.onmessage = async e => {
  const d = e.data;
  try {
    if (d.t === 'batal') { batal = true; return; }
    if (d.t === 'muat') {
      let buf = d.buf, dariCache = !!d.dariCache;
      if (!buf) { const r = await ambilModel(d.url); buf = r.buf; dariCache = r.dariCache; sumber = { url: d.url }; } else sumber = { buf };
      if (d.threads && self.crossOriginIsolated) ort.env.wasm.numThreads = Math.max(1, d.threads | 0);   // harus sebelum sesi pertama
      jedaMs = Math.max(0, +d.jedaMs || 0);
      kirim({ t: 'memuat-sesi' });
      const s = await buatSesi(buf, d.backend);
      kirim(Object.assign({ t: 'siap', dariCache, ukuran: buf.byteLength, threads: ort.env.wasm.numThreads, isolasi: !!self.crossOriginIsolated }, s));
    }
    if (d.t === 'pisah') {
      if (!sesi) throw new Error('Model belum dimuat.');
      batal = false;
      const { stems, stat } = await pisah(d.L, d.R, d.backend);
      kirim({ t: 'hasil', stems, stat });
    }
  } catch (er) {
    const pesan = String(er && er.message || er);
    kirim({ t: pesan === 'DIBATALKAN' ? 'dibatalkan' : 'galat', pesan });
  }
};
