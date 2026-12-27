/* Iringan otomatis: chart (chord + bagian) → not untuk tiap instrumen, menurut gaya.
   Hasil: { track: [{ t (dtk), d (dtk), n (midi) | p (nama drum), v (0–1), a (cara main) }] }. Tidak ada audio di sini; lihat instrumen.js. */

/* ---------- chord ---------- */
const PC = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 };
export function bacaChord(c) {
  const m = String(c || '').match(/^([A-G][#b]?)([^/]*)(?:\/([A-G][#b]?))?$/); if (!m || !(m[1] in PC)) return null;
  const q = m[2], r = PC[m[1]], minor = /^(m(?!aj)|min|-)/.test(q);
  let iv = /dim|°|o7?$/.test(q) ? [0, 3, 6] : /aug|\+/.test(q) ? [0, 4, 8] : /sus2/.test(q) ? [0, 2, 7] : /sus/.test(q) ? [0, 5, 7] : minor ? [0, 3, 7] : [0, 4, 7];
  if (/maj7|M7/.test(q)) iv = iv.concat(11); else if (/7|9|11|13/.test(q)) iv = iv.concat(10);
  return { r, iv, b: m[3] && m[3] in PC ? PC[m[3]] : r, dim: iv[2] === 6 };
}

/* ---------- gaya ---------- */
export const TRACK = {
  drum: { nama: 'Drum', warna: '#E5534B' }, marching: { nama: 'Drumband', warna: '#F0883E' }, bass: { nama: 'Bass', warna: '#F0883E' },
  gitarA: { nama: 'Gitar kiri', warna: '#E3B341' }, gitarB: { nama: 'Gitar kanan', warna: '#C69026' }, lead: { nama: 'Gitar melodi', warna: '#DAAA3F' },
  akustik: { nama: 'Gitar akustik', warna: '#C69026' }, brass: { nama: 'Brass', warna: '#F2CC60' }, string: { nama: 'Keyboard pad', warna: '#986EE2' }, hiasan: { nama: 'Hiasan', warna: '#FF7B72' },
  piano: { nama: 'Keyboard', warna: '#57AB5A' }, organ: { nama: 'Organ', warna: '#46954A' }, lyra: { nama: 'Bellyra', warna: '#6CB6FF' }
};
export const GAYA = {
  poppunk: { nama: 'Pop punk', ket: 'Gitar distorsi ritem kiri-kanan, gitar melodi, bass 1/8, dan drum bertenaga. Cocok ±130–180 BPM.', track: ['drum', 'bass', 'gitarA', 'gitarB', 'lead'], plus: ['akustik', 'piano', 'string', 'hiasan', 'organ', 'brass', 'marching', 'lyra'] },
  rock: { nama: 'Rock', ket: 'Distorsi tebal dengan setelan gitar rendah (drop C), chug di verse, melodi gitar garang. Cocok ±90–170 BPM.', track: ['drum', 'bass', 'gitarA', 'gitarB', 'lead'], plus: ['akustik', 'piano', 'string', 'hiasan', 'organ'] },
  poprock: { nama: 'Pop rock', ket: 'Tekanan di 2 dan 4, gitar lebih longgar, piano mengisi. Cocok ±80–130 BPM.', track: ['drum', 'bass', 'akustik', 'gitarA', 'gitarB', 'piano'], plus: ['lead', 'string', 'hiasan', 'brass', 'marching'] },
  reggae: { nama: 'Reggae', ket: 'One drop, skank gitar dan organ di tiap "dan". Cocok ±70–110 BPM.', track: ['drum', 'bass', 'akustik', 'organ'], plus: ['brass', 'piano', 'lead'] },
  akustik: { nama: 'Akustik', ket: 'Gitar akustik, bass, piano, perkusi ringan. Cocok ±60–120 BPM.', track: ['drum', 'bass', 'akustik', 'piano'], plus: ['string', 'lyra'] },
  mars: { nama: 'Mars / drumband', ket: 'Snare drumband, bass drum di tiap langkah, brass dan bellyra. Cocok ±100–130 BPM.', track: ['marching', 'bass', 'brass', 'lyra'], plus: ['drum', 'string', 'piano'] }
};
export const VARIAN = { '': 'Otomatis', hening: 'Mulai dari hening (petikan pelan)', tipis: 'Tipis (akustik & melodi)', pembuka: 'Pembuka (melodi gitar)', solo: 'Solo gitar', sedang: 'Sedang', cepat: 'Lebih bertenaga', ngebut: 'Ngebut (ketukan punk)', naik: 'Menanjak', penuh: 'Penuh', jeda: 'Jeda (drum & tepuk)', kosong: 'Kosong (tanpa iringan)' };

/** Peran bagian dari namanya + putaran ke berapa. */
export function varianOtomatis(nama, ke) {
  const n = String(nama || '').toLowerCase();
  if (/pre|build/.test(n)) return 'naik';
  if (/chorus|reff?|refrain/.test(n)) return 'penuh';
  if (/break|bridge|jeda/.test(n)) return 'jeda';
  if (/akustik|unplug/.test(n)) return 'tipis';
  if (/outro|ending|coda|tag/.test(n)) return 'penuh';
  if (/solo|melodi/.test(n)) return 'solo';
  if (/intro|inter|instr|musik/.test(n)) return 'pembuka';
  return ke >= 2 ? 'cepat' : 'sedang';
}

function acak(seed) { let s = seed >>> 0 || 1; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

/**
 * bars = [{ t, d (panjang bar, dtk), nk (ketukan), ch: [{ q, c }] , sec: { nama, varian, pos, len, terakhir, mulai } }]
 * gaya = kunci GAYA, pakai = daftar track.
 */
export function buatIringan(bars, gaya, pakai, opsi = {}) {
  const rendah = gaya === 'rock' ? 36 : 40; if (gaya === 'rock') gaya = 'poppunk';         // rock = pola pop punk, gitar ritem drop C
  const out = {}; for (const k of pakai) out[k] = [];
  const rnd = acak(opsi.seed || 43), P = new Set(pakai);
  let atas = null;                                                      // voicing terakhir (supaya pindah chord halus)
  bars.forEach((B, i) => {
    const bt = B.d / B.nk, v = B.sec.varian === 'solo' ? 'pembuka' : B.sec.varian, W = q => B.t + q * bt, next = bars[i + 1], akhir = B.sec.pos === B.sec.len - 1, tamat = i === bars.length - 1;
    const jit = ms => (rnd() - .5) * 2 * ms / 1000, kv = x => Math.max(.05, Math.min(1, x * (1 + (rnd() - .5) * .14)));
    const nada = (tr, q, d, n, vel, a) => { if (P.has(tr)) out[tr].push({ t: Math.max(0, W(q) + jit(tr === 'gitarB' ? 9 : tr === 'gitarA' ? 6 : 4)), d: d * bt, n, v: kv(vel), a }); };
    const petik = (tr, q, d, s, vel, a, naik) => { if (P.has(tr)) out[tr].push({ t: Math.max(0, W(q) + jit(tr === 'gitarB' ? 9 : tr === 'gitarA' ? 6 : 3)), d: d * bt, s, v: kv(vel), a, naik: naik ? 1 : 0 }); };   // beberapa senar sekaligus
    const pukul = (tr, q, p, vel) => { if (P.has(tr) && q < B.nk) out[tr].push({ t: Math.max(0, W(q) + jit(2.5)), p, v: kv(vel) }); };
    const pola = (tr, p, s, vel = 1) => { for (let k = 0; k < s.length; k++) { const c = s[k]; if (c === '.' || c === ' ') continue; pukul(tr, k * 4 / s.length, p, vel * (c === 'X' ? 1 : c === 'x' ? .78 : c === 'o' ? .5 : .3)); } };
    // chord yang berlaku di ketukan q (mulai dari yang terakhir ≤ q)
    const C = B.ch.length ? B.ch : [{ q: 0, c: null }], di = q => { let x = C[0]; for (const y of C) if (y.q <= q + 1e-6) x = y; return x.c; };
    const ruas = C.map((x, k) => ({ q: x.q, d: (k + 1 < C.length ? C[k + 1].q : B.nk) - x.q, c: x.c })).filter(x => x.c);
    const pw = c => { const r = rendah + ((c.r - rendah % 12 + 12) % 12); return c.dim ? [r, r + 6] : [r, r + 7, r + 12]; }, bs = pc => 28 + ((pc - 4 + 12) % 12);
    const tiga = c => {                                                 // triad rapat di sekitar C5
      const cand = []; for (let inv = 0; inv < 3; inv++) { const p = c.iv.slice(0, 3).map(x => c.r + x), s = p.slice(inv).concat(p.slice(0, inv).map(x => x + 12)); let b = s.map(x => x + 48); while (b[0] < 57) b = b.map(x => x + 12); while (b[0] > 68) b = b.map(x => x - 12); cand.push(b); }
      const ref = atas || [60, 64, 67]; cand.sort((a, b) => a.reduce((s, x, k) => s + Math.abs(x - ref[k]), 0) - b.reduce((s, x, k) => s + Math.abs(x - ref[k]), 0)); return (atas = cand[0]);
    };
    const chordTr = (tr, q, d, c, vel, a) => { for (const n of tiga(c)) nada(tr, q, d, n, vel, a); };
    if (v === 'kosong') return;
    if (v === 'hening' && !tamat) {                                     // dari sunyi: petikan satu-satu makin naik, dua ketukan terakhir berhenti total
      const n = B.sec.pos / Math.max(1, B.sec.len - 1), paruh = B.sec.pos >= B.sec.len / 2, stop = akhir ? Math.min(2, B.nk) : B.nk, kuat = .3 + .5 * n, dd = (q, d) => Math.min(d, stop - q);
      for (const x of ruas) {
        const r = 40 + ((x.c.r - 4 + 12) % 12), F = [r, r + 12, r + 12 + x.c.iv[1], r + 19, r + 24], U = [0, 3, 2, 3, 4, 3, 2, 3], T = tiga(x.c), pt = P.has('akustik') ? 'akustik' : P.has('gitarA') ? 'gitarA' : P.has('piano') ? 'piano' : 'lead';
        for (let q = x.q; q < Math.min(stop, x.q + x.d) - 1e-6; q += B.sec.pos === 0 ? 1 : .5) nada(pt, q, dd(q, 1.6), F[U[Math.round(q * 2) % 8]], kuat * (q % 1 ? .8 : 1)), pt === 'gitarA' && nada('gitarB', q, dd(q, 1.6), F[U[Math.round(q * 2) % 8]], kuat * (q % 1 ? .8 : 1));
        if (x.q < stop) { if (paruh) nada('bass', x.q, dd(x.q, x.d), bs(x.c.b), kuat * .8); for (const m of [T[0], T[2]]) nada('string', x.q, dd(x.q, x.d), m, kuat * .7); if (pt !== 'piano' && paruh) for (const m of T) nada('piano', x.q, dd(x.q, x.d), m, kuat * .7); }
      }
      if (paruh) for (let q = 0; q < stop; q++) { pukul('drum', q, 'hatp', kuat * .7); if (q % 2 === 0) pukul('drum', q, 'kick', kuat * .75); }
      if (akhir) { pukul('drum', 1, 'snare', .8); pukul('drum', 1.5, 'snare', .9); }
      return;
    }
    const G = gaya, duaBar = B.sec.pos % 2, empat = B.sec.pos % 4, fill = akhir && !tamat && B.nk === 4 || (empat === 3 && B.sec.len > 8 && B.sec.pos === 7), isi = q => !fill || q < 2;

    /* ================= DRUM ================= */
    if (tamat) { pukul('drum', 0, 'kick', 1); pukul('drum', 0, 'snare', .9); pukul('drum', 0, 'crash', 1); pukul('drum', 0, 'crash2', .9); pukul('marching', 0, 'mkick', 1); pukul('marching', 0, 'msnare', 1); }
    else if (G === 'poppunk' || G === 'poprock') {
      const pr = G === 'poprock', S = 'snare', potong = s => fill ? s.slice(0, 8) + '........' : s;
      if (B.sec.pos === 0 && !['sedang', 'jeda', 'tipis'].includes(v) || v === 'penuh' && empat === 0) pukul('drum', 0, 'crash', 1);
      if (v === 'tipis') { pola('drum', 'hat', 'x...x...x...x...', .5); if (B.sec.pos >= B.sec.len / 2) pola('drum', 'kick', 'X.......X.......', .7); if (akhir) pola('drum', S, '........o.o.xxXX', .85); }
      else if (v === 'jeda') { const sisa = B.sec.len - B.sec.pos; pola('drum', 'kick', sisa > 2 ? 'X...X...X...X...' : 'X.X.X.X.X.X.X.X.', .85); if (sisa > 2) pola('drum', 'clap', '....X.......X...', .85); pola('drum', 'hatp', '..x...x...x...x.', .7); if (sisa === 2) pola('drum', S, 'o...o...o.o.o.o.', .8); if (akhir) pola('drum', S, 'o.o.o.o.xxxxXXXX', .9); }
      else if (v === 'naik') {
        const sisa = B.sec.len - B.sec.pos;
        pola('drum', 'kick', sisa > 2 ? 'X.....x.........' : 'X...X...X...X...'); if (sisa > 2) pola('drum', S, '........X.......'); pola('drum', 'tom3', sisa > 2 ? 'x.x.x.x...x.x.x.' : '................', .75);
        if (sisa > 2) pola('drum', 'hato', 'x...x...x...x...', .55); else if (sisa === 2) pola('drum', S, 'o.o.o.o.x.x.x.x.', .9); else pola('drum', S, 'ooooooooxxxxXXXX', .95);
      } else if (v === 'ngebut' && !pr) {                              // kick & snare bergantian tiap 1/8 = ketukan punk
        pola('drum', 'kick', potong('X...X...X...X...')); pola('drum', S, potong('..X...X...X...X.'), .92); pola('drum', B.sec.pos >= 8 ? 'ride' : 'hat', potong('x.o.x.o.x.o.x.o.'), .8);
      } else if (v === 'cepat') { pola('drum', 'kick', potong(duaBar ? 'X.....x.X.x...x.' : 'X.....x.X.......')); pola('drum', S, potong('....X.......X...')); pola('drum', pr ? 'hat' : 'ride', potong('X.o.X.o.X.o.X.o.'), .72); }
      else if (v === 'penuh') {
        pola('drum', 'kick', potong(pr ? 'X.....x.X.......' : duaBar ? 'X..x..x.X.x...x.' : 'X.....x.X.x.....')); pola('drum', S, potong('....X.......X...')); pola('drum', pr ? 'ride' : 'hato', potong(pr ? 'x.o.x.o.x.o.x.o.' : 'X...X...X...X...'), pr ? .7 : .62); if (!pr && duaBar) pola('drum', 'crash2', potong('X...............'), .4);
      } else if (v === 'pembuka') { pola('drum', 'kick', potong(duaBar ? 'X.x...x.X.x...x.' : 'X.....x.X.x.....')); pola('drum', S, potong('....X.......X..o')); pola('drum', 'hato', potong('x...x...x...x...'), .6); }
      else { pola('drum', 'kick', potong(duaBar ? 'X.....x.X.x.....' : 'X.......X.x.....')); pola('drum', S, potong('....X.......X...'), .95); pola('drum', 'hat', potong('X.o.X.o.X.o.X.o.'), .75); if (duaBar) pukul('drum', 3.5, 'hato', .4); }
      if (fill && !['naik', 'jeda', 'tipis'].includes(v)) { if (rnd() < .5) { ['snare', 'snare', 'tom1', 'tom1', 'tom2', 'tom2', 'tom3', 'tom3'].forEach((p, k) => pukul('drum', 2 + k * .25, p, .75 + k * .03)); pukul('drum', 2, 'kick', .9); pukul('drum', 3, 'kick', .9); } else { [[2, 'snare'], [2.25, 'snare'], [2.5, 'tom1'], [3, 'snare'], [3.25, 'tom2'], [3.5, 'tom3'], [3.75, 'tom3']].forEach(([q, p]) => pukul('drum', q, p, .9)); pukul('drum', 2, 'kick', .9); } }
    } else if (G === 'reggae') {
      pola('drum', 'kick', v === 'penuh' ? 'X...X...X...X...' : '....X.......X...'); pola('drum', v === 'penuh' ? 'snare' : 'rim', '....X.......X...', .9); pola('drum', 'hat', v === 'sedang' ? 'o.X.o.X.o.X.o.X.' : 'o.X.oxX.o.X.oxX.', .7);
      if (B.sec.pos === 0 && v !== 'sedang') pukul('drum', 0, 'crash', .7); if (akhir && B.nk === 4) [[3, 'tom1'], [3.25, 'tom1'], [3.5, 'tom2'], [3.75, 'tom3']].forEach(([q, p]) => pukul('drum', q, p, .8));
    } else if (G === 'akustik') {
      const k = v === 'penuh' || v === 'cepat'; pola('drum', 'kick', k ? 'X.....x.X.......' : 'X.......x.......', .75); pola('drum', k ? 'snare2' : 'rim', '....X.......X...', k ? .55 : .7); pola('drum', 'shaker', 'x.o.x.o.x.o.x.o.', .5); if (v === 'pembuka' || v === 'penuh') pola('drum', 'tamb', '....x.......x...', .45);
    } else if (G === 'mars' && P.has('drum')) { pola('drum', 'hat', '..x...x...x...x.', .5); if (B.sec.pos === 0) pukul('drum', 0, 'crash', .8); }
    // snare & bass drum drumband
    if (P.has('marching') && !tamat) {
      const M = G === 'mars', KAD = ['X.ooX.ooX.x.oooo', 'X.ooX.ooXooooooo', 'X.ooX.x.X.ooX.x.', 'X.x.X.ooooooX...'];
      if (M || v === 'jeda' || v === 'pembuka' || v === 'naik' && B.sec.len - B.sec.pos <= 2) { pola('marching', 'msnare', KAD[(B.sec.pos + (B.sec.ke || 0)) % 4], v === 'jeda' || M ? 1 : .7); pola('marching', 'mkick', v === 'penuh' ? 'X...X...X...X...' : 'X.......X.......', M || v === 'jeda' ? 1 : .6); if (B.sec.pos === 0 && (M || v === 'jeda')) pukul('marching', 0, 'crash', .7); }
    }

    /* ================= HIASAN ================= */
    if (P.has('hiasan') && !tamat) {
      if (akhir && next && ['penuh', 'cepat', 'ngebut', 'pembuka', 'solo', 'jeda'].includes(next.sec.varian)) { const p = B.sec.len > 1 ? 2 : 1; if (next.sec.varian !== 'jeda') { const m = bars[i - p + 1]; out.hiasan.push({ t: m.t, d: B.t + B.d - m.t, p: 'riser', v: next.sec.varian === 'penuh' ? 1 : .6 }); } out.hiasan.push({ t: B.t, d: B.d, p: 'rcrash', v: .9 }); }
      if (B.sec.pos === 0 && i && ['penuh', 'pembuka'].includes(v)) out.hiasan.push({ t: B.t, d: 1.4, p: 'boom', v: 1 });
      if (v === 'penuh') { pola('hiasan', 'tamb', '..x.x...x.x.x...'.replace(/x/g, 'o'), .9); if (B.sec.pos >= B.sec.len / 2) pola('hiasan', 'clap', '....X.......X...', .8); }
      if (v === 'pembuka') pola('hiasan', 'tamb', '....x.......x...', .8);
    }

    /* ================= BASS ================= */
    for (const x of ruas) {
      const n = bs(x.c.b), n5 = n + (x.c.dim ? 6 : 7);
      if (tamat) { nada('bass', 0, B.nk, n, 1); continue; }
      if (G === 'reggae') { [[0, .9, 0], [1.5, .4, 0], [2, .9, 7], [3, .4, 12], [3.5, .4, 7]].forEach(([q, d, p]) => { if (q >= x.q && q < x.q + x.d) nada('bass', q, d, n + (p === 7 ? n5 - n : p), .95); }); continue; }
      if (G === 'akustik') { nada('bass', x.q, Math.min(1.8, x.d), n, .85); if (x.d >= 3) nada('bass', x.q + 2, 1.4, n5 > 43 ? n5 - 12 : n5, .7); continue; }
      if (G === 'mars') { for (let q = x.q; q < x.q + x.d - 1e-6; q++) nada('bass', q, .7, (q - x.q) % 2 && x.d >= 2 ? (n5 > 43 ? n5 - 12 : n5) : n, .95); continue; }
      if (v === 'tipis') continue;
      if (v === 'jeda') { nada('bass', x.q, Math.min(1.5, x.d), n, .9); if (x.d >= 3) nada('bass', x.q + 2, 1, n, .85); continue; }
      if (v === 'naik' && B.sec.len - B.sec.pos > 2) { nada('bass', x.q, x.d * .95, n, .95); continue; }
      const lg = G === 'poprock' && v === 'sedang' ? 1 : .5; for (let q = x.q; q < x.q + x.d - 1e-6; q += lg) nada('bass', q, lg * .92, n, q % 1 ? .82 : .98);
    }

    /* ================= GITAR DISTORSI ================= */
    for (const tr of ['gitarA', 'gitarB']) if (P.has(tr)) for (const x of ruas) {
      const N = pw(x.c), hit = (q, d, vel, a) => petik(tr, q, d, a === 'pm' ? N.slice(0, 2) : N, vel, a);
      if (tamat) { hit(0, B.nk, 1); continue; }
      if (v === 'tipis') continue;
      if (v === 'jeda') { if (B.sec.len - B.sec.pos <= 2) for (let q = x.q; q < x.q + x.d - 1e-6; q += .5) hit(q, .4, .55 + .1 * q, 'pm'); else if (x.q === 0) hit(0, Math.min(x.d, 3.5), .6); continue; }
      if (v === 'naik') { const s = B.sec.len - B.sec.pos; if (s > 2) hit(x.q, x.d * .97, .9); else for (let q = x.q; q < x.q + x.d - 1e-6; q += .5) hit(q, .46, .6 + .4 * (q / 4) * (s === 1 ? 1 : .6), s === 1 && q >= 2 ? '' : 'pm'); continue; }
      if (v === 'sedang') {                                           // palm mute 1/8, dibuka di awal bar ganjil & akhir frasa
        for (let q = x.q; q < x.q + x.d - 1e-6; q += .5) { const buka = G === 'poprock' ? q === x.q : (q === 0 && !duaBar) || (empat === 3 && q >= 3); hit(q, buka ? (G === 'poprock' ? Math.min(x.d, 1.5) : .48) : .4, buka ? .95 : q % 1 ? .72 : .85, buka ? '' : 'pm'); if (G === 'poprock' && buka) q += Math.min(x.d, 1.5) - .5; } continue;
      }
      if (G === 'poprock') { hit(x.q, Math.min(x.d, 1.45), .95); for (let q = x.q + 1.5; q < x.q + x.d - 1e-6; q += q % 1 ? .5 : 1) hit(q, .47, .8); continue; }
      if (v === 'ngebut') { for (let q = x.q; q < x.q + x.d - 1e-6; q += .5) hit(q, .5, q % 1 ? .8 : .95); continue; }
      const RIT = v === 'pembuka' ? [0, 1.5, 3] : v === 'cepat' ? [0, 1.5, 2, 3.5] : [0, 1, 1.5, 2.5, 3];      // dibiarkan berdering, 1/8 diisi akustik
      const L = RIT.filter(q => q > x.q + 1e-6 && q < x.q + x.d - 1e-6); L.unshift(x.q); L.forEach((q, k) => hit(q, (k + 1 < L.length ? L[k + 1] : x.q + x.d) - q - .02, k ? .82 : .95));
    }
    /* ================= AKUSTIK / ORGAN / PIANO / STRING ================= */
    if (P.has('akustik')) for (const x of ruas) {
      const r = 40 + ((x.c.r - 4 + 12) % 12), F = [r, r + 7, r + 12, r + 12 + x.c.iv[1], r + 19], genjreng = (q, d, vel, naik) => petik('akustik', q, d, naik ? F.slice(2).reverse() : F, vel, 'g', naik);
      if (tamat) { genjreng(0, B.nk, .9); continue; }
      if (G === 'reggae') { for (let q = Math.ceil(x.q - .5) + .5; q < x.q + x.d - 1e-6; q++) if (q >= x.q) petik('akustik', q, .16, tiga(x.c), .95, 'g', 1); continue; }
      if (G === 'poppunk' || G === 'poprock') {                        // ritem 1/8 rapat; isian 1/16 di akhir bar
        const H = v === 'naik' && B.sec.len - B.sec.pos > 2 ? [[0, .95, 0], [2, .8, 0], [3, .65, 0], [3.5, .6, 1]]
          : [[0, 1, 0], [1, .85, 0], [1.5, .6, 1], [2, .7, 0], [2.5, .65, 1], [3, .9, 0], [3.5, .65, 1]].concat(duaBar && v !== 'tipis' ? [[3.75, .5, 0]] : [], v === 'penuh' || v === 'cepat' || v === 'pembuka' ? [[.5, .6, 1]] : []).sort((a, b) => a[0] - b[0]);
        const L = H.filter(h => h[0] >= x.q - 1e-6 && h[0] < x.q + x.d - 1e-6); if (!L.length || L[0][0] > x.q + 1e-6) L.unshift([x.q, .8, 0]);
        L.forEach((h, k) => genjreng(h[0], (k + 1 < L.length ? L[k + 1][0] : x.q + x.d) - h[0] + .05, h[1], h[2])); continue;
      }
      if (v === 'jeda' || v === 'naik' && B.sec.len - B.sec.pos > 2) { genjreng(x.q, x.d, .8); continue; }
      [[0, 1, .95, 0], [1, .5, .7, 0], [1.5, .5, .6, 1], [2.5, .5, .65, 1], [3, .5, .8, 0], [3.5, .5, .6, 1]].forEach(([q, d, vel, up]) => { if (q >= x.q && q < x.q + x.d) genjreng(q, d, vel * (v === 'penuh' ? 1 : .85), up); });
    }
    if (P.has('organ')) for (const x of ruas) { if (G === 'reggae' && !tamat) { for (let q = x.q; q < x.q + x.d - 1e-6; q++) for (const n of tiga(x.c)) { nada('organ', q + .5, .2, n, .7); if (v !== 'sedang') nada('organ', q + .75, .15, n - 12, .4); } } else chordTr('organ', x.q, x.d * .97, x.c, .6); }
    if (P.has('piano')) for (const x of ruas) {
      const T = tiga(x.c); if (tamat || v === 'naik' || v === 'jeda') { for (const n of T) nada('piano', x.q, x.d, n, .75); nada('piano', x.q, x.d, bs(x.c.b) + 12, .7); continue; }
      if (G === 'poppunk') {                                             // keyboard: isian tinggi, tidak menutupi gitar
        if (v === 'sedang' || v === 'cepat') { for (const n of T) nada('piano', x.q, Math.min(x.d, 2), n + 12, .5); }
        else for (let q = x.q; q < x.q + x.d - 1e-6; q += .5) { const n = [T[2] + 12, T[1] + 12][Math.round(q * 2) % 2]; nada('piano', q, .55, n, q % 1 ? .55 : .8); if (q % 1 === 0) nada('piano', q, .9, T[0], .6); }
        continue;
      }
      if (G === 'akustik' && v !== 'penuh') { for (let q = x.q, k = 0; q < x.q + x.d - 1e-6; q += .5, k++) nada('piano', q, .9, [T[0], T[1], T[2], T[1]][k % 4], q % 1 ? .5 : .62); }
      else for (let q = x.q; q < x.q + x.d - 1e-6; q += 1) { for (const n of T) nada('piano', q, .85, n, q % 2 ? .6 : .78); if (q === x.q) nada('piano', q, x.d, bs(x.c.b) + 12, .75); }
    }
    if (P.has('string') && (v === 'penuh' || v === 'naik' || tamat || G === 'akustik' && v !== 'sedang')) for (const x of ruas) { const T = tiga(x.c); for (const n of [T[0], T[1], T[2], T[0] + 12]) nada('string', x.q, x.d * 1.02, n, v === 'naik' ? .5 + .4 * B.sec.pos / B.sec.len : .7); }
    /* ================= BRASS & BELLYRA ================= */
    if (P.has('brass')) {
      const M = G === 'mars', stab = (q, d, vel) => { const c = di(q); if (c) { chordTr('brass', q, d, c, vel); nada('brass', q, d, tiga(c)[0] - 12, vel * .8); } };
      if (tamat) stab(0, B.nk, 1);
      else if (v === 'pembuka' || M && v === 'penuh') (duaBar ? [[0, .9], [1, .4], [1.5, .4], [2, 1.8]] : [[0, .7], [.75, .25], [1, .9], [2, .45], [2.5, .45], [3, .9]]).forEach(([q, d]) => stab(q, d, .9));
      else if (v === 'penuh') { if (empat === 0) stab(0, 1.4, .95); if (empat === 1) [[2.5, .4], [3, .9]].forEach(([q, d]) => stab(q, d, .85)); if (empat === 3) [[0, .4], [1.5, .4], [2, 1.6]].forEach(([q, d]) => stab(q, d, .9)); }
      else if (v === 'cepat' || M) { if (empat === 3) [[2, .4], [2.5, .4], [3, .8]].forEach(([q, d]) => stab(q, d, .8)); }
      else if (v === 'naik') for (const x of ruas) chordTr('brass', x.q, x.d * .97, x.c, .35 + .5 * B.sec.pos / B.sec.len);
      else if (v === 'jeda' && duaBar) [[0, .4], [.5, .4], [1, .9]].forEach(([q, d]) => stab(q, d, .8));
    }
    if (P.has('lyra') && !tamat && (v === 'pembuka' || G === 'mars' && v !== 'naik' || v === 'penuh' && B.sec.pos >= B.sec.len / 2)) for (const x of ruas) {
      const T = tiga(x.c).map(n => n + 12), L = [T[0], T[2], T[1], T[2], T[0] + 12, T[2], T[1], T[2]]; for (let q = x.q; q < x.q + x.d - 1e-6; q += v === 'pembuka' ? .5 : 1) nada('lyra', q, .9, L[Math.round(q * 2) % 8], q % 1 ? .55 : .75);
    }
    if (tamat && P.has('lyra') && ruas[0]) nada('lyra', 0, 2, tiga(ruas[0].c)[2] + 12, .9);
  });
  if (P.has('lead')) buatMelodi(bars, out.lead, rnd, opsi.celah, P.has('akustik') || P.has('gitarA') || P.has('piano'));
  for (const k in out) out[k].sort((a, b) => a.t - b.t);
  return out;
}

/* ---------- gitar melodi ----------
   Nada kuat (ketukan 1 dan 3) selalu nada chord yang paling dekat dengan garis naik-turun frasa; nada di antaranya melangkah di tangga nada lagu.
   Irama diulang tiap 2 bar supaya jadi motif yang diingat, bukan petikan acak. */
const MAYOR = [0, 2, 4, 5, 7, 9, 11];
const IR = {
  a: [[0, 1.5], [1.5, .5], [2, 1], [3, .5], [3.5, .5]], b: [[0, 1], [1, .5], [1.5, .5], [2, 2]], c: [[0, .5], [.5, .5], [1, .5], [1.5, .5], [2, 1], [3, 1]], tutup: [[0, 1], [1, .5], [1.5, .5], [2, 1]],
  lari: [[0, .5], [.5, .5], [1, .5], [1.5, .5], [2, .5], [2.5, .5], [3, .5], [3.5, .5]], kebut: [[0, .5], [.5, .25], [.75, .25], [1, .5], [1.5, .25], [1.75, .25], [2, .5], [2.5, .25], [2.75, .25], [3, 1]],
  sinkop: [[0, .75], [.75, .75], [1.5, .5], [2, .75], [2.75, .75], [3.5, .5]], tahan: [[0, 2.5], [2.5, .5], [3, 1]], dua: [[0, 2], [2, 2]], panjang: [[0, 3], [3, 1]], tenang: [[0, 1.5], [1.5, .5], [2, 2]]
};
const FRASA = {                                                          // garis tinggi nada tiap setengah bar (midi) + irama tiap bar
  pembuka: [[77, 81, 79, 84, 81, 78, 79, 83, 84, 81, 79, 76, 81, 86, 83, 79], 'abacabac'],
  solo: [[77, 84, 88, 84, 86, 81, 83, 86, 84, 89, 88, 84, 90, 86, 83, 79], 'a b sinkop lari a kebut tahan tutup'.split(' ')],
  penuh: [[84, 81, 79, 84, 83, 79, 84, 88, 86, 83, 84, 79, 88, 84, 86, 84], ['panjang', 'dua', 'panjang', 'c', 'dua', 'panjang', 'dua', 'c']],
  jeda: [[76, 79, 84, 79, 76, 81, 84, 81, 77, 81, 84, 81, 79, 83, 85, 88], ['tenang', 'b', 'tenang', 'b', 'tenang', 'b', 'lari', 'lari']]
};
/** Tangga nada mayor yang paling cocok dengan chord satu bagian (lagu utuh jadi penengah bila seri). */
function nadaDasar(L) {
  const nilai = (B, bobot, S) => { for (const b of B) b.ch.forEach((x, j) => { if (!x.c) return; const d = ((j + 1 < b.ch.length ? b.ch[j + 1].q : b.nk) - x.q) * bobot; for (let k = 0; k < 12; k++) { const pas = x.c.iv.slice(0, 3).filter(v => MAYOR.includes((x.c.r + v - k + 24) % 12)).length; S[k] += d * (pas === 3 ? 1 : pas / 6) + (x.c.r === k && x.c.iv[1] === 4 ? d * .15 : 0); } }); return S; };
  const semua = nilai(L, 1, new Array(12).fill(0)), tot = L.length; return B => { const S = nilai(B, 1 / B.length, new Array(12).fill(0)); return S.map((v, k) => [v + .5 * semua[k] / tot, k]).sort((a, b) => b[0] - a[0])[0][1]; };
}
function buatMelodi(bars, out, rnd, celah, band) {
  const dasar = nadaDasar(bars); let i = 0;
  while (i < bars.length) {
    let z = i + 1; while (z < bars.length && bars[z].sec.pos) z++;
    const L = bars.slice(i, z), v = L[0].sec.varian, kunci = dasar(L), n = L.length, ujung = z === bars.length, N = [];
    const di = (B, q) => { let x = B.ch[0]; for (const y of B.ch) if (y.q <= q + 1e-6) x = y; return x ? x.c : null; };
    const tangga = c => { const S = new Set(MAYOR.map(x => (x + kunci) % 12)); if (c) c.iv.slice(0, 3).forEach((x, j) => { const p = (c.r + x) % 12; if (!S.has(p)) { S.delete((p + (j === 1 && x === 3 ? 1 : 11)) % 12); S.add(p); } }); return S; };
    const dekat = (S, m, lain) => { for (let d = 0; d < 9; d++) for (const x of [m + d, m - d]) if (S.has((Math.round(x) + 120) % 12) && Math.round(x) !== lain) return Math.round(x); return Math.round(m); };
    /* isi: irama → not; tinggi(b, q) = garis yang dituju */
    const isi = (b, ir, tinggi, vel, o = {}) => { const B = L[b]; for (const [q, d] of ir) if (q < B.nk - 1e-6) N.push({ b, q, d: Math.min(d, B.nk - q), m: tinggi(b, q), kuat: q % 2 === 0 || d >= 1 || !!o.awal1 && q === ir[0][0], v: vel, okt: !!o.okt, awal: !!o.awal && q === ir[0][0] }); };
    const F = FRASA[v], garis = F && ((b, q) => { const G = F[0], h = b * 2 + q / (L[b].nk / 2), x = Math.floor(h + 1e-6), p = G[x % 16], s = G[(x + 1) % 16]; return p + (s - p) * (h - x); });
    const bebas = b => { const B = L[b], C = celah && celah[i + b]; if (!C) return celah ? null : (b % 4 === 3 ? [Math.max(0, B.nk - 2), B.nk] : null); let a = -1, m = null; for (let u = 0; u <= C.length; u++) { if (u < C.length && C[u]) { if (a < 0) a = u; } else { if (a >= 0 && u - a >= 2 && (!m || u - a > m[1] - m[0])) m = [a, u]; a = -1; } } return m && [m[0] / 2, Math.min(m[1] / 2, m[0] / 2 + 3)]; };
    if (v === 'pembuka' || v === 'solo') L.forEach((B, b) => { const akhir = b === n - 1; if (ujung && akhir) return; const k = F[1][b % 8]; isi(b, IR[akhir ? 'tutup' : k], garis, v === 'solo' ? 1 : .95, { okt: v === 'pembuka', awal: v === 'solo' && b % 2 === 0 }); });
    else if (v === 'jeda' || v === 'tipis') L.forEach((B, b) => { const s = n - b; isi(b, IR[v === 'jeda' && s <= 2 ? 'lari' : F ? F[1][b % 6] : 'tenang'], F ? garis : (b, q) => 79 + 3 * Math.sin((b + q / 4) * .8), v === 'jeda' && s <= 2 ? .9 : .8, { okt: v === 'jeda' && s <= 2, awal: b % 2 === 0 }); });
    else if (v === 'penuh') L.forEach((B, b) => { if (ujung && b === n - 1) return; const C = bebas(b), pen = b < n / 2 ? .7 : .85; if (celah && C && C[1] - C[0] >= 2) { if (C[0] > 0) isi(b, [[0, C[0]]], garis, pen, { okt: true }); isi(b, IR.lari.filter(x => x[0] >= C[0]), (b, q) => 79 + 5 * (q - C[0]) / 2, .95, { okt: true }); } else isi(b, IR[F[1][b % 8]], garis, pen, { okt: true }); });
    else if (v === 'naik') L.forEach((B, b) => { const s = n - b; if (s <= 2) isi(b, IR.lari, (b, q) => 86 - (n - b - q / 4) * 6, s === 1 ? .95 : .75, { okt: true }); else if (b >= n / 2) isi(b, [[0, B.nk]], () => 76 + b - n / 2, .6, { okt: true }); });
    else if (v === 'hening') L.forEach((B, b) => { if (b < n / 2 || !band) return; const x = b - n / 2; isi(b, b === n - 1 ? [[0, 1], [1, 1]] : IR[x % 2 ? 'b' : 'a'], (b, q) => FRASA.pembuka[0][(x * 2 + (q >= 2 ? 1 : 0)) % 16] - 12, .5 + .35 * x / (n / 2), { awal: x === 0 }); });
    else if (v !== 'kosong') { let ke = 0; L.forEach((B, b) => { if (ujung && b === n - 1) return; const C = bebas(b); if (!C) return; const [a, y] = C, ir = []; for (let q = a; q < y - .25; q += .5) ir.push([q, .5]); if (ir.length > 1) ir[ir.length - 1][1] = Math.max(.5, y - ir[ir.length - 1][0]); const naik = ke++ % 2 === 0; isi(b, ir, (b, q) => (naik ? 74 + 10 * (q - a) / Math.max(.5, y - a) : 86 - 10 * (q - a) / Math.max(.5, y - a)), v === 'sedang' ? .9 : 1, { okt: v !== 'sedang', awal: true, awal1: true }); }); }
    if (ujung && v !== 'kosong') { const c = di(L[n - 1], 0); if (c) { const m = dekat(new Set([c.r]), 82); N.push({ b: n - 1, q: 0, d: L[n - 1].nk, m, kuat: true, tetap: m, v: 1, okt: true }); } }
    // tinggi nada: kuat → nada chord, lemah → langkah tangga nada menuju nada kuat berikutnya
    let kini = null; for (const x of N) if (x.kuat) { const c = di(L[x.b], x.q); x.n = x.tetap || dekat(new Set(c ? c.iv.slice(0, 3).map(y => (c.r + y) % 12) : MAYOR.map(y => (y + kunci) % 12)), x.m, x.d < 2 && kini && x.b - kini.b < 2 ? kini.n : undefined); kini = x; }
    N.forEach((x, j) => {
      if (x.n != null) return; let k = j; while (k < N.length && !N[k].kuat) k++;
      const l = N[j - 1], a = l && l.n != null && x.b - l.b < 2 ? l.n : x.m, b = k < N.length && N[k].b - x.b < 2 ? N[k].n : x.m, S = tangga(di(L[x.b], x.q)); let m = dekat(S, a + (b - a) / (k - j + 1));
      if (l && m === l.n) m = dekat(S, m + (b > a ? 1.5 : b < a ? -1.5 : j % 2 ? 1.5 : -1.5), l.n); x.n = m;
    });
    for (const x of N) { const B = L[x.b], bt = B.d / B.nk, e = { t: Math.max(0, B.t + x.q * bt + (rnd() - .5) * .006), d: x.d * bt * (x.d >= 1 ? .97 : .93), v: Math.max(.05, Math.min(1, x.v * (x.q % 1 ? .9 : 1) * (1 + (rnd() - .5) * .08))) }; if (x.okt) out.push(Object.assign(e, { s: [x.n - 12, x.n] })); else out.push(Object.assign(e, { n: x.n, a: x.awal ? 'geser' : x.d >= 1 ? 'getar' : '' })); }
    i = z;
  }
}
/** Sela kosong vokal per 1/8 ketukan tiap bar (true = vokal diam), supaya melodi gitar menjawab, bukan menabrak. */
export function celahVokal(buf, bars) {
  const d = buf.getChannelData(0), sr = buf.sampleRate, E = bars.map(b => Array.from({ length: Math.round(b.nk * 2) }, (_, u) => { const w = b.d / (b.nk * 2), a = Math.floor((b.t + u * w) * sr), z = Math.min(d.length, Math.floor((b.t + (u + 1) * w) * sr)); let s = 0, n = 0; for (let i = Math.max(0, a); i < z; i += 3) { s += d[i] * d[i]; n++; } return n ? s / n : 0; }));
  const A = E.flat().filter(x => x > 1e-6).sort((a, b) => a - b); if (!A.length) return null; const batas = A[Math.floor(A.length * .7)] * .16;     // 8 dB di bawah bagian yang lantang
  return E.map(r => r.map(x => x < batas));
}

/** Bar untuk iringan dari lagu yang sedang dimuat (engine.song) + chart. F = { cari, linimasa } dari chart.js. */
export function barDariLagu(song, chart, F, varian = {}) {
  const out = [], ke = {};
  song.sections.forEach((s, k) => {
    const dasar = String(s.name).toLowerCase().replace(/\s*\d+$/, ''), u = ke[dasar] = (ke[dasar] || 0) + 1, ev = F.linimasa(F.cari(chart, s.name), s.bars), v = varian[k] || varianOtomatis(s.name, u); let kini = null;
    for (let b = 0; b < s.bars; b++) {
      const i = s.start + b, t = song.barT[i], d = song.barT[i + 1] - t, nk = song.ketukBar ? song.ketukBar(i) : song.beats, ch = [];
      const di = ev.filter(e => e.pos >= b - 1e-6 && e.pos < b + 1 - 1e-6);
      if (kini && (!di.length || di[0].pos > b + 1e-6)) ch.push({ q: 0, c: kini });
      for (const e of di) { const c = bacaChord(e.c); kini = c; ch.push({ q: Math.round((e.pos - b) * nk * 4) / 4, c }); }
      out.push({ t, d, nk, ch: ch.filter((x, j) => !j || x.c !== ch[j - 1].c), sec: { nama: s.name, varian: v, pos: b, len: s.bars, ke: u } });
    }
  });
  return out;
}

/* ---------- MIDI (untuk Logic, FL Studio, dll.) ---------- */
const GM = { bass: 33, gitarA: 30, gitarB: 30, lead: 29, akustik: 25, brass: 61, string: 48, piano: 0, organ: 16, lyra: 9 };
const HI = { riser: 0, rcrash: 0, boom: 36 };
const GMD = { kick: 36, kick2: 36, snare: 38, snare2: 40, rim: 37, hat: 42, hato: 46, hatp: 44, tom1: 50, tom2: 47, tom3: 43, crash: 49, crash2: 57, ride: 51, bell: 53, china: 52, tamb: 54, clap: 39, msnare: 38, mkick: 35, shaker: 70, conga1: 63, conga2: 64 };
/** Not → berkas MIDI tipe 1. kunciBar = waktu tiap awal bar + jumlah ketukan → peta tempo, jadi grid di DAW sama dengan lagunya. */
export function keMidi(not, bars) {
  const PPQ = 480, vl = n => { const b = [n & 127]; while (n >>= 7) b.unshift(n & 127 | 128); return b; }, teks = s => [...new TextEncoder().encode(s)], u32 = n => [n >>> 24, n >>> 16 & 255, n >>> 8 & 255, n & 255];
  let tk = 0; const tb = bars.map(b => { const x = tk; tk += b.nk * PPQ; return x; });
  const kt = t => { let lo = 0, hi = bars.length - 1; while (lo < hi) { const m = lo + hi + 1 >> 1; bars[m].t <= t + 1e-6 ? lo = m : hi = m - 1; } return Math.max(0, Math.round(tb[lo] + (t - bars[lo].t) / bars[lo].d * bars[lo].nk * PPQ)); };
  const chunk = ev => { ev.sort((a, b) => a[0] - b[0] || a[2] - b[2]); let l = 0; const d = []; for (const [t, b] of ev) { d.push(...vl(t - l), ...b); l = t; } d.push(0, 255, 47, 0); return [77, 84, 114, 107, ...u32(d.length), ...d]; };
  const meta = []; let lt = 0, ln = 0; bars.forEach((b, i) => { const us = Math.round(b.d / b.nk * 1e6); if (Math.abs(us - lt) > 20) { meta.push([tb[i], [255, 81, 3, us >> 16 & 255, us >> 8 & 255, us & 255], 0]); lt = us; } if (b.nk !== ln) { meta.push([tb[i], [255, 88, 4, b.nk, 2, 24, 8], 0]); ln = b.nk; } if (b.sec.pos === 0) { const s = teks(b.sec.nama).slice(0, 120); meta.push([tb[i], [255, 6, s.length, ...s], 1]); } });
  const T = [chunk(meta)]; let ch = 0;
  for (const k of Object.keys(not)) {
    if (!not[k].length) continue; const drum = k === 'drum' || k === 'marching' || k === 'hiasan', c = drum ? 9 : (ch === 9 && ch++, ch++), nm = teks(TRACK[k].nama), ev = [[0, [255, 3, nm.length, ...nm], 0]]; if (!drum) ev.push([0, [192 | c, k in GM ? GM[k] : 0], 0]);
    for (const e of not[k]) { const a = kt(e.t), z = drum ? a + 60 : Math.max(a + 30, kt(e.t + e.d) - 5); (e.s || [drum ? GMD[e.p] || HI[e.p] || null : e.n]).forEach((n, j) => { if (n == null) return; const g = e.a === 'g' ? j * 8 : 0; ev.push([a + g, [144 | c, n, Math.max(1, Math.round(e.v * 118))], 2]); ev.push([Math.max(a + g + 20, z), [128 | c, n, 0], 1]); }); }
    T.push(chunk(ev));
  }
  return new Uint8Array([77, 84, 104, 100, 0, 0, 0, 6, 0, 1, 0, T.length, PPQ >> 8, PPQ & 255, ...T.flat()]);
}
