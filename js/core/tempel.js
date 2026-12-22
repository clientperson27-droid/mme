/* Tempel & rapikan: teks apa adanya dari Google, situs chord, atau catatan → chart MME yang rapi.
   Membuang sampah (iklan, tautan, tab gitar, hak cipta), membetulkan kurung siku yang tidak berpasangan,
   menyeragamkan nama bagian, mengulang "Back to Reff", dan menamai bait otomatis bila tidak ada judul bagian. */
const G = () => (typeof window !== 'undefined' ? window : globalThis);

const SAMPAH = [
  /https?:\/\/|www\.|\.(com|net|org|id|co)\b/i,
  /^(chord|kunci gitar|kunci|lirik( lagu)?|lyrics?|lirik dan chord)\b.*(gitar|lagu|chord|lyrics)/i,
  /\b(ditulis oleh|penulis lagu|pencipta|written by|songwriters?|composer|produser|producer|label)\s*:/i,
  /^(sumber|source)\s*:/i, /musixmatch|lyricfind|genius|azlyrics|chordtela|ultimate[- ]guitar|e-chords|chordify/i,
  /©|\bcopyright\b|all rights reserved|hak cipta/i,
  /^(transpose|auto ?scroll|font|print|cetak|share|bagikan|download|unduh|simpan|favorit|rating|iklan|advertisement|baca juga|lihat juga|video|play|putar)\b/i,
  /^[eBGDAEbgdae]\s*\|[-\d|hpbrx\/\\~^.()* ]+\|?\s*$/,            // tab gitar
  /^[\s\-=_*~#.•·]{3,}$/                                          // garis pemisah
];
const NAMA_BAKU = [
  [/^(intro|int\.?$|pembuka)/i, 'Intro'], [/^(pre[- ]?(chorus|reff?)|pra[- ]?reff?)/i, 'Pre-Chorus'], [/^(verse|ayat|bait|v\.?$)/i, 'Verse'],
  [/^(chorus|reff?|refrain|ref\.?)/i, 'Chorus'], [/^bridge|^jembatan/i, 'Bridge'], [/^(interlude|int\.? ?music|musik|music|instrumen(tal)?)/i, 'Interlude'],
  [/^(solo|melodi)/i, 'Solo'], [/^(outro|ending|coda|penutup|akhir)/i, 'Outro'], [/^tag/i, 'Tag']
];

export function namaBaku(n) {
  const s = String(n || '').trim(), num = (s.match(/(\d+)\s*$/) || [])[1];
  for (const [re, nm] of NAMA_BAKU) if (re.test(s)) return nm + (num && nm !== 'Intro' && nm !== 'Outro' ? ' ' + num : '');
  return s.charAt(0).toUpperCase() + s.slice(1);
}
function kurungSiku(t) {
  const inline = t.replace(/\[[A-G][^\]\s]{0,8}\]/g, '');                    // chord ChordPro [G] tidak dihitung
  const a = (inline.match(/\[/g) || []).length, b = (inline.match(/\]/g) || []).length;
  if (a === b) return t;
  if (a > b) return t.replace(/^(\s*)\[(?![A-G][^\]\s]{0,8}\])/, '$1');
  return t.replace(/\](\s*)$/, '$1');
}
const kataLirik = t => String(t).toLowerCase().replace(/\[[^\]]*\]/g, ' ').replace(/[^a-z\u00C0-\u024F0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
function mirip(a, b) {
  if (!a || !b) return 0; const A = new Set(a.split(' ')), B = new Set(b.split(' ')); let s = 0; for (const x of A) if (B.has(x)) s++;
  return (2 * s) / (A.size + B.size);
}

/** opsi.namaPeta = nama bagian dari peta lagu (dipakai bila cocok). Kembali { teks, bagian, dibuang, punyaChord } */
export function rapikanTempelan(teks, opsi = {}) {
  const w = G(), isChordLine = w.mmeIsChordLine, header = w.mmeHeader;
  let lines = String(teks || '').replace(/\r/g, '').replace(/\u00A0/g, ' ').replace(/[\u200B-\u200D\uFEFF]/g, '').replace(/\t/g, '    ').split('\n').map(l => l.replace(/\s+$/, ''));
  let dibuang = 0; const catatan = [];
  lines = lines.filter(l => { const m = l.trim().match(/^capo\s*[:=]?\s*(\d{1,2})\b/i); if (m) { catatan.push('Capo ' + m[1]); return false; } return true; });
  lines = lines.filter(l => { const t = l.trim(); if (!t) return true; if (SAMPAH.some(re => re.test(t)) && !isChordLine(t)) { dibuang++; return false; } return true; });
  lines = lines.map(kurungSiku).map(l => (w.mmeRapikanBar ? w.mmeRapikanBar(l) : l));
  // kelompokkan jadi blok: judul bagian memulai blok baru, baris kosong memisah bait
  const blok = []; let cur = null;
  const baru = (nama, dariJudul) => { cur = { nama, dariJudul, lines: [] }; blok.push(cur); };
  for (const l of lines) {
    const t = l.trim();
    if (!t) { if (cur && cur.lines.length) cur = null; continue; }
    const ulang = t.match(/^[*\-(]*\s*(back to|kembali ke|ulang|repeat|balik ke)\s+(reff?|chorus|refrain|verse ?\d*|bridge)\b.*$/i);
    if (ulang) { baru(namaBaku(ulang[2]), true); cur.salinDari = namaBaku(ulang[2]).replace(/\s*\d+$/, ''); cur = null; continue; }
    const h = header(t);
    if (h) { baru(namaBaku(h.name), true); if (h.rest) cur.lines.push(h.rest); continue; }
    if (!cur) baru('', false);
    cur.lines.push(l);
  }
  // salin isi untuk "Back to Reff"
  for (const b of blok) if (b.salinDari && !b.lines.length) { const src = [...blok].reverse().find(x => x !== b && x.lines.length && x.nama.replace(/\s*\d+$/, '') === b.salinDari); if (src) b.lines = src.lines.slice(); }
  const punyaJudul = blok.some(b => b.dariJudul), punyaChord = lines.some(l => l.trim() && isChordLine(l.trim()));
  // gabungkan blok tanpa judul ke blok berjudul sebelumnya (bait lanjutan) bila ada judul di teks
  let B = [];
  for (const b of blok) { if (!b.lines.length && !b.dariJudul) continue; if (punyaJudul && !b.dariJudul && B.length) B[B.length - 1].lines.push('', ...b.lines); else B.push(b); }
  if (!punyaJudul) B = namaiOtomatis(B, isChordLine);
  else B.forEach((b, i) => { if (!b.nama) b.nama = b.lines.every(l => !l.trim() || isChordLine(l.trim())) ? (i === 0 ? 'Intro' : 'Interlude') : 'Verse'; });
  // nomori nama yang berulang: Verse, Verse 2 …; Chorus, Chorus 2 …
  const hit = {};
  for (const b of B) { const dasar = b.nama.replace(/\s*\d+$/, '') || 'Bagian'; hit[dasar] = (hit[dasar] || 0) + 1; if (!/\d+$/.test(b.nama)) b.nama = hit[dasar] > 1 || dasar === 'Verse' ? dasar + ' ' + hit[dasar] : dasar; }
  const out = B.map(b => '[' + b.nama + ']\n' + b.lines.join('\n').replace(/\n{3,}/g, '\n\n').trim()).join('\n\n');
  return { teks: (catatan.length ? '{c: ' + catatan.join(', ') + '}\n' : '') + out.trim() + '\n', bagian: B.length, dibuang, punyaChord, namaBagian: B.map(b => b.nama), catatan };
}

/** Tanpa judul bagian: bait berulang = Chorus, chord saja di awal/tengah/akhir = Intro/Interlude/Outro, sisanya Verse/Bridge. */
function namaiOtomatis(B, isChordLine) {
  const info = B.map(b => { const lirik = b.lines.filter(l => l.trim() && !isChordLine(l.trim())); return { b, kata: kataLirik(lirik.join(' ')), instr: !lirik.length }; });
  const ulang = info.map((x, i) => !x.instr && info.some((y, j) => j !== i && !y.instr && mirip(x.kata, y.kata) >= 0.72));
  let chorusKe = 0, sudahChorus = 0;
  info.forEach((x, i) => {
    if (x.instr) x.b.nama = i === 0 ? 'Intro' : i === info.length - 1 ? 'Outro' : 'Interlude';
    else if (ulang[i]) { x.b.nama = 'Chorus'; sudahChorus++; chorusKe++; }
    else x.b.nama = sudahChorus >= 2 && !info.slice(i + 1).some((y, j) => !y.instr && !ulang[i + 1 + j] && y !== x) ? 'Bridge' : 'Verse';
  });
  return B;
}
