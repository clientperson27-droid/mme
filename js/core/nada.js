/* Ubah nada audio tanpa mengubah tempo (mis. lagu asli F dimainkan di C).
   Tiap track diproses sekali (OfflineAudioContext + Signalsmith Stretch, MIT), lalu disimpan di perangkat
   sebagai Ogg Opus dengan nama "<hash>~p<n>". Panjang dan posisi ketukan sama dengan audio asli, jadi beat map,
   penanda bagian, dan click tidak berubah. */
import SignalsmithStretch from '../vendor/signalsmith-stretch.js';
import { OggOpus } from '../stem/ogg.js';
import { Berkas } from './berkas.js';
import { DB } from './db.js';

export const NADA_MAKS = 6;
/** Bawa n semitone ke −6..+6 (naik 7 = turun 5: nama chord sama, suara tidak terlalu jauh dari aslinya). */
export function rapikanNada(n) { n = Math.round(+n || 0) % 12; if (n > 6) n -= 12; if (n < -6) n += 12; return n; }
/** Nada lagu yang disetel tim (songs.mix.nada). */
export function nadaLagu(row) { return rapikanNada(row && row.mix && row.mix.nada); }
/** Nada audio saat dimainkan: nada lagu + transpose lagu di setlist acara. */
export function nadaAudio(row, tpSetlist) { return rapikanNada(nadaLagu(row) + (+tpSetlist || 0)); }
export const namaNada = (hash, n) => hash + '~p' + n;
export const teksGeser = n => !n ? 'nada asli' : (n < 0 ? 'turun ' + -n : 'naik ' + n) + ' semitone';

/** Geser nada satu AudioBuffer (offline, secepat CPU; ±30× real-time di laptop). */
export async function geserBuffer(buf, n) {
  const sr = buf.sampleRate, ch = buf.numberOfChannels, oc = new OfflineAudioContext(ch, buf.length, sr);
  const node = await SignalsmithStretch(oc, { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [ch] });
  const bufs = []; for (let c = 0; c < ch; c++) bufs.push(buf.getChannelData(c).slice());
  node.connect(oc.destination);
  await node.addBuffers(bufs);
  await node.schedule({ active: true, input: 0, output: 0, rate: 1, semitones: n });   // tunggu sampai worklet menerima jadwal; kalau tidak, render bisa selesai sebelum aktif (hasil hening)
  const out = await oc.startRendering();
  if (!adaSuara(out) && adaSuara(buf)) throw new Error('Hasil geser nada kosong. Coba lagi.');
  return out;
}

function adaSuara(b) { const d = b.getChannelData(0), langkah = Math.max(1, Math.floor(d.length / 20000)); for (let i = 0; i < d.length; i += langkah) if (Math.abs(d[i]) > 1e-4) return true; return false; }

/** AudioBuffer → Ogg Opus (WebCodecs). null bila browser tidak punya AudioEncoder Opus. */
export async function keOpus(buf) {
  if (typeof AudioEncoder === 'undefined') return null;
  const sr = buf.sampleRate, ch = Math.min(2, buf.numberOfChannels);
  try { const s = await AudioEncoder.isConfigSupported({ codec: 'opus', sampleRate: sr, numberOfChannels: ch }); if (!s.supported) return null; } catch (e) { return null; }
  let og = null, galat = null;
  const enc = new AudioEncoder({
    output: (c, m) => { if (!og) og = new OggOpus(ch, m && m.decoderConfig && m.decoderConfig.description ? OggOpus.preSkipDari(m.decoderConfig.description) : 312, sr); const b = new Uint8Array(c.byteLength); c.copyTo(b); og.tambah(b, Math.round((c.duration || 20000) * 48000 / 1e6)); },
    error: e => { galat = e; }
  });
  enc.configure({ codec: 'opus', sampleRate: sr, numberOfChannels: ch, bitrate: ch === 2 ? 128000 : 96000 });
  const BLOK = sr;
  for (let a = 0; a < buf.length; a += BLOK) {
    const n = Math.min(BLOK, buf.length - a), d = new Float32Array(n * ch);
    for (let c = 0; c < ch; c++) d.set(buf.getChannelData(c).subarray(a, a + n), c * n);
    enc.encode(new AudioData({ format: 'f32-planar', sampleRate: sr, numberOfFrames: n, numberOfChannels: ch, timestamp: Math.round(a / sr * 1e6), data: d }));
    if (enc.encodeQueueSize > 16) await new Promise(r => setTimeout(r, 0));
  }
  await enc.flush(); enc.close(); if (galat) throw galat;
  return og ? og.selesai(Math.round(buf.length * 48000 / sr)) : null;
}

/** Hasil yang tidak bisa disimpan sebagai Opus disimpan di memori saja (hilang saat aplikasi ditutup). */
export const NADA_MEM = new Map();
export function nadaSiap(hash, n) { return !n || Berkas.ada(namaNada(hash, n)) || NADA_MEM.has(namaNada(hash, n)); }
export function laguSiap(songId, n) { return !n || DB.semua('song_tracks').filter(t => t.song_id === songId && t.file_hash).every(t => nadaSiap(t.file_hash, n)); }

/**
 * Siapkan semua track lagu di nada n. decode(arrayBuffer) → AudioBuffer (pakai konteks audio aplikasi).
 * prog({i, n, nama}) dipanggil sebelum tiap track diproses. Track yang sudah siap dilewati.
 */
export async function siapkanNada(songId, n, decode, prog) {
  n = rapikanNada(n); if (!n) return 0;
  const T = DB.semua('song_tracks').filter(t => t.song_id === songId && t.file_hash).sort((a, b) => (a.position || 0) - (b.position || 0));
  const perlu = T.filter(t => !nadaSiap(t.file_hash, n)); let k = 0, galat = null;
  const satu = async t => {
    if (prog) prog({ i: ++k, n: perlu.length, nama: t.name });
    const blob = await Berkas.ambil(t.file_hash); if (!blob) throw new Error('Audio "' + t.name + '" belum ada di perangkat ini.');
    const asli = await decode(await blob.arrayBuffer()), hasil = await geserBuffer(asli, n);
    const ogg = await keOpus(hasil);
    if (ogg) await Berkas.simpan(namaNada(t.file_hash, n), ogg); else NADA_MEM.set(namaNada(t.file_hash, n), hasil);
  };
  // 2 track sekaligus di perangkat kuat (render offline & encoder berjalan di thread sendiri); 1 di HP agar memori cukup
  const jalur = (navigator.hardwareConcurrency || 2) >= 8 && (navigator.deviceMemory || 4) >= 8 ? 2 : 1, antre = perlu.slice();
  await Promise.all(Array.from({ length: Math.min(jalur, antre.length) }, async () => { while (antre.length && !galat) { const t = antre.shift(); try { await satu(t); } catch (e) { galat = e; } } }));
  if (galat) throw galat;
  return perlu.length;
}
