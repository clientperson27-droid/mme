/* Rekam mic / line-in sambil lagu jalan. Perekam memakai jam AudioContext yang sama dengan mesin audio, jadi hasilnya bisa ditaruh tepat di lagu. */
const KODE = `registerProcessor('pita',class extends AudioWorkletProcessor{process(i){const c=i[0];if(c&&c.length)this.port.postMessage([currentTime,c[0].slice(),c[1]?c[1].slice():null]);return true}})`;
export async function daftarMasukan() { try { return (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'audioinput'); } catch (e) { return []; } }
export async function bukaPerekam(ctx, deviceId) {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('Browser ini tidak bisa merekam. Pakai Chrome atau Edge lewat https.');
  const pita = await navigator.mediaDevices.getUserMedia({ audio: Object.assign({ echoCancellation: false, noiseSuppression: false, autoGainControl: false }, deviceId ? { deviceId: { exact: deviceId } } : {}) }).catch(e => { throw new Error(/NotAllowed|Permission/.test(e.name + e.message) ? 'Izin mikrofon ditolak. Klik ikon gembok di samping alamat web, lalu izinkan Mikrofon.' : 'Mikrofon tidak ditemukan atau sedang dipakai aplikasi lain.'); });
  if (!ctx.__pita) { await ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([KODE], { type: 'text/javascript' }))); ctx.__pita = true; }
  const src = ctx.createMediaStreamSource(pita), w = new AudioWorkletNode(ctx, 'pita', { numberOfOutputs: 1 }), diam = ctx.createGain(); diam.gain.value = 0; src.connect(w); w.connect(diam); diam.connect(ctx.destination);
  const R = { on: false, blok: [], level: 0 };
  w.port.onmessage = e => { const [t, a] = e.data; let m = 0; for (let i = 0; i < a.length; i += 4) { const v = Math.abs(a[i]); if (v > m) m = v; } R.level = Math.max(m, R.level * .92); if (R.on) R.blok.push(e.data); void t; };
  R.mulai = () => { R.blok = []; R.on = true; }; R.berhenti = () => { R.on = false; };
  R.tutup = () => { R.on = false; try { src.disconnect(); w.disconnect(); diam.disconnect(); } catch (e) { } pita.getTracks().forEach(t => t.stop()); };
  /** Susun hasil jadi buffer sepanjang lagu. asal = waktu konteks saat detik 0 lagu; geser = koreksi jeda (dtk). */
  R.hasil = (asal, dur, geser) => {
    if (!R.blok.length) return null; const sr = ctx.sampleRate, st = R.blok.some(b => b[2]), out = ctx.createBuffer(st ? 2 : 1, Math.ceil(dur * sr), sr); let m = 0;
    for (const [t, a, b] of R.blok) { const o = Math.round((t - asal - geser) * sr); [a, st ? b || a : null].forEach((x, c) => { if (!x) return; const y = out.getChannelData(c); for (let i = 0; i < x.length; i++) { const q = o + i; if (q >= 0 && q < y.length) { y[q] = x[i]; const v = Math.abs(x[i]); if (v > m) m = v; } } }); }
    return { buf: out, puncak: m };
  };
  return R;
}
export const jedaOtomatis = ctx => (ctx.outputLatency || 0) + (ctx.baseLatency || 0);
