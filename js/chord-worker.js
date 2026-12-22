/* Deteksi chord dari audio (Web Worker). Masukan: audio mono 22,05 kHz + waktu ketukan + ketukan per bar,
   dan (bila lagu sudah dipisah instrumen) sinyal stem Bass terpisah: nada dasar diambil dari Bass yang bersih
   (tidak tercampur nada rendah keyboard/gitar) dan diberi bobot lebih besar.
   Cara kerja: spektrum → penekanan nada panjang (median waktu, meredam drum) → chroma 12 nada + chroma bass
   → rata-rata per ketukan → cocokkan 24 chord mayor/minor (+ bonus nada dasar & kunci lagu) → Viterbi agar tidak loncat-loncat
   → ringkas per bar (1 atau 2 chord per bar). Hasilnya perkiraan dan tetap perlu dicek telinga. */
const NAMA_S = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'], NAMA_F = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const KS_MAJ = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88], KS_MIN = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for (let len = 2; len <= n; len <<= 1) {
    const a = -2 * Math.PI / len, wr = Math.cos(a), wi = Math.sin(a), h = len >> 1;
    for (let i = 0; i < n; i += len) { let cr = 1, ci = 0; for (let k = 0; k < h; k++) { const p = i + k, q = p + h, tr = re[q] * cr - im[q] * ci, ti = re[q] * ci + im[q] * cr; re[q] = re[p] - tr; im[q] = im[p] - ti; re[p] += tr; im[p] += ti; const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr; } }
  }
}
/* Padatkan 12 kelas nada relatif terhadap yang terkuat (bukan nilai mutlak): rekaman jadi yang keras dulu membuat
   semua kelas nada hampir sama besar, sehingga seluruh lagu terbaca satu chord. */
const padat = (v, k) => { let m = 0; for (let j = 0; j < 12; j++) if (v[j] > m) m = v[j]; if (m <= 1e-9) { v.fill(0); return; } const s = 1 / Math.log1p(k); for (let j = 0; j < 12; j++) v[j] = Math.log1p(v[j] / m * k) * s; };
const med = (a) => { const b = Float32Array.from(a).sort(); return b[b.length >> 1]; };

