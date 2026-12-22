/* Ubah tempo tanpa mengubah nada, langsung saat main (tanpa menunggu proses).
   Audio diputar lebih pelan/cepat (playbackRate), lalu nadanya dikembalikan oleh satu penggeser nada di jalur keluar
   (Signalsmith Stretch). Semua track dijumlah dulu, jadi cukup satu penggeser: ringan dan antartrack tetap rapat.
   Dipakai hanya saat tempo ≠ 100%; di tempo asli jalurnya sama persis seperti biasa. */
import SignalsmithStretch from '../vendor/signalsmith-stretch.js';

export const TEMPO_MIN = 50, TEMPO_MAKS = 125;
export const rapikanTempo = p => { p = Math.round(+p || 100); return Math.max(TEMPO_MIN, Math.min(TEMPO_MAKS, p)); };
/** Tempo main yang disetel tim (songs.mix.tempo, persen). */
export const tempoLagu = row => rapikanTempo(row && row.mix && row.mix.tempo);

/** Penggeser 2 kanal (PA) atau 4 kanal (PA + track in-ear). */
export async function buatPenggeser(ctx, ch) {
  if (!ctx.audioWorklet) throw new Error('Browser ini belum mendukung ubah tempo.');
  const n = await SignalsmithStretch(ctx, { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [ch], channelCount: ch, channelCountMode: 'explicit', channelInterpretation: 'discrete' });
  await n.configure({ blockMs: 120, intervalMs: 30, splitComputation: true });         // hitungan disebar merata agar tidak tersendat di HP
  const lat = await n.latency(), masuk = ctx.createChannelMerger(ch), keluar = ctx.createChannelSplitter(ch), sPa = ctx.createChannelSplitter(2), mPa = ctx.createChannelMerger(2);
  sPa.connect(masuk, 0, 0); sPa.connect(masuk, 1, 1); masuk.connect(n); n.connect(keluar); keluar.connect(mPa, 0, 0); keluar.connect(mPa, 1, 1);
  const o = { n, ch, lat, paMasuk: sPa, paKeluar: mPa, earMasuk: null, earKeluar: null };
  if (ch === 4) {
    o.earMasuk = ctx.createChannelSplitter(2); o.earKeluar = ctx.createChannelMerger(2);
    o.earMasuk.connect(masuk, 0, 2); o.earMasuk.connect(masuk, 1, 3); keluar.connect(o.earKeluar, 2, 0); keluar.connect(o.earKeluar, 3, 1);
  }
  o.atur = rate => n.schedule({ active: true, semitones: -12 * Math.log2(rate), tonalityHz: 0 });   // tonalityHz 0 = seluruh frekuensi digeser penuh (kebalikan playbackRate)
  o.buang = () => { try { n.mati(); } catch (e) { } for (const x of [n, masuk, keluar, sPa, mPa, o.earMasuk, o.earKeluar]) { try { x && x.disconnect(); } catch (e) { } } };
  return o;
}
