/* Samakan dengan AI: bahan untuk AI (peta lagu + chord per bar hasil deteksi) dan pemeriksaan hasilnya.
   AI menyusun ulang bagian lagu dan menulis chart dalam baris bar (| C | Am | % |) dengan lirik di bawahnya,
   lalu fungsi di sini memastikan jumlah bar tiap bagian pas dengan lagu sebelum dipakai. */
import { isiUjung } from './peta.js';
const G = () => (typeof window !== 'undefined' ? window : globalThis);
const CHORD = /^[A-G][#b]?[A-Za-z0-9+#°ø()\/-]{0,12}$/;

/** Chord per bar dari chord-worker → array teks pendek ('N' = tanpa chord, 'C+G' = dua chord dalam satu bar). */
export function ringkasDeteksi(bars) {
  return (bars || []).map(c => { const a = (c || []).filter(x => x && (x === 'N' || CHORD.test(x))).slice(0, 2); return a.length ? a.join('+') : 'N'; });
}

/** Bagian dari AI → [{name, bars}] dengan jumlah bar tepat `total`, atau null bila tidak bisa dipercaya. */
export function rapikanBagian(sections, total) {
  const L = (Array.isArray(sections) ? sections : []).map(x => ({ name: String((x && x.name) || '').replace(/[\[\]\n]/g, '').trim().slice(0, 40), bars: Math.round(+((x && x.bars) || 0)) }))
    .filter(x => x.name && x.bars > 0);
  if (!L.length || !total) return null;
  const jum = L.reduce((a, x) => a + x.bars, 0), beda = total - jum;
  if (beda === 0) return L;
  if (Math.abs(beda) > Math.max(2, Math.round(total * 0.1))) return null;           // terlalu jauh: lebih aman pakai penanda lama
  const akhir = L[L.length - 1]; if (akhir.bars + beda < 1) return null;
  akhir.bars += beda; return L;
}

const kanon = n => (G().mmeCanon ? G().mmeCanon(n) : String(n).toLowerCase().trim());
const judul = l => (G().mmeHeader ? G().mmeHeader(l.trim()) : null);
const barisBar = l => /\|/.test(l) && (G().mmeIsChordLine ? G().mmeIsChordLine(l.trim().replace(/\|/g, ' ').replace(/%/g, '')) || /^\s*\|[\s|%]*\|?\s*$/.test(l) : true);
const selDari = l => l.split('|').map(x => x.trim()).filter(Boolean);
const tulisBar = sel => { const out = []; for (let i = 0; i < sel.length; i += 4) out.push('| ' + sel.slice(i, i + 4).join(' | ') + ' |'); return out; };

/** Tulis ulang kotak bar yang chord-nya menyatu: AI kadang meniru "A+Bm" dari data deteksi → "A Bm". */
export const rapikanBar = chart => String(chart || '').replace(/\r/g, '').split('\n').map(l => (G().mmeRapikanBar ? G().mmeRapikanBar(l) : l)).join('\n');

/** Samakan jumlah kotak bar tiap bagian dengan panjang bagiannya (tambah % atau buang kotak berlebih). */
export function pasKanBar(chart, sections) {
  let L = String(chart || '').replace(/\r/g, '').split('\n');
  const laporan = [], sudah = new Set();
  for (const s of sections || []) {
    const c = kanon(s.name); if (sudah.has(c)) continue;
    const hi = L.findIndex(l => { const h = judul(l); return h && kanon(h.name) === c; }); if (hi < 0) continue;
    let akhir = hi + 1; while (akhir < L.length && !judul(L[akhir])) akhir++;
    const idx = []; for (let j = hi + 1; j < akhir; j++) if (barisBar(L[j])) idx.push(j);
    if (!idx.length) continue;                                                  // judul ulang tanpa isi, atau chord di atas lirik
    sudah.add(c);
    const n = idx.reduce((a, j) => a + selDari(L[j]).length, 0);
    if (n === s.bars) continue;
    if (n < s.bars) {                                                           // kurang: tambah % di baris bar terakhir
      const j = idx[idx.length - 1], sel = selDari(L[j]).concat(Array(s.bars - n).fill('%'));
      L.splice(j, 1, ...tulisBar(sel));
    } else {                                                                    // lebih: buang kotak dari belakang
      let buang = n - s.bars;
      for (let k = idx.length - 1; k >= 0 && buang > 0; k--) {
        const sel = selDari(L[idx[k]]), ambil = Math.min(buang, sel.length); buang -= ambil;
        const sisa = sel.slice(0, sel.length - ambil);
        if (sisa.length) L[idx[k]] = tulisBar(sisa).join('\n'); else L[idx[k]] = null;
      }
      L = L.filter(l => l !== null).join('\n').split('\n');
    }
    laporan.push(s.name + ': ' + n + ' → ' + s.bars + ' bar');
  }
  return { chart: L.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n', laporan };
}

const AKAR = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 };
/** "F#m7/E" → kelas chord sederhana: akar*2 + minor. −1 = bukan chord. */
export function kelasChord(c) { const m = String(c || '').match(/^([A-G][#b]?)(.*)$/); if (!m || !(m[1] in AKAR)) return -1; return AKAR[m[1]] * 2 + (/^(m(?!aj)|min|dim|°)/.test(m[2]) ? 1 : 0); }
/** Chord per bar tiap bagian di chart (hanya baris bar), % diganti chord sebelumnya. */
function selBagian(L, nama) {
  const c = kanon(nama), hi = L.findIndex(l => { const h = judul(l); return h && kanon(h.name) === c; }); if (hi < 0) return null;
  const out = []; let prev = null;
  for (let j = hi + 1; j < L.length && !judul(L[j]); j++) if (barisBar(L[j])) selDari(L[j]).forEach((t, k) => { let ch = t.split(/\s+/).filter(Boolean).map(x => (/^%+$/.test(x) ? prev : x)).filter(Boolean); if (!ch.length) ch = ['N']; prev = ch[ch.length - 1]; out.push({ j, k, ch }); });
  return out.length ? out : null;
}
/**
 * Cocokkan chart dengan chord hasil deteksi audio (det = [['F#m','D'], …] per bar lagu).
 * 1) Bila teks tempelan memakai kunci lain, seluruh chord digeser ke kunci rekaman.
 * 2) Bar yang chord-nya bertentangan dengan audio diganti; nama lengkap dari teks (mis. Bm7) tetap dipakai.
 * Bagian yang diulang dinilai dari semua ulangannya. → { chart, diganti, geser, cocok (0–1) }
 */
export function cocokkanAudio(chart, sections, det) {
  const g = G(); let L = String(chart || '').split('\n'); const D = (det || []).map(c => (c || []).filter(x => x && x !== 'N'));
  if (!D.some(c => c.length)) return { chart, diganti: 0, geser: 0, cocok: null };
  let acc = 0; const S = (sections || []).map(x => { const o = { name: x.name, bars: x.bars, start: acc }; acc += x.bars; return o; });
  const susun = () => { const blok = new Map(); for (const s of S) { let nm = s.name, sel = selBagian(L, nm); if (!sel) { const b = g.mmeFindBlock && g.mmeFindBlock(g.mmeParseChart(L.join('\n')), nm); if (b) { nm = b.name; sel = selBagian(L, nm); } } if (!sel) continue; const k = kanon(nm); if (!blok.has(k)) blok.set(k, { sel, pakai: [] }); blok.get(k).pakai.push(s); } return [...blok.values()]; };
  const sasaran = (b, q) => { const n = {}; for (const s of b.pakai) if (q < s.bars) { const c = D[s.start + q]; if (c && c.length) { const k = c.join(' '); n[k] = (n[k] || 0) + 1; } } const u = Object.entries(n).sort((x, y) => y[1] - x[1])[0]; return u ? u[0].split(' ') : null; };
  const nilai = n => { let ok = 0, tot = 0; for (const b of susun()) b.sel.forEach((x, q) => { const t = sasaran(b, q); if (!t || x.ch[0] === 'N') return; tot++; const a = kelasChord(x.ch[0]); if (a >= 0 && (a + n * 2 + 48) % 24 === kelasChord(t[0])) ok++; }); return tot ? ok / tot : 0; };
  let geser = 0, dasar = nilai(0); for (let n = -5; n <= 6; n++) { if (!n) continue; const v = nilai(n); if (v > dasar + 0.25 && v >= 0.5) { dasar = v; geser = n; } }
  if (geser && g.mmeTp) {
    const kunci = (g.mmeParseChart(L.join('\n')) || {}).key, datar = g.mmeUseFlat ? g.mmeUseFlat(kunci, geser) : false;
    L = L.map(l => { const mk = l.match(/^(\{\s*(?:key|k)\s*:\s*)([^}]+)(\}.*)$/i); if (mk) return mk[1] + g.mmeTpKey(mk[2].trim(), geser) + mk[3]; return barisBar(l) ? l.replace(/[A-G][^\s|]*/g, c => g.mmeTp(c, geser, datar)) : l; });
  }
  const nama = {}; for (const b of susun()) for (const x of b.sel) for (const c of x.ch) { const k = kelasChord(c); if (k >= 0) { nama[k] = nama[k] || {}; nama[k][c] = (nama[k][c] || 0) + 1; } }
  const bagus = c => { const o = nama[kelasChord(c)]; return o ? Object.entries(o).sort((x, y) => y[1] - x[1])[0][0] : c; };
  let diganti = 0; const tulis = new Map();
  for (const b of susun()) b.sel.forEach((x, q) => {
    const t = sasaran(b, q); let ch = x.ch;
    if (t) { const A = ch.map(kelasChord), T = t.map(kelasChord); if (A[0] !== T[0] && !(T.length === 1 && A.length > 1 && A.includes(T[0]))) { ch = t.map(bagus); diganti++; } }
    if (!tulis.has(x.j)) tulis.set(x.j, []); tulis.get(x.j)[x.k] = ch;
  });
  for (const [j, sel] of tulis) { let prev = null; L[j] = '| ' + sel.map(c => { const s = c.join(' '), t = c.length === 1 && prev === s ? '%' : s.replace(/^N$/, 'N.C.'); prev = c.length === 1 ? s : null; return t; }).join(' | ') + ' |'; }
  return { chart: L.join('\n'), diganti, geser, cocok: dasar };
}
/** Keterangan letak vokal untuk AI: "5–8, 9–13" dari keras-pelannya track Vokal per bar. */
export function barVokal(energi) {
  const E = Array.from(energi || []), m = Math.max(0, ...E); if (!E.length || m <= 0) return '';
  const on = E.map(v => v > m * 0.12), out = []; for (let i = 0; i < on.length; i++) if (on[i]) { let j = i; while (j + 1 < on.length && on[j + 1]) j++; out.push(i === j ? String(i + 1) : (i + 1) + '–' + (j + 1)); i = j; }
  return out.join(', ');
}

/** Periksa hasil AI. petaLama = [{name,bars}] penanda sekarang. det = chord per bar dari audio (boleh kosong). */
export function periksaHasilAI(data, total, petaLama, det) {
  const bagian = rapikanBagian(data && data.sections, total);
  const dipakai = bagian || (petaLama || []).map(x => ({ name: x.name, bars: x.bars }));
  let chart = rapikanBar((data && data.chart) || '').trim();
  if (chart && !/^\{key:/i.test(chart) && data && data.kunci) chart = '{key: ' + String(data.kunci).slice(0, 8) + '}\n' + chart;
  const pas = pasKanBar(chart, dipakai), audio = det ? cocokkanAudio(pas.chart, dipakai, det) : null; if (audio) pas.chart = audio.chart;
  const ch = G().mmeParseChart ? G().mmeParseChart(pas.chart) : { blocks: [] };
  const cocok = dipakai.filter(x => G().mmeFindBlock && G().mmeFindBlock(ch, x.name)).length;
  return { bagian, chart: pas.chart, laporan: pas.laporan, cocok, jumlah: dipakai.length, audio };
}

/** Penanda bagian dari chart: panjang tiap bagian = jumlah kotak di baris bar-nya (| C | Am | % |).
 *  Judul ulang tanpa isi ([Chorus 3]) memakai panjang bagian bernama sama. Bagian yang chord-nya masih di atas lirik
 *  (tanpa baris bar) tidak bisa dihitung → masuk `kurang`. pre = bar sebelum ketukan 1 (dijadikan bagian "Awal"). */
export function petaDariChart(teks, total, pre) {
  const g = G(), hasil = { bagian: [], kurang: [], jumlah: 0, catatan: '' };
  if (!g.mmeParseChart || !String(teks || '').trim()) return hasil;
  const ch = g.mmeParseChart(teks);
  const hitung = b => {
    if (!b || !b.lines.length) return 0;
    if (b.lines.some(l => !l.bar && l.segs.some(x => x.c))) return -1;        // campur: chord di atas lirik
    return b.lines.filter(l => l.bar).reduce((a, l) => a + l.cells.length, 0);
  };
  for (const b of ch.blocks) {
    let n = hitung(b);
    if (!b.lines.length) n = hitung(g.mmeFindBlock ? g.mmeFindBlock(ch, b.name) : null);
    if (n > 0) hasil.bagian.push({ name: b.name, bars: n }); else hasil.kurang.push(b.name);
  }
  hasil.jumlah = hasil.bagian.reduce((a, x) => a + x.bars, 0);
  const T = +total || 0, P = Math.max(0, +pre || 0);
  if (T && P && hasil.jumlah + P <= T && hasil.jumlah !== T) hasil.bagian.unshift({ name: 'Awal', bars: P });
  if (T) isiUjung(hasil.bagian, T);
  const isi = hasil.bagian.reduce((a, x) => a + x.bars, 0);
  if (T && isi < T) hasil.catatan = 'Chart berisi ' + isi + ' bar, lagu ' + T + ' bar: ' + (T - isi) + ' bar terakhir menjadi bagian "Sisa".';
  else if (T && isi > T) hasil.catatan = 'Chart berisi ' + isi + ' bar, lagu hanya ' + T + ' bar: ' + (isi - T) + ' bar terakhir dipotong.';
  return hasil;
}
