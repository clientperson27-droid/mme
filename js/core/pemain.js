/* Pemain: satu AudioContext + Engine untuk seluruh aplikasi, memuat lagu dari data lokal. */
import { Engine, makeSong, setSections, decode, keMono } from './engine.js';
import { DB } from './db.js';
import { Berkas } from './berkas.js';
import { Cloud } from './cloud.js';
import { Setelan, pakaiMono } from './setelan.js';
import { Sesi } from './sesi.js';
import { bus } from './util.js';
import { adaDialog } from './ui.js';
import { tempoLagu, rapikanTempo } from './tempo.js';
import { nadaLagu, rapikanNada, namaNada, siapkanNada, NADA_MEM, teksGeser } from './nada.js';

const BUF = new Map();             // hash[~p<n>][:m] → AudioBuffer (cache decode; ~p<n> = nada digeser n semitone)
const CUES = {};                   // bahasa → { key: AudioBuffer }
let wake = null;

export function beatsDari(meter) { const m = String(meter || '4/4').match(/^(\d+)\s*\/\s*(\d+)/); if (!m) return 4; const a = +m[1], b = +m[2]; return b === 8 && a % 3 === 0 ? a / 3 : a; }

export const Pemain = {
  ctx: null, E: null, laguId: null, row: null, memuat: false, kendali: null,
  siap() { return !!this.E; },
  /** Buat AudioContext (aman dipanggil berulang). */
  async siapkan() {
    if (this.E) { try { await this.ctx.resume(); } catch (e) { } return this.E; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) throw new Error('Browser ini tidak mendukung Web Audio.');
    try { this.ctx = new AC({ latencyHint: 'playback' }); } catch (e) { this.ctx = new AC(); }
    this.E = new Engine(this.ctx);
    this.E.onmsg = m => bus.emit('pesan', m);
    this.E.onselesai = () => { this.lepasLayar(); bus.emit('selesai', this.laguId); };
    this.terapkanSetelan();
    this.muatAba().catch(() => bus.emit('pesan', 'Aba-aba suara gagal dimuat di browser ini.'));
    return this.E;
  },
  terapkanSetelan() {
    const E = this.E; if (!E) return;
    E.mode = Setelan.mode; E.swap = Setelan.swap; E.route();
    E.opt = { countIn: +Setelan.countIn, acap: +Setelan.acap, cues: !!Setelan.cues, sub: !!Setelan.sub, hitung: !!Setelan.cues && Setelan.hitungSuara !== false, gaya: Setelan.gayaAba === 'katahitung' ? 'katahitung' : 'kata' };
    if (E.limiter || Setelan.limiter !== false) E.pasangLimiter(Setelan.limiter !== false).catch(() => { });
    const t = this.ctx.currentTime, jalan = this.ctx.state === 'running';
    const atur = (g, v) => { if (jalan) g.setTargetAtTime(v, t, 0.02); else { g.cancelScheduledValues(0); g.value = v; } };   // konteks berhenti: langsung, agar tidak tertahan
    atur(E.master.gain, Setelan.master / 100);
    atur(E.clickBus.gain, Setelan.klikOn === false ? 0 : Setelan.klik / 100);
    atur(E.cueBus.gain, Setelan.aba / 100);
    atur(E.panKlik.pan, Math.max(-1, Math.min(1, (+Setelan.panKlik || 0) / 100))); atur(E.panAba.pan, Math.max(-1, Math.min(1, (+Setelan.panAba || 0) / 100)));
  },
  async muatAba() {
    const lang = Setelan.bahasa === 'id' ? 'id' : 'en';
    if (!CUES[lang]) {
      const r = await fetch('audio/cues-' + lang + '.json'), j = await r.json(), out = {};
      await Promise.all(Object.entries(j).map(async ([k, b64]) => { const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); out[k] = await decode(this.ctx, u.buffer); }));
      CUES[lang] = out;
    }
    if (this.E) this.E.cueBufs = CUES[lang];
  },
  /** Track lagu yang audionya belum ada di perangkat */
  kurang(songId) { return DB.semua('song_tracks').filter(t => t.song_id === songId && t.file_hash && !Berkas.ada(t.file_hash)); },
  /**
   * Muat lagu ke mesin. op.mix = override mix (setlist), op.nada = nada audio (bawaan: nada lagu). Kembali model lagu.
   * Audio yang belum ada diunduh dulu bila online.
   */
  async muat(songId, op = {}) {
    await this.siapkan();
    const row = DB.get('songs', songId); if (!row) throw new Error('Lagu tidak ditemukan.');
    this.memuat = true; bus.emit('memuat', { id: songId, on: true });
    try {
      const rows = DB.semua('song_tracks').filter(t => t.song_id === songId).sort((a, b) => (a.position || 0) - (b.position || 0));
      for (const tr of rows) if (tr.file_hash && !Berkas.ada(tr.file_hash)) { bus.emit('memuat', { id: songId, on: true, teks: 'Mengunduh ' + tr.name + '…' }); await Cloud.unduh(tr); }
      const mono = pakaiMono(), tracks = [];
      const nada = op.nada != null ? rapikanNada(op.nada) : nadaLagu(row);
      if (nada) await siapkanNada(songId, nada, ab => decode(this.ctx, ab), x => bus.emit('memuat', { id: songId, on: true, teks: 'Menggeser nada ' + x.nama + ' (' + x.i + '/' + x.n + ', ' + teksGeser(nada) + ')… sekali saja, lalu tersimpan.' }));
      for (const tr of rows) {
        if (!tr.file_hash) continue;
        const nm = nada ? namaNada(tr.file_hash, nada) : tr.file_hash;
        let buf = BUF.get(nm + (mono ? ':m' : ''));
        if (!buf) {
          bus.emit('memuat', { id: songId, on: true, teks: 'Membuka ' + tr.name + '…' });
          if (nada && NADA_MEM.has(nm)) buf = NADA_MEM.get(nm);
          else {
            const blob = await Berkas.ambil(nm); if (!blob) throw new Error('Audio "' + tr.name + '" tidak ada di perangkat.');
            buf = await decode(this.ctx, await blob.arrayBuffer());
          }
          if (mono) buf = keMono(this.ctx, buf);
          BUF.set(nm + (mono ? ':m' : ''), buf);
        }
        const m = Object.assign({}, (row.mix || {})[tr.id], ((op.mix || {})[tr.id]));
        tracks.push({ id: tr.id, name: tr.name, color: tr.color, buffer: buf, vol: m.vol != null ? m.vol : (tr.vol != null ? +tr.vol : 0.85), mute: !!m.mute, output: m.output || tr.output || 'PA', pan: +m.pan || 0, eq: m.eq || null });
      }
      const song = modelLagu(row, tracks); song.nada = nada;
      const lanjut = this.tempoLaguId === songId && op.tempo == null;           // lagu sama dimuat ulang (mis. track diubah): tempo latihan tetap
      this.E.setSong(song); this.laguId = songId; this.row = row; this.nada = nada; this.tempoLaguId = songId;
      await this.aturTempo(op.tempo != null ? op.tempo : lanjut ? Math.round(this.E.rate * 100) : tempoLagu(row));
      this.bersihkanCache([songId].concat(op.simpan || []), nada);
      bus.emit('lagu', { id: songId });
      return song;
    } finally { this.memuat = false; bus.emit('memuat', { id: songId, on: false }); }
  },
  /** Buang buffer yang tidak dipakai lagu sekarang / lagu yang disiapkan */
  bersihkanCache(ids, nada) {
    // simpan hanya versi nada yang dipakai: lagu sekarang (nada) dan lagu yang disiapkan (nada lagunya)
    const pakai = new Set();
    ids.forEach((id, i) => { const n = i === 0 && nada != null ? nada : nadaLagu(DB.get('songs', id)); for (const t of DB.semua('song_tracks')) if (t.song_id === id && t.file_hash) pakai.add(n ? namaNada(t.file_hash, n) : t.file_hash); });
    for (const k of [...BUF.keys()]) if (!pakai.has(k.replace(/:m$/, ''))) BUF.delete(k);
  },
  /** Siapkan (decode) lagu berikutnya di latar agar pindah lagu tanpa menunggu */
  async siapkanLatar(songId, nadaOp) {
    if (!songId || pakaiMono() && (navigator.deviceMemory || 8) <= 3) return;
    try {
      const mono = pakaiMono(), row = DB.get('songs', songId), nada = nadaOp != null ? rapikanNada(nadaOp) : nadaLagu(row);
      for (const tr of DB.semua('song_tracks').filter(t => t.song_id === songId && t.file_hash)) {
        const nm = nada ? namaNada(tr.file_hash, nada) : tr.file_hash, k = nm + (mono ? ':m' : '');
        if (BUF.has(k) || !Berkas.ada(nm)) continue;          // nada belum diproses: diproses saat lagu dibuka (tidak di latar, agar lagu yang sedang main tidak tersendat)
        let b = await decode(this.ctx, await (await Berkas.ambil(nm)).arrayBuffer()); if (mono) b = keMono(this.ctx, b); BUF.set(k, b);
      }
    } catch (e) { }
  },
  async main() {
    const E = this.E; if (!E || !E.song || this.memuat) return;
    if (E.playing) { E.stop(); this.lepasLayar(); bus.emit('pesan', 'Berhenti. Main lagi mulai dari awal section ini.'); }
    else { await E.play(); this.tahanLayar(); }
    bus.emit('transport');
  },
  /** Tempo main dalam persen (100 = asli), langsung berlaku. Hanya di perangkat ini; tempo tim ada di songs.mix.tempo. */
  async aturTempo(p) {
    if (!this.E) return; p = rapikanTempo(p);
    try { await this.E.aturTempo(p / 100); } catch (e) { bus.emit('pesan', 'Tempo tidak bisa diubah di browser ini: ' + e.message); try { await this.E.aturTempo(1); } catch (er) { } }
    bus.emit('tempo', this.tempo());
  },
  /** Halaman lagu ditinggal: tempo latihan kembali ke asli supaya tidak terbawa ke lagu lain atau ke panggung. */
  lepasTempo() { this.tempoLaguId = null; if (this.E && this.E.rate !== 1) { this.stop(); this.aturTempo(100); } },
  async pastikanTempo(id) { if (this.tempoLaguId === id) return; this.tempoLaguId = id; await this.aturTempo(tempoLagu(DB.get('songs', id))); },
  tempo() { return this.E ? Math.round(this.E.rate * 100) : 100; },
  stop() { if (this.E && this.E.playing) { this.E.stop(); this.lepasLayar(); bus.emit('transport'); } },
  async tahanLayar() { try { wake = await navigator.wakeLock.request('screen'); this.wakeStatus = 'aktif'; } catch (e) { this.wakeStatus = 'tidak tersedia'; } },
  lepasLayar() { try { wake && wake.release(); } catch (e) { } wake = null; },
  /** Tombol M: tandai awal section baru di bar terdekat; disimpan ke peta lagu. */
  async tandai() {
    const E = this.E, s = E && E.song, p = E && E.pos();
    if (!s) return;
    if (!Sesi.boleh('konten')) { bus.emit('pesan', 'Hanya Admin dan MD yang bisa mengubah peta lagu.'); return; }
    if (!E.playing || !p || p.kind !== 'song') { bus.emit('pesan', 'Putar lagu dulu, lalu tekan M tepat saat section baru dimulai.'); return; }
    const b = p.f < 0.5 ? p.bar : p.bar + 1;
    if (b <= 0 || b >= s.total || s.starts.has(b)) { bus.emit('pesan', 'Sudah ada batas section di bar ini.'); return; }
    let n = 1; for (const x of s.sections) if (/^Bagian baru/.test(x.name)) n++;
    const salin = x => { const o = { name: x.name, bars: x.bars, note: x.note || '' }; if (x.cue) o.cue = x.cue; if (x.klik === false) o.klik = false; if (x.oto) o.oto = x.oto; return o; };
    const list = []; for (const x of s.sections) { if (b > x.start && b < x.end) { list.push(Object.assign(salin(x), { bars: b - x.start })); list.push(Object.assign({ name: 'Bagian baru ' + n, bars: x.end - b, note: '' }, x.oto ? { oto: x.oto } : {})); } else list.push(salin(x)); }
    setSections(s, list);
    await DB.simpan('songs', { id: this.laguId, sections: list });
    bus.emit('peta', this.laguId);
    bus.emit('pesan', 'Section baru ditandai mulai bar ' + (b + 1) + '. Ganti namanya di Peta lagu.');
  },
  puncak(a) { if (!this._tb) this._tb = new Float32Array(256); a.getFloatTimeDomainData(this._tb); let m = 0; for (let i = 0; i < this._tb.length; i++) { const v = Math.abs(this._tb[i]); if (v > m) m = v; } return m; }
};

