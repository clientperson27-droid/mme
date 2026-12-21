/* Konfigurasi publik + sesi pengguna (email, tim aktif, peran). */
import { lokal, bus } from './util.js';
import { sesiData } from './db.js';

const c = window.APP_CONFIG || {};
const bersih = v => (/GANTI|XXXX/i.test(String(v || '')) ? '' : String(v || '').trim());
export const CFG = { url: bersih(c.SUPABASE_URL).replace(/\/+$/, ''), anon: bersih(c.SUPABASE_ANON_KEY), gas: bersih(c.GAS_URL),
  akunDomain: (bersih(c.AKUN_DOMAIN) || 'mme.invalid').replace(/^@/, '').toLowerCase() };
/** Username dipetakan ke email internal <username>@<AKUN_DOMAIN> (harus sama dengan Script Property AKUN_DOMAIN). */
export const emailLogin = v => { v = String(v || '').trim().toLowerCase().replace(/^@/, ''); return v.includes('@') ? v : v + '@' + CFG.akunDomain; };
export const usernameDari = email => { const d = '@' + CFG.akunDomain; email = String(email || '').toLowerCase(); return email.endsWith(d) ? email.slice(0, -d.length) : ''; };
/** Nama akun untuk ditampilkan: username untuk akun sandi, email untuk akun Google. */
export const namaAkun = email => usernameDari(email) || String(email || '');
/** Mode Demo: tanpa Supabase. Semua data hanya di perangkat ini. */
export const DEMO = !CFG.url || !CFG.anon;
export const VERSI = '1.1.3';

const LABEL = { admin: 'Admin tim', md: 'MD / Worship leader', operator: 'Operator', anggota: 'Anggota' };
export const labelPeran = p => LABEL[p] || 'Anggota';

export const Sesi = {
  email: '', nama: '', admin: false, daftar: [], tim: null, peran: null,
  muat() {
    const s = lokal.get('mme-sesi', null);
    if (s && s.email) this.terapkan(s, true);
    return !!(s && s.email);
  },
  /** saya = { email, nama, admin, tim:[{team_id,nama,role}] } */
  terapkan(saya, diam) {
    this.email = saya.email; this.nama = saya.nama || ''; this.daftar = saya.tim || []; this.admin = this.daftar.some(t => t.role === 'admin');
    const simpanan = lokal.get('mme-tim', null);
    const pilih = this.daftar.find(t => t.team_id === simpanan) || this.daftar[0] || null;
    this.tim = pilih ? pilih.team_id : null; this.peran = pilih ? pilih.role : null;
    sesiData.tim = this.tim; sesiData.email = this.email;
    lokal.set('mme-sesi', { email: this.email, nama: this.nama, tim: this.daftar });
    if (!diam) bus.emit('sesi', this);
  },
  pilihTim(id) {
    const t = this.daftar.find(x => x.team_id === id); if (!t) return;
    this.tim = t.team_id; this.peran = t.role; sesiData.tim = t.team_id; lokal.set('mme-tim', t.team_id);
    bus.emit('sesi', this);
  },
  namaTim() { const t = this.daftar.find(x => x.team_id === this.tim); return t ? t.nama : ''; },
  /** konten = lagu/acara/setlist · panggung = kendali playback · tim = kelola anggota */
  boleh(aksi) {
    const p = this.peran;
    if (aksi === 'konten') return p === 'admin' || p === 'md';
    if (aksi === 'panggung') return p === 'admin' || p === 'md' || p === 'operator';
    if (aksi === 'tim') return p === 'admin';
    return !!p;
  },
  hapus() { lokal.del('mme-sesi'); this.email = ''; this.daftar = []; this.tim = null; this.peran = null; sesiData.tim = null; sesiData.email = ''; }
};

export function sesiDemo() {
  return { email: 'demo@mme.local', nama: 'Pengguna demo', tim: [{ team_id: '00000000-0000-4000-8000-000000000001', nama: 'Tim Demo', role: 'admin' }] };
}
