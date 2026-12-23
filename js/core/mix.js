/* Mix per track: EQ 3 pita + potong bas, dan otomasi volume per bagian lagu.
   EQ disimpan di songs.mix[idTrack].eq, otomasi disimpan di bagiannya (sections[k].oto) supaya ikut bila bagian digeser. */

/* ---------- EQ ---------- */
export const EQ_F = { lc: 100, b: 110, t: 7000 };                     // potong bas, bass (shelf), treble (shelf)
export const EQ_MID = [[300, '300 Hz · dengung'], [900, '900 Hz · badan'], [2500, '2,5 kHz · kejelasan']];
export const EQ_MAKS = 12;
export const PRESET_EQ = [
  ['Datar', {}],
  ['Vokal jelas', { lc: 1, m: 3, mf: 2500, t: 2 }],
  ['Kurangi dengung', { lc: 1, m: -4, mf: 300 }],
  ['Bass tebal', { b: 4 }],
  ['Lebih cerah', { t: 4 }],
  ['Lebih lembut', { m: -2, mf: 2500, t: -4 }]
];
const jepit = (v, a, b) => Math.max(a, Math.min(b, v));
/** EQ rapi, atau null bila datar (tidak perlu disimpan / diproses). */
export function rapikanEq(e) {
  if (!e || typeof e !== 'object') return null;
  const g = v => Math.round(jepit(+v || 0, -EQ_MAKS, EQ_MAKS) * 2) / 2, o = { lc: e.lc ? 1 : 0, b: g(e.b), m: g(e.m), t: g(e.t), mf: EQ_MID.some(x => x[0] === +e.mf) ? +e.mf : 900 };
  if (!o.lc && !o.b && !o.m && !o.t) return null;
  if (!o.lc) delete o.lc; if (!o.b) delete o.b; if (!o.t) delete o.t; if (!o.m) { delete o.m; delete o.mf; }
  return o;
}
/** Rantai filter EQ: masuk → potong bas → bass → mid → treble → keluar. */
export function buatEq(ctx) {
  const f = (type, hz, q) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = hz; if (q != null) n.Q.value = q; return n; };
  const lc = f('highpass', 10, -3), b = f('lowshelf', EQ_F.b), m = f('peaking', 900, 0.9), t = f('highshelf', EQ_F.t);
  lc.connect(b); b.connect(m); m.connect(t);
  return { masuk: lc, keluar: t, lc, b, m, t, semua: [lc, b, m, t] };
}
export function aturEq(q, e, ctx, langsung) {
  e = e || {}; const s = (p, v) => { if (langsung) p.value = v; else p.setTargetAtTime(v, ctx.currentTime, 0.02); };
  s(q.lc.frequency, e.lc ? EQ_F.lc : 10); s(q.b.gain, +e.b || 0); s(q.m.gain, +e.m || 0); s(q.m.frequency, +e.mf || 900); s(q.t.gain, +e.t || 0);
}

/* ---------- Otomasi per bagian ---------- */
export const OTO_MAKS = 150;                                          // persen; 100 = sama dengan fader, 0 = diam
/** Level otomasi satu track di satu bagian: { v: 0..1.5, f: jumlah bar perpindahan }. */
export function levelOto(sec, id) {
  const x = sec && sec.oto && sec.oto[id]; if (x == null) return { v: 1, f: 0 };
  const a = Array.isArray(x) ? x : [x, 0]; return { v: jepit(+a[0] || 0, 0, OTO_MAKS) / 100, f: Math.min(Math.max(0, a[1] | 0), sec.bars || 99) };
}
/** Otomasi rapi untuk disimpan. ids = track yang ada (opsional; track lain dibuang). null bila kosong. */
export function rapikanOto(oto, ids) {
  if (!oto || typeof oto !== 'object') return null;
  const o = {}; let n = 0;
  for (const id of Object.keys(oto)) {
    if (ids && !ids.includes(id)) continue; if (n >= 64) break;
    const x = oto[id], a = Array.isArray(x) ? x : [x, 0], v = Math.round(jepit(+a[0], 0, OTO_MAKS)), f = jepit(a[1] | 0, 0, 8);
    if (!isFinite(v) || (v === 100 && !f)) continue; o[id] = f ? [v, f] : v; n++;
  }
  return n ? o : null;
}
/** Level awal bila mulai main di bar ke-k sebuah bagian (perpindahan pelan dihitung dari bagian sebelumnya). */
export function levelAwal(secs, i, k, id) {
  const { v, f } = levelOto(secs[i], id); if (!f || k >= f) return v;
  const dari = i > 0 ? levelOto(secs[i - 1], id).v : 0; return dari + (v - dari) * k / f;
}
export const teksLevel = v => (v <= 0.004 ? 'Diam' : Math.round(v * 100) + '%');

/** Penanda baru (dari chart / AI) mewarisi aba-aba, click, dan otomasi dari penanda lama bernama sama (berurutan). */
export function warisiBagian(baru, lama) {
  const sisa = (lama || []).slice(), kunci = n => String(n || '').toLowerCase().trim();
  return (baru || []).map(x => {
    const i = sisa.findIndex(y => kunci(y.name) === kunci(x.name)); if (i < 0) return x;
    const y = sisa.splice(i, 1)[0], o = Object.assign({}, x);
    if (y.cue && !o.cue) o.cue = y.cue; if (y.klik === false && o.klik === undefined) o.klik = false; if (y.pola && !o.pola) o.pola = y.pola; if (y.oto && !o.oto) o.oto = y.oto; if (y.note && !o.note) o.note = y.note;
    return o;
  });
}
