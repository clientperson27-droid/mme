/* Supabase (login, baca data per tim, audio) + sinkron antrean keluar lewat Apps Script. */
import { CFG, DEMO, Sesi, emailLogin } from './sesi.js';
import { DB, TABEL } from './db.js';
import { Berkas } from './berkas.js';
import { gas, setPenyediaToken } from './api.js';
import { bus, debounce, lokal, sleep } from './util.js';

let sb = null;
export const Cloud = {
  init() {
    if (DEMO || sb) return sb;
    if (!window.supabase) throw new Error('Pustaka Supabase gagal dimuat.');
    sb = window.supabase.createClient(CFG.url, CFG.anon, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce', storageKey: 'mme-auth' },
      realtime: { params: { eventsPerSecond: 20 } }
    });
    setPenyediaToken(async () => { try { const s = (await sb.auth.getSession()).data.session; return s ? s.access_token : ''; } catch (e) { return ''; } });
    return sb;
  },
  klien() { return sb; },
  async sesi() { if (!sb) return null; try { return (await sb.auth.getSession()).data.session; } catch (e) { return null; } },
  async masukGoogle() {
    const { error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname, queryParams: { prompt: 'select_account' } } });
    if (error) throw error;
  },
  /** Login username (atau email) + kata sandi. */
  async masukSandi(user, sandi) {
    let error = null;
    for (let coba = 0; coba < 3; coba++) {                     // gangguan jaringan sesaat: coba lagi sendiri
      error = (await sb.auth.signInWithPassword({ email: emailLogin(user), password: sandi })).error;
      if (!error) return;
      if (coba === 2 || !(/fetch|network/i.test(error.message || '') || error.status >= 500)) break;
      await sleep(700 * (coba + 1));
    }
    const t = (error.code || '') + ' ' + (error.message || '');
    if (/invalid_credentials|invalid login/i.test(t)) throw new Error('Username atau kata sandi salah.');
    if (/rate|too many|429/i.test(t + error.status)) throw new Error('Terlalu banyak percobaan. Tunggu beberapa menit, lalu coba lagi.');
    if (/fetch|network/i.test(t)) throw new Error('Tidak bisa terhubung. Periksa internet Anda.');
    throw new Error(error.message || 'Gagal masuk.');
  },
  /** Ganti sandi sendiri: sandi lama diperiksa dulu. */
  async gantiSandi(lama, baru) {
    const s = await this.sesi(); if (!s) throw new Error('Sesi berakhir. Silakan masuk lagi.');
    const a = await sb.auth.signInWithPassword({ email: s.user.email, password: lama });
    if (a.error) throw new Error(/invalid/i.test(a.error.message) ? 'Sandi lama salah.' : a.error.message);
    const { error } = await sb.auth.updateUser({ password: baru });
    if (error) throw new Error(/same|different/i.test(error.message) ? 'Sandi baru harus berbeda dari sandi lama.' : error.message);
  },
  /** Apakah login Google diaktifkan di Supabase (Authentication → Providers). Disimpan 6 jam di perangkat. */
  googleTersimpan() { const x = lokal.get('mme-auth-set', null); return !!(x && x.g); },
  async googleAktif() {
    try {
      const r = await fetch(CFG.url + '/auth/v1/settings', { headers: { apikey: CFG.anon } });
      const j = await r.json(), g = !!(j.external && j.external.google);
      lokal.set('mme-auth-set', { g, t: Date.now() }); return g;
    } catch (e) { return this.googleTersimpan(); }
  },
  async keluar() { try { await sb.auth.signOut(); } catch (e) { } },
  onAuth(fn) { if (sb) sb.auth.onAuthStateChange((ev, s) => fn(ev, s)); },
  /** Keanggotaan tim dari server. Kembali { ok, data|message, code } */
  async muatSaya() {
    const r = await gas('saya', {});
    if (r.ok) Sesi.terapkan(r.data);
    return r;
  }
};

