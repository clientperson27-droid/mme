/* Samakan dengan AI: bahan untuk AI (peta lagu + chord per bar hasil deteksi) dan pemeriksaan hasilnya.
   AI menyusun ulang bagian lagu dan menulis chart dalam baris bar (| C | Am | % |) dengan lirik di bawahnya,
   lalu fungsi di sini memastikan jumlah bar tiap bagian pas dengan lagu sebelum dipakai. */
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

/** Periksa hasil AI. petaLama = [{name,bars}] penanda sekarang. */
export function periksaHasilAI(data, total, petaLama) {
  const bagian = rapikanBagian(data && data.sections, total);
  const dipakai = bagian || (petaLama || []).map(x => ({ name: x.name, bars: x.bars }));
  let chart = rapikanBar((data && data.chart) || '').trim();
  if (chart && !/^\{key:/i.test(chart) && data && data.kunci) chart = '{key: ' + String(data.kunci).slice(0, 8) + '}\n' + chart;
  const pas = pasKanBar(chart, dipakai);
  const ch = G().mmeParseChart ? G().mmeParseChart(pas.chart) : { blocks: [] };
  const cocok = dipakai.filter(x => G().mmeFindBlock && G().mmeFindBlock(ch, x.name)).length;
  return { bagian, chart: pas.chart, laporan: pas.laporan, cocok, jumlah: dipakai.length };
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
  const isi = hasil.bagian.reduce((a, x) => a + x.bars, 0);
  if (T && isi < T) hasil.catatan = 'Chart berisi ' + isi + ' bar, lagu ' + T + ' bar: ' + (T - isi) + ' bar terakhir menjadi bagian "Sisa".';
  else if (T && isi > T) hasil.catatan = 'Chart berisi ' + isi + ' bar, lagu hanya ' + T + ' bar: ' + (isi - T) + ' bar terakhir dipotong.';
  return hasil;
}