function deteksi(x, sr, beatT, beatsPerBar, bassSinyal, op) {
  // beatsPerBar: angka, atau daftar jumlah ketukan tiap bar (lagu dengan bar pendek 2/4)
  const nKet = beatT.length - 1, isiBar = Array.isArray(beatsPerBar) || ArrayBuffer.isView(beatsPerBar) ? Array.from(beatsPerBar) : Array(Math.ceil(nKet / beatsPerBar)).fill(beatsPerBar);
  const awalBar = []; { let a = 0; for (const n of isiBar) { if (a >= nKet) break; awalBar.push([a, Math.min(nKet, a + n)]); a += n; } }
  const kuat = new Uint8Array(nKet + 1); for (const [a, z] of awalBar) { kuat[a] = 1; if (z - a >= 4) kuat[a + ((z - a) >> 1)] = 1; }   // tempat chord biasa berganti: ketukan 1 dan tengah bar
  const adaBass = !!(bassSinyal && bassSinyal.length);
  const N = 4096, HOP = 1024, nb = N / 2, win = new Float32Array(N);
  for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (N - 1));
  // peta bin → kelas nada (C2..C7) dan bass (E1..C4)
  const pcBin = new Int8Array(nb).fill(-1), bassBin = new Int8Array(nb).fill(-1), wBin = new Float32Array(nb), D = 4, srB = sr / D;
  for (let k = 1; k < nb; k++) { const f = k * sr / N, p = 69 + 12 * Math.log2(f / 440), pc = ((Math.round(p) % 12) + 12) % 12, dev = Math.abs(p - Math.round(p)); if (f >= 65 && f <= 2100 && dev < 0.4) { pcBin[k] = pc; wBin[k] = 1 - dev; } }
  for (let k = 1; k < nb; k++) { const f = k * srB / N, p = 69 + 12 * Math.log2(f / 440), dev = Math.abs(p - Math.round(p)); if (f >= 38 && f <= 140 && dev < 0.35) bassBin[k] = ((Math.round(p) % 12) + 12) % 12; }
  // sinyal bass: saring lolos-bawah sederhana lalu ambil tiap 4 sampel
  const xb = new Float32Array(Math.ceil(x.length / D)); { const src = adaBass ? bassSinyal : x; let a1 = 0, a2 = 0; const al = 1 - Math.exp(-2 * Math.PI * 300 / sr); for (let i = 0; i < src.length && i < x.length; i++) { a1 += al * (src[i] - a1); a2 += al * (a1 - a2); if (i % D === 0) xb[i / D] = a2; } }
  const nF = Math.max(1, Math.floor((x.length - N) / HOP) + 1), M = 7, ring = [], re = new Float32Array(N), im = new Float32Array(N);
  const chroma = new Float32Array(nF * 12), bass = new Float32Array(nF * 12), rms = new Float32Array(nF);
  const col = new Float32Array(M);
  const reB = new Float32Array(N), imB = new Float32Array(N);
  const spekBass = f => { const c = Math.round((f * HOP + N / 2) / D) - N / 2; for (let i = 0; i < N; i++) { reB[i] = (xb[c + i] || 0) * win[i]; imB[i] = 0; } fft(reB, imB); const bsx = bass.subarray(f * 12, f * 12 + 12); for (let k = 1; k < nb; k++) if (bassBin[k] >= 0) bsx[bassBin[k]] += Math.sqrt(reB[k] * reB[k] + imB[k] * imB[k]); padat(bsx, 5); };
  const spek = f => { const o = f * HOP; let e = 0; for (let i = 0; i < N; i++) { const v = (x[o + i] || 0); re[i] = v * win[i]; im[i] = 0; e += v * v; } rms[f] = Math.sqrt(e / N); fft(re, im); const m = new Float32Array(nb); for (let k = 0; k < nb; k++) m[k] = Math.sqrt(re[k] * re[k] + im[k] * im[k]); return m; };
  for (let f = 0; f < nF + (M >> 1); f++) {
    if (f < nF) ring.push(spek(f)); if (ring.length > M) ring.shift();
    const g = f - (M >> 1); if (g < 0 || g >= nF) continue;
    // median waktu per bin → menonjolkan nada yang bertahan (harmoni), meredam pukulan drum
    const ch = chroma.subarray(g * 12, g * 12 + 12), bs = bass.subarray(g * 12, g * 12 + 12);
    for (let k = 1; k < nb; k++) {
      if (pcBin[k] < 0) continue;
      for (let j = 0; j < ring.length; j++) col[j] = ring[j][k];
      ch[pcBin[k]] += (ring.length >= 3 ? med(col.subarray(0, ring.length)) : col[0]) * wBin[k];
    }
    padat(ch, 6);
    spekBass(g);
  }
  // rata-rata per ketukan
  const nBeat = beatT.length - 1, BC = new Float32Array(Math.max(1, nBeat) * 12), BB = new Float32Array(Math.max(1, nBeat) * 12), BE = new Float32Array(Math.max(1, nBeat));
  const tF = f => (f * HOP + N / 2) / sr;
  for (let b = 0; b < nBeat; b++) {
    const a = beatT[b], z = beatT[b + 1]; let n = 0;
    for (let f = Math.max(0, Math.floor((a * sr - N / 2) / HOP)); f < nF && tF(f) < z; f++) { if (tF(f) < a) continue; for (let j = 0; j < 12; j++) { BC[b * 12 + j] += chroma[f * 12 + j]; BB[b * 12 + j] += bass[f * 12 + j]; } BE[b] += rms[f]; n++; }
    if (n) { for (let j = 0; j < 12; j++) { BC[b * 12 + j] /= n; BB[b * 12 + j] /= n; } BE[b] /= n; }
  }
  // kunci lagu (Krumhansl)
  const tot = new Float32Array(12); for (let b = 0; b < nBeat; b++) for (let j = 0; j < 12; j++) tot[j] += BC[b * 12 + j];
  const kor = (p, prof) => { let ma = 0, mb = 0; for (let j = 0; j < 12; j++) { ma += tot[j]; mb += prof[j]; } ma /= 12; mb /= 12; let s = 0, da = 0, db = 0; for (let j = 0; j < 12; j++) { const a = tot[(j + p) % 12] - ma, b = prof[j] - mb; s += a * b; da += a * a; db += b * b; } return s / Math.sqrt(da * db || 1); };
  let key = { pc: 0, minor: false, h: 0 };
  // templat chord dengan deret harmonik (nada atas ikut dihitung agar D tidak tertukar dengan F#m)
  const HARM = [[0, 1], [0, 0.6], [7, 0.36], [0, 0.216], [4, 0.13], [7, 0.078]], TPL = [];
  for (let r = 0; r < 12; r++) for (let m = 0; m < 2; m++) { const t = new Float32Array(12); for (const n of [r, r + (m ? 3 : 4), r + 7]) for (const [o, w] of HARM) t[(n + o) % 12] += w; let q = 0; for (let j = 0; j < 12; j++) q += t[j] * t[j]; q = Math.sqrt(q); for (let j = 0; j < 12; j++) t[j] /= q; TPL.push(t); }
  // skor chord per ketukan
  const S = 25, emit = new Float32Array(Math.max(1, nBeat) * S), maxE = Math.max(1e-9, ...BE);
  for (let b = 0; b < nBeat; b++) {
    const c = BC.subarray(b * 12, b * 12 + 12), bs = BB.subarray(b * 12, b * 12 + 12); let nn = 0; for (let j = 0; j < 12; j++) nn += c[j] * c[j]; nn = Math.sqrt(nn) || 1;
    let bmax = 0, broot = -1; for (let j = 0; j < 12; j++) if (bs[j] > bmax) { bmax = bs[j]; broot = j; }
    let bsum = 0; for (let j = 0; j < 12; j++) bsum += bs[j]; const bJelas = bsum > 0 ? bmax / bsum : 0;
    let cm = 0; for (let j = 0; j < 12; j++) cm += c[j]; cm /= 12;
    let nz = 0; const cz = new Float32Array(12); for (let j = 0; j < 12; j++) { cz[j] = Math.max(0, c[j] - cm * 0.6); nz += cz[j] * cz[j]; } nz = Math.sqrt(nz) || 1;
    for (let r = 0; r < 12; r++) for (let m = 0; m < 2; m++) {
      const T = TPL[r * 2 + m], t3 = (r + (m ? 3 : 4)) % 12, t5 = (r + 7) % 12; let s = 0;
      for (let j = 0; j < 12; j++) s += cz[j] / nz * T[j];
      if (bmax > 0) { const br = bs[r] / bmax; s += (adaBass ? 1.0 * br * Math.min(1, bJelas * 6) : 0.45 * br * Math.min(1, bJelas * 3)); if (broot !== r && (broot === t3 || broot === t5)) s += 0.02; }
      emit[b * S + r * 2 + m] = s;
    }
    emit[b * S + 24] = BE[b] / maxE < 0.04 ? 0.9 : -0.5;              // N = tidak ada chord (hening)
  }
  if (op && op.cariKetukan) return cariKetukan(emit, S, nBeat, nada => (nada === 24 ? 'N' : NAMA_S[nada >> 1] + (nada & 1 ? 'm' : '')));
  // Viterbi
  const viterbi = (bonus) => {
    const beta = 34, stay = Math.log(0.9), pindah = [Math.log(0.003 / (S - 1)), Math.log(0.1 / (S - 1))], dp = new Float32Array(S), nx = new Float32Array(S), back = new Uint8Array(Math.max(1, nBeat) * S);
    const E = (b, s) => emit[b * S + s] + (bonus ? bonus[s] : 0);
    for (let s = 0; s < S; s++) dp[s] = beta * E(0, s);
    for (let b = 1; b < nBeat; b++) {
      const move = pindah[kuat[b]]; let best = -1e9, bi = 0; for (let s = 0; s < S; s++) if (dp[s] > best) { best = dp[s]; bi = s; }
      for (let s = 0; s < S; s++) { const a = dp[s] + stay, c = best + move; if (a >= c) { nx[s] = a; back[b * S + s] = s; } else { nx[s] = c; back[b * S + s] = bi; } nx[s] += beta * E(b, s); }
      dp.set(nx);
    }
    const path = new Uint8Array(Math.max(1, nBeat)); let bi = 0, best = -1e9; for (let s = 0; s < S; s++) if (dp[s] > best) { best = dp[s]; bi = s; }
    for (let b = nBeat - 1; b >= 0; b--) { path[b] = bi; bi = back[b * S + bi]; }
    return path;
  };
  // lintasan 1 tanpa kunci → kunci dari histogram chord (I, IV, V, vi …) dibantu profil Krumhansl → lintasan 2 dengan bonus diatonik
  const p1 = viterbi(null), hist = new Float32Array(24); for (const s of p1) if (s < 24) hist[s]++;
  const DMAJ = [[0, 0, 1.3], [2, 1, 0.7], [4, 1, 0.6], [5, 0, 1], [7, 0, 1.1], [9, 1, 0.9]], DMIN = [[0, 1, 1.3], [3, 0, 0.8], [5, 1, 0.9], [7, 1, 0.6], [7, 0, 0.8], [8, 0, 0.9], [10, 0, 0.9]];
  for (let p = 0; p < 12; p++) for (const minor of [false, true]) {
    let sc = 0; for (const [d, m, w] of minor ? DMIN : DMAJ) sc += w * hist[((p + d) % 12) * 2 + m];
    sc = sc / Math.max(1, nBeat) + 0.15 * kor(p, minor ? KS_MIN : KS_MAJ);
    if (!key.h || sc > key.h) key = { pc: p, minor, h: sc };
  }
  const majKey = key.minor ? (key.pc + 3) % 12 : key.pc, diat = new Set([[0, 0], [2, 1], [4, 1], [5, 0], [7, 0], [9, 1]].map(([d, m]) => ((majKey + d) % 12) * 2 + m));
  if (key.minor) diat.add(((key.pc + 7) % 12) * 2);                  // V mayor di kunci minor
  const bonus = new Float32Array(S); for (let s = 0; s < 24; s++) bonus[s] = diat.has(s) ? 0.04 : 0;
  const path = viterbi(bonus);
  const flat = [5, 10, 3, 8, 1, 6].includes(majKey) && majKey !== 6, nama = st => st === 24 ? 'N' : (flat ? NAMA_F : NAMA_S)[st >> 1] + (st & 1 ? 'm' : '');
  // ringkas per bar
  const bars = [];
  for (const [a, z] of awalBar) {
    const seg = Array.from(path.slice(a, z));
    if (!seg.length) break;
    const mayor = arr => { const h = {}; let m = arr[0], c = 0; for (const v of arr) { h[v] = (h[v] || 0) + 1; if (h[v] > c) { c = h[v]; m = v; } } return m; };
    const half = Math.ceil(seg.length / 2), A = mayor(seg.slice(0, half)), B = mayor(seg.slice(half));
    const satuan = seg.slice(0, half).filter(v => v === A).length >= Math.ceil(half * 0.6) && seg.slice(half).filter(v => v === B).length >= Math.ceil((seg.length - half) * 0.6);
    bars.push(A !== B && satuan && seg.length >= 4 ? [nama(A), nama(B)] : [nama(mayor(seg))]);
  }
  return { key: (flat ? NAMA_F : NAMA_S)[key.pc] + (key.minor ? 'm' : ''), bars };
}