/* ============================ SINKRON ============================ */
const status = { online: navigator.onLine, antre: 0, terakhir: 0, galat: '', jalan: false, tolak: 0 };
const kabar = () => { status.antre = DB.jumlahAntre(); status.online = navigator.onLine; bus.emit('sync', Object.assign({}, status)); };
let kunci = false, ulang = false, kanal = null, timer = null;

export const Sinkron = {
  status,
  kabar,
  async jalan() {
    if (DEMO || !Sesi.tim) { kabar(); return; }
    if (kunci) { ulang = true; return; }
    if (!navigator.onLine) { status.galat = ''; kabar(); return; }
    kunci = true; status.jalan = true; kabar();
    try {
      await this.kirim();
      await this.tarik();
      status.terakhir = Date.now(); status.galat = '';
      this.unggahLatar();
    } catch (e) { status.galat = e.message || String(e); }
    finally { kunci = false; status.jalan = false; kabar(); if (ulang) { ulang = false; setTimeout(() => this.jalan(), 300); } }
  },
  /** Kirim antrean keluar (maks 250 baris per permintaan). */
  async kirim() {
    for (let putaran = 0; putaran < 8; putaran++) {
      const entri = DB.antrean().slice(0, 250); if (!entri.length) return;
      const ops = entri.map(e => { const r = DB.getMentah(e.t, e.id); return r ? { t: e.t, row: bersihBaris(r) } : null; }).filter(Boolean);
      const r = await gas('sync.push', { ops });
      if (!r.ok) {
        if (r.error && (r.error.code === 'JARINGAN' || r.error.code === 'SERVER_BUSY')) throw new Error('Belum tersambung ke server. Perubahan tetap aman di perangkat.');
        throw new Error(r.message);
      }
      const waktu = {};
      for (const s of r.data.simpan) {
        if (s.dari) { await DB.gantiId(s.t, s.dari, s.id); }
        waktu[s.t + ':' + s.id] = s.updated_at;
      }
      // semua entri yang terkirim dilepas dari antrean; baris yang ditolak dipulihkan dari server
      const tolak = r.data.tolak || [];
      await DB.lepas(entri, waktu);
      if (tolak.length) { status.tolak += tolak.length; bus.emit('tolak', tolak); await this.pulihkan(tolak); }
      if (entri.length < 250) return;
    }
  },
  async pulihkan(tolak) {
    const per = {}; tolak.forEach(x => { if (x.t && x.id) (per[x.t] = per[x.t] || []).push(x.id); });
    for (const t of Object.keys(per)) { const { data } = await sb.from(t).select('*').in('id', per[t]); if (data) await DB.terima(t, data, { paksa: true }); }
  },
  /** Tarik perubahan per tabel sejak sinkron terakhir (updated_at). */
  async tarik() {
    const tim = Sesi.tim; let total = 0;
    for (const t of TABEL) {
      const kunciMeta = 'tarik:' + tim + ':' + t; let sejak = (await DB.meta(kunciMeta)) || '1970-01-01T00:00:00Z';
      for (let hal = 0; hal < 20; hal++) {
        let q = sb.from(t).select('*').gte('updated_at', sejak).order('updated_at', { ascending: true }).limit(1000);
        q = t === 'teams' ? q.in('id', Sesi.daftar.map(x => x.team_id)) : q.eq('team_id', tim);
        if (t === 'user_song_prefs') q = q.eq('email', Sesi.email);
        const { data, error } = await q;
        if (error) throw new Error('Tarik ' + t + ': ' + error.message);
        if (!data.length) break;
        total += await DB.terima(t, data);
        sejak = data[data.length - 1].updated_at; await DB.meta(kunciMeta, sejak);
        if (data.length < 1000) break;
      }
    }
    return total;
  },
  jadwalkan: debounce(() => Sinkron.jalan(), 1200),
  mulai() {
    if (DEMO) { kabar(); return; }
    window.addEventListener('online', () => { kabar(); this.jalan(); });
    window.addEventListener('offline', kabar);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') this.jalan(); });
    clearInterval(timer);
    timer = setInterval(() => { if (document.visibilityState === 'visible') this.jalan(); }, 8000);   // cadangan bila Realtime terputus
    bus.on('data', d => { if (d && d.lokal) { kabar(); this.jadwalkan(); } });
    this.dengar();
    this.jalan();
  },
  /** Realtime: saat baris tim berubah di perangkat lain, tarik segera (RLS tetap berlaku). */
  dengar() {
    if (!sb || !Sesi.tim) return;
    if (kanal) { try { sb.removeChannel(kanal); } catch (e) { } }
    const tarikSegera = debounce(() => this.jalan(), 400);
    kanal = sb.channel('db-' + Sesi.tim);
    for (const t of TABEL) kanal.on('postgres_changes', { event: '*', schema: 'public', table: t, filter: t === 'teams' ? 'id=eq.' + Sesi.tim : 'team_id=eq.' + Sesi.tim }, tarikSegera);
    kanal.subscribe();
  },
  /* -------- audio -------- */
  _unggah: false,
  async unggahLatar() {
    if (DEMO || this._unggah || !Sesi.boleh('konten') || !navigator.onLine) return;
    this._unggah = true;
    try {
      const antre = DB.semua('song_tracks').filter(t => !t.uploaded && t.file_hash && Berkas.ada(t.file_hash));
      for (const tr of antre) {
        bus.emit('unggah', { id: tr.id, nama: tr.name, sisa: antre.length });
        const blob = await Berkas.ambil(tr.file_hash); if (!blob) continue;
        const r = await gas('unggah.izin', { team_id: tr.team_id, files: [{ hash: tr.file_hash, ext: tr.file_ext, size: blob.size }] });
        if (!r.ok) { status.galat = r.message; if (r.error && r.error.code === 'QUOTA') bus.emit('kuota', r.message); break; }
        const f = r.data.files[0];
        if (!f.ada) {
          const { error } = await sb.storage.from('audio').uploadToSignedUrl(f.path, f.token, blob, { contentType: tr.mime || blob.type || 'audio/mpeg', upsert: true });
          if (error) { status.galat = 'Unggah ' + tr.name + ': ' + error.message; break; }
        }
        await DB.simpan('song_tracks', { id: tr.id, uploaded: true });
      }
    } finally { this._unggah = false; bus.emit('unggah', null); kabar(); }
  },
  /** Unduh audio satu track ke perangkat. Kembali true bila berhasil. */
  async unduh(tr, onProgres) {
    if (Berkas.ada(tr.file_hash)) return true;
    if (DEMO || !sb) throw new Error('Audio ini belum ada di perangkat.');
    if (!tr.uploaded) throw new Error('Audio "' + tr.name + '" belum diunggah dari perangkat pembuatnya.');
    let data = null, error = null;
    for (let coba = 0; coba < 3; coba++) {                     // koneksi putus sesaat: ulangi file ini saja
      ({ data, error } = await sb.storage.from('audio').download(tr.team_id + '/' + tr.file_hash + '.' + tr.file_ext));
      if (!error || !navigator.onLine || !(/fetch|network|timeout/i.test(error.message || '') || +(error.status || error.statusCode) >= 500)) break;
      if (coba < 2) await sleep(800 * (coba + 1));
    }
    if (error) throw new Error('Unduh ' + tr.name + ': ' + (error.message || 'gagal'));
    if (tr.file_size && Math.abs(data.size - tr.file_size) > 0) throw new Error('Ukuran file ' + tr.name + ' tidak cocok. Coba unduh lagi.');
    await Berkas.simpan(tr.file_hash, data);
    onProgres && onProgres(data.size);
    return true;
  }
};
function bersihBaris(r) { const o = {}; for (const k in r) if (k[0] !== '_' && k !== 'updated_at' && k !== 'created_by') o[k] = r[k]; return o; }
/** Unduh audio satu track ke perangkat (dipakai Pemain & Siapkan offline) */
Cloud.unduh = (tr, onProgres) => Sinkron.unduh(tr, onProgres);