/** Baris lagu (DB) → model lagu untuk Engine */
export function modelLagu(row, tracks) {
  const bm = row.beat_map || {}, beats = bm.beats || beatsDari(row.meter), secs = Array.isArray(row.sections) && row.sections.length ? row.sections : null;
  let bars = 0;
  if (!bm.barT) { const bd = 60 / (+row.bpm || 90) * beats; bars = secs ? secs.reduce((a, x) => a + (+x.bars || 0), 0) : Math.max(8, Math.ceil((+row.duration || 180) / bd)); }
  return makeSong({ id: row.id, name: row.title, bpm: +row.bpm || 90, beats, sub: bm.sub || 1, barT: bm.barT, bars, offset: 0, pre: bm.barT ? (bm.pre || 0) : 0, sections: secs || [{ name: 'Lagu', bars: bars || 999 }], tracks });
}

/* ---------- Shortcut keyboard & foot pedal (B8) ---------- */
document.addEventListener('keyup', e => { if (e.key === ' ' && !e.target.closest('input,textarea,select,button')) e.preventDefault(); });
document.addEventListener('keydown', e => {
  const k = Pemain.kendali; if (!k || !Pemain.E) return;
  if (e.target.closest('input,textarea,select,[contenteditable]') || e.ctrlKey || e.metaKey || e.altKey || adaDialog()) return;
  const key = e.key.toLowerCase(), P = Setelan.pedal;
  const aksi = Object.keys(P).find(a => (P[a] || []).includes(key));
  if (!aksi) return;
  if (aksi === 'main' && e.target.closest('button')) { e.preventDefault(); }
  e.preventDefault();
  const E = Pemain.E;
  if (aksi === 'main') Pemain.main();
  else if (aksi === 'loop') { E.toggleLoop(); bus.emit('transport'); }
  else if (aksi === 'vamp') { E.vamp(); bus.emit('transport'); }
  else if (aksi === 'berikut') { E.nav(1); bus.emit('transport'); }
  else if (aksi === 'sebelum') { E.nav(-1); bus.emit('transport'); }
  else if (aksi === 'tandai') { if (k.tandai) k.tandai(); else Pemain.tandai(); }
  else if (aksi === 'laguBerikut' && k.laguBerikut) k.laguBerikut();
});
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && Pemain.E && Pemain.E.playing && !wake) Pemain.tahanLayar(); });