/* Ketukan 1 & bar pendek dari pergantian chord. Chord biasanya berganti di ketukan 1, kadang di ketukan 3, jarang di 2/4.
   Bar 2 ketuk (2/4) hanya dicari bila lagu punya potongan chord yang berulang dengan jarak ganjil setengah bar
   (2 mod 4): tanda pasti ada bar pendek di antaranya. Letaknya dipilih yang membuat ulangan itu sejajar lagi dan
   pergantian chord paling sering jatuh di ketukan 1. */
function cariKetukan(emit, S, n, nama) {
  const beta = 34, GANTI = [0.6, 0.01, 0.3, 0.01], st = GANTI.map(x => Math.log(1 - x)), mv = GANTI.map(x => Math.log(x / (S - 1)));
  /** Viterbi chord untuk letak garis bar yang sudah ditentukan. fase(b) = posisi ketukan 0-3. */
  const jalan = (d, potong, lacak) => {
    let dp = new Float64Array(S), nx = new Float64Array(S), geser = d, k = 0; const back = lacak ? new Uint8Array(Math.max(1, n) * S) : null;
    for (let s = 0; s < S; s++) dp[s] = beta * emit[s];
    for (let b = 1; b < n; b++) {
      if (k < potong.length && b === potong[k]) { geser = b; k++; }
      const p = ((b - geser) % 4 + 4) % 4; let m = -1e18, mi = 0; for (let s = 0; s < S; s++) if (dp[s] > m) { m = dp[s]; mi = s; }
      const c = m + mv[p], o = b * S; for (let s = 0; s < S; s++) { const a = dp[s] + st[p]; if (a >= c) { nx[s] = a + beta * emit[o + s]; if (lacak) back[o + s] = s; } else { nx[s] = c + beta * emit[o + s]; if (lacak) back[o + s] = mi; } }
      const t = dp; dp = nx; nx = t;
    }
    let k2 = 0; for (let s = 1; s < S; s++) if (dp[s] > dp[k2]) k2 = s; const nilai = dp[k2]; if (!lacak) return { nilai };
    const ch = new Uint8Array(n); for (let b = n - 1; b >= 0; b--) { ch[b] = k2; k2 = back[b * S + k2]; } return { nilai, ch };
  };
  let down = 0, dasar = null; for (let d = 0; d < 4; d++) { const h = jalan(d, [], true); if (!dasar || h.nilai > dasar.nilai) { dasar = h; down = d; } }
  const ch = dasar.ch, W = 32, ulang = [], ganti = new Uint16Array(n + 1); for (let i = 1; i < n; i++) ganti[i + 1] = ganti[i] + (ch[i] !== ch[i - 1] ? 1 : 0);
  for (let L = 16; L < n - W; L++) {
    const cs = new Uint16Array(n - L + 1); for (let i = 0; i < n - L; i++) cs[i + 1] = cs[i] + (ch[i] === ch[i + L] && ch[i] !== 24 ? 1 : 0);
    for (let i = 0; i + W <= n - L;) { if (cs[i + W] - cs[i] >= 0.86 * W && ganti[i + W] - ganti[i] >= 5) { let j = i + W; while (j < n - L && cs[j + 1] - cs[j - 15] >= 13) j++; ulang.push([i, j, L]); i = j; } else i++; }
  }
  const total = ulang.reduce((a, [i, j]) => a + j - i, 0);
  const cocok = potong => { if (!total) return 1; const f = new Uint8Array(n); for (const q of potong) for (let i = q; i < n; i++) f[i] ^= 2; let ok = 0; for (const [i, j, L] of ulang) for (let k = i; k < j; k++) if ((f[k + L] - f[k] + L + 8) % 4 === 0) ok++; return ok / total; };
  let potong = [], yakin = cocok([]);
  if (ulang.some(u => u[2] % 4 === 2) && yakin < 0.8) {
    const nilai = (d, P) => jalan(d, P).nilai + 80 * cocok(P); let best = { v: nilai(down, []), d: down, P: [] };
    for (const d of [down, (down + 2) % 4]) for (let q = d + 14; q < n - 12; q += 4) {
      const v1 = nilai(d, [q]) - 3; if (v1 > best.v) best = { v: v1, d, P: [q] };
      for (let r = q + 18; r < n - 12; r += 4) { const c = cocok([q, r]); if (c < yakin + 0.3) continue; const v = nilai(d, [q, r]) - 6; if (v > best.v) best = { v, d, P: [q, r] }; }
    }
    const c = cocok(best.P); if (best.P.length && c > yakin + 0.3 && c >= 0.8) { potong = best.P; down = best.d % 4; yakin = c; }
  }
  return { down, potong, yakin, ulang: ulang.length, chord: Array.from(jalan(down, potong, true).ch, nama) };
}

onmessage = e => {
  try { const d = e.data; postMessage({ ok: true, hasil: deteksi(d.x, d.sr, d.beatT, d.barB || d.beatsPerBar || 4, d.xb || null, d.op) }); }
  catch (err) { postMessage({ ok: false, m: err.message || String(err) }); }
};
if (typeof module !== 'undefined') module.exports = { deteksi };
