/* Susun ulang bagian: potong audio tiap track per bagian, sambung menurut urutan baru, dan simpan sebagai lagu baru.
   Lagu asli tidak diubah. Chart, penanda, aba-aba, click, dan otomasi ikut pindah. Juga: unduh hasil mix. */
import { DB } from './db.js';
import { Berkas } from './berkas.js';
import { uuid, sha256 } from './util.js';
import { keOpus, geserBuffer } from './nada.js';
import { wav16 } from '../stem/ogg.js';
import { bersihBagian } from './peta.js';
import { buatEq, aturEq, levelOto, levelAwal } from './mix.js';

const XF = .012;
/** Beri nomor ulang: Chorus, Chorus 2, … menurut urutan baru; Verse selalu bernomor bila lebih dari satu. */
export function namaUrut(daftar) {
  const dasar = daftar.map(n => String(n).replace(/\s*\d+$/, '').trim() || 'Bagian'), jml = {}, ke = {}; dasar.forEach(d => { jml[d] = (jml[d] || 0) + 1; });
  return dasar.map(d => { const k = ke[d] = (ke[d] || 0) + 1; return jml[d] < 2 ? d : k === 1 && !/^(verse|ayat|bait|bagian)/i.test(d) ? d : d + ' ' + k; });
}
/** urut = [{ k: indeks bagian asli, naik: semitone }] → waktu & potongan. */
export function rencana(song, urut) {
  const S = song.sections, lead = Math.min(song.barT[S[urut[0].k].start], 60 / (song.bpm || 90) * 1.5), barT = [lead], ketuk = {}, seg = [], nama = namaUrut(urut.map(u => S[u.k].name)), secs = [];
  let t = lead;
  urut.forEach((u, j) => {
    const s = S[u.k], a = song.barT[s.start], z = song.barT[s.end]; seg.push({ a, z, o: t, naik: u.naik | 0, k: u.k });
    for (let b = s.start; b < s.end; b++) { const nk = song.ketukBar(b); if (nk !== song.beats) ketuk[barT.length - 1] = nk; t += song.barT[b + 1] - song.barT[b]; barT.push(+t.toFixed(5)); }
    secs.push(Object.assign(bersihBagian(s), { name: nama[j] }));
  });
  const akhir = urut[urut.length - 1].k === S.length - 1; return { lead, barT, ketuk, seg, secs, dur: t + (akhir ? 3 : 1.2), akhir };
}
/** Titik potong paling sepi di sekitar awal bagian (vokal sering mulai sedikit sebelum ketukan 1). */
function sepi(d, sr, t, dari, ke) { const w = Math.floor(sr * .02); let m = 1e9, x = t; for (let q = t + dari; q <= t + ke; q += .01) { const a = Math.floor(q * sr); if (a < 0) continue; let s = 0; for (let i = a; i < a + w && i < d.length; i += 4) s += Math.abs(d[i]); s *= 1 + .15 * Math.abs(q - t); if (s < m) { m = s; x = q; } } return x - t; }
export async function susunTrack(ctx, tr, R, bpm) {
  const B = tr.buffer, sr = B.sampleRate, ch = B.numberOfChannels, out = ctx.createBuffer(ch, Math.ceil(R.dur * sr), sr), vokal = /voc|vok|vox|lead v|sing/i.test(tr.name), drum = /drum|perkusi|percus|marching|cajon/i.test(tr.name), bt = 60 / (bpm || 90), nx = Math.floor(XF * sr);
  const geser = R.seg.map((s, j) => (j === 0 ? -R.lead : vokal ? sepi(B.getChannelData(0), sr, s.a, -.95 * bt, .12 * bt) : -XF / 2));
  for (let j = 0; j < R.seg.length; j++) {
    const s = R.seg[j], last = j === R.seg.length - 1, g0 = geser[j], g1 = last ? R.dur - (s.o + s.z - s.a) : geser[j + 1], a = s.a + g0, n = Math.round((s.z + g1 - a + XF) * sr);
    let src = B, off = Math.round(a * sr);
    if (s.naik && !drum) {                                               // ganti nada hanya potongan ini
      const pad = Math.floor(.25 * sr), i0 = Math.max(0, off - pad), i1 = Math.min(B.length, off + n + pad), p = ctx.createBuffer(ch, Math.max(1, i1 - i0), sr); for (let c = 0; c < ch; c++) p.copyToChannel(B.getChannelData(c).subarray(i0, i1), c);
      src = await geserBuffer(p, s.naik).catch(() => p); off -= i0;
    }
    const o = Math.round((s.o + g0) * sr);
    for (let c = 0; c < ch; c++) {
      const x = src.getChannelData(c), y = out.getChannelData(c);
      for (let i = 0; i < n; i++) { const p = off + i, q = o + i; if (p < 0 || p >= x.length || q < 0 || q >= y.length) continue; let g = 1; if (j && i < nx) g = i / nx; if (!last && i >= n - nx) g = Math.min(g, (n - i) / nx); y[q] += x[p] * g; }
      if (last) { const f = Math.floor((R.akhir ? 1 : .8) * sr); for (let i = 0; i < f; i++) y[y.length - 1 - i] *= i / f; }
    }
  }
  return out;
}
/* ---------- chart ---------- */
const W = window;
function naikTeks(l, n, datar) {
  if (!n) return l; const t = l.trim();
  if (W.mmeIsBarLine && W.mmeIsBarLine(t) || W.mmeIsChordLine(t)) return l.replace(/[^\s|]+/g, x => (W.mmeIsChord(x) ? W.mmeTp(x, n, datar) : x));
  return l.replace(/\[([^\]]+)\]/g, (m, c) => (W.mmeIsChord(c) ? '[' + W.mmeTp(c, n, datar) + ']' : m));
}
export function susunChart(teks, song, urut, namaBaru, kunci) {
  if (!String(teks || '').trim()) return '';
  const blok = []; let kini = null; for (const l of String(teks).replace(/\r/g, '').split('\n')) { const h = l.trim() && !(W.mmeIsBarLine && W.mmeIsBarLine(l.trim())) ? W.mmeHeader(l.trim()) : null; if (h && !h.rest) { kini = { name: h.name, isi: [] }; blok.push(kini); } else if (h) { kini = { name: h.name, isi: [h.rest] }; blok.push(kini); } else if (kini) kini.isi.push(l); }
  const chart = W.mmeParseChart(teks), out = [];
  urut.forEach((u, j) => {
    const b = W.mmeFindBlock(chart, song.sections[u.k].name), i = b ? chart.blocks.filter(x => x.name !== 'Lagu').indexOf(b) : -1, r = i >= 0 ? blok[i] && blok[i].name === b.name ? blok[i] : blok.find(x => x.name === b.name) : null;
    out.push('[' + namaBaru[j] + ']'); if (r) out.push(...r.isi.join('\n').trim().split('\n').map(l => naikTeks(l, u.naik | 0, W.mmeUseFlat(kunci, u.naik | 0)))); out.push('');
  });
  return out.join('\n').trim() + '\n';
}
/** Audio jadi berkas di perangkat (Opus, cadangan WAV) → kolom song_tracks. */
export async function simpanAudio(buf) {
  let blob = await keOpus(buf), ext = 'ogg'; if (!blob) { blob = wav16(buf.getChannelData(0), buf.getChannelData(Math.min(1, buf.numberOfChannels - 1)), buf.sampleRate); ext = 'wav'; }
  const hash = await sha256(await blob.arrayBuffer()); await Berkas.simpan(hash, blob);
  return { file_hash: hash, file_ext: ext, file_size: blob.size, mime: blob.type, duration: +buf.duration.toFixed(2), uploaded: false };
}
export async function simpanSusunan({ E, row, urut, judul, kabar }) {
  const song = E.song, R = rencana(song, urut), id = uuid(), peta = {}, bm = row.beat_map || {}, T = [];
  for (let i = 0; i < E.tracks.length; i++) { const t = E.tracks[i]; kabar && kabar({ i: i + 1, n: E.tracks.length, nama: t.name }); const b = await susunTrack(E.ctx, t, R, song.bpm), nid = uuid(); peta[t.id] = nid; T.push(Object.assign({ id: nid, team_id: row.team_id, song_id: id, name: t.name, color: t.color, vol: t.vol, output: t.output || 'PA', position: i }, await simpanAudio(b))); }
  const mix = {}; for (const k in row.mix || {}) { if (peta[k]) mix[peta[k]] = row.mix[k]; else if (k === 'tempo') mix[k] = row.mix[k]; }     // nada lagu sudah ikut di audio yang dipotong
  for (const s of R.secs) if (s.oto) { const o = {}; for (const k in s.oto) if (peta[k]) o[peta[k]] = s.oto[k]; s.oto = o; }
  const adaKetuk = Object.keys(R.ketuk).length, tetap = bm.mode === 'tetap' && !adaKetuk, nada = song.nada | 0, kunci = row.song_key || '';
  await DB.simpan('songs', { id, team_id: row.team_id, title: judul, artist: row.artist || '', song_key: kunci && nada ? W.mmeTpKey(kunci, nada) : kunci, bpm: row.bpm, meter: row.meter || '4/4', tags: row.tags || '', color: row.color, notes: row.notes || '', duration: +R.dur.toFixed(2),
    sections: R.secs, chart: susunChart(nada ? String(row.chart || '').split('\n').map(l => naikTeks(l, nada, W.mmeUseFlat(kunci, nada))).join('\n') : row.chart, song, urut, R.secs.map(s => s.name), kunci), mix, analysis: null,
    beat_map: Object.assign({ mode: tetap ? 'tetap' : 'rekaman', v: 2, pre: 0, barT: R.barT, beats: song.beats, sub: bm.sub || 1, pola: bm.pola || undefined, grid: { down: 0, shift: 0 } }, tetap ? { tetap: { bpm: (bm.tetap || {}).bpm || +row.bpm, beat1: +R.lead.toFixed(4) } } : {}, adaKetuk ? { ketuk: R.ketuk } : {}) });
  for (const t of T) await DB.simpan('song_tracks', t);
  return id;
}
/* ---------- unduh hasil mix ---------- */
/** Semua track PA yang menyala → AudioBuffer stereo, dengan volume, pan, EQ, dan otomasi yang sama seperti saat main. */
export async function renderMix(E) {
  const T = E.tracks.filter(t => !t.mute && t.output !== 'In-ear'), sr = 44100, dur = Math.max(...T.map(t => t.buffer.duration)), oc = new OfflineAudioContext(2, Math.ceil(dur * sr), sr), S = E.song.sections, bt = E.song.barT;
  for (const t of T) {
    const s = oc.createBufferSource(), g = oc.createGain(), o = oc.createGain(), p = oc.createStereoPanner(); s.buffer = t.buffer; g.gain.value = t.vol; p.pan.value = t.pan || 0; let u = s; if (t.eq) { const q = buatEq(oc); aturEq(q, t.eq, oc, true); s.connect(q.masuk); u = q.keluar; }
    u.connect(o); o.connect(g); g.connect(p); p.connect(oc.destination);
    let lv = levelAwal(S, 0, 0, t.id); o.gain.setValueAtTime(lv, 0);
    for (const x of S) { const { v, f } = levelOto(x, t.id); if (v === lv) continue; const a = bt[x.start]; o.gain.setValueAtTime(lv, Math.max(0, a - .012)); o.gain.linearRampToValueAtTime(v, f ? bt[Math.min(bt.length - 1, x.start + f)] : Math.max(.001, a)); lv = v; }
    s.start(0);
  }
  const b = await oc.startRendering(), A = b.getChannelData(0), Z = b.getChannelData(1), K = 128, n = Math.ceil(A.length / K), g = new Float32Array(n + 1).fill(1), MAKS = .89;
  for (let k = 0; k < n; k++) { let m = 0; for (let i = k * K; i < Math.min(A.length, (k + 1) * K); i++) m = Math.max(m, Math.abs(A[i]), Math.abs(Z[i])); if (m > MAKS) { const v = MAKS / m; for (let q = Math.max(0, k - 2); q <= Math.min(n, k + 1); q++) g[q] = Math.min(g[q], v); } }
  for (let k = 1; k <= n; k++) g[k] = Math.min(g[k], g[k - 1] + (1 - g[k - 1]) * .03);                    // limiter: turun cepat, naik pelan
  for (let k = n - 1; k >= 0; k--) g[k] = Math.min(g[k], g[k + 1] + .25);
  for (let i = 0; i < A.length; i++) { const k = i / K | 0, f = i / K - k, v = g[k] + (g[Math.min(n, k + 1)] - g[k]) * f; A[i] = Math.max(-.99, Math.min(.99, A[i] * v)); Z[i] = Math.max(-.99, Math.min(.99, Z[i] * v)); }
  return b;
}
export const keWav = b => wav16(b.getChannelData(0), b.getChannelData(1), b.sampleRate);
