/* Limiter pelindung di jalur paling akhir: puncak tidak pernah melewati batas (−1 dBFS), tanpa menambah volume.
   Melihat 3 ms ke depan. Mode Split: kiri (in-ear) dan kanan (PA) dijaga sendiri-sendiri, jadi click tidak menekan musik di PA. */
class MmeLimiter extends AudioWorkletProcessor {
  constructor(o) {
    super();
    const p = (o && o.processorOptions) || {};
    this.batas = p.batas || 0.891; this.gabung = !!p.gabung; this.on = p.on !== false;
    this.L = Math.max(16, Math.round(sampleRate * 0.003)); this.lepas = 1 - Math.exp(-1 / (sampleRate * 0.12));
    this.k = [0, 1].map(() => ({ tunda: new Float32Array(this.L), box: new Float32Array(this.L).fill(1), jum: this.L, dqV: new Float32Array(this.L + 2), dqI: new Float64Array(this.L + 2), a: 0, n: 0, env: 1 }));
    this.p = 0; this.i = 0; this.min = 1; this.hit = 0;
    this.port.onmessage = e => { const d = e.data || {}; if ('gabung' in d) this.gabung = !!d.gabung; if ('on' in d) this.on = !!d.on; };
  }
  /** gain untuk satu kanal: minimum puncak di jendela L (deque) → lepas pelan → rata-rata L contoh. */
  g(k, butuh, idx) {
    const C = k.dqV.length, L = this.L;
    while (k.n && k.dqV[(k.a + k.n - 1) % C] >= butuh) k.n--;
    const q = (k.a + k.n) % C; k.dqV[q] = butuh; k.dqI[q] = idx; k.n++;
    while (k.dqI[k.a] < idx - L) { k.a = (k.a + 1) % C; k.n--; }
    const m = k.dqV[k.a]; k.env = m < k.env ? m : k.env + (m - k.env) * this.lepas;
    k.jum += k.env - k.box[this.p]; k.box[this.p] = k.env;
    return k.jum / L;
  }
  process(inp, out) {
    const I = inp[0], O = out[0], N = O[0].length, a = I[0], b = I[1] || I[0], oa = O[0], ob = O[1], A = this.k[0], B = this.k[1], T = this.batas;
    for (let s = 0; s < N; s++) {
      const x = a ? a[s] : 0, y = b ? b[s] : 0; let px = Math.abs(x), py = Math.abs(y);
      if (this.gabung) px = py = px > py ? px : py;
      const on = this.on; let ga = this.g(A, on && px > T ? T / px : 1, this.i), gb = this.g(B, on && py > T ? T / py : 1, this.i);
      if (ga > 1) ga = 1; if (gb > 1) gb = 1;
      oa[s] = A.tunda[this.p] * ga; if (ob) ob[s] = B.tunda[this.p] * gb;
      A.tunda[this.p] = x; B.tunda[this.p] = y;
      const g = ga < gb ? ga : gb; if (g < this.min) this.min = g;
      this.i++; if (++this.p === this.L) { this.p = 0; let ja = 0, jb = 0; for (let j = 0; j < this.L; j++) { ja += A.box[j]; jb += B.box[j]; } A.jum = ja; B.jum = jb; }   // hitung ulang jumlah: galat pembulatan tidak menumpuk
    }
    this.hit += N; if (this.hit >= sampleRate * 0.06) { this.hit = 0; if (this.min < 0.999 || this.lapor) { this.lapor = this.min < 0.999; this.port.postMessage(this.min); } this.min = 1; }
    return true;
  }
}
registerProcessor('mme-limiter', MmeLimiter);
