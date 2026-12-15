/* Halaman Tim (E1, E2): anggota, peran, undangan lewat link, tim baru */
import { Sesi, DEMO, labelPeran } from '../core/sesi.js';
import { DB } from '../core/db.js';
import { Cloud, Sinkron } from '../core/cloud.js';
import { gas } from '../core/api.js';
import { esc, uuid, ukuran, $ } from '../core/util.js';
import { ic } from '../core/ikon.js';
import { toast, sibuk, konfirmasi, dialog } from '../core/ui.js';

const PERAN = ['admin', 'md', 'operator', 'anggota'];
const linkApp = () => location.origin + location.pathname;

export const Tim = {
  id: 'tim', nav: 'tim',
  render(ctx) {
    const admin = Sesi.boleh('tim');
    const gambar = () => {
      const tim = DB.get('teams', Sesi.tim) || { name: Sesi.namaTim(), quota_mb: 1000 };
      const A = DB.semua('team_members').sort((a, b) => PERAN.indexOf(a.role) - PERAN.indexOf(b.role) || String(a.name || a.email).localeCompare(String(b.name || b.email)));
      const terpakai = [...new Map(DB.semua('song_tracks').filter(t => t.uploaded && t.file_hash).map(t => [t.file_hash, +t.file_size || 0])).values()].reduce((a, b) => a + b, 0);
      ctx.el.innerHTML = `<div class="kepala"><h1>Tim<span class="hitung">${A.filter(x => x.status === 'aktif').length} anggota aktif</span></h1><div class="aksi">
        ${Sesi.daftar.length > 1 ? `<select class="in" data-pilihtim style="min-width:180px" aria-label="Pilih tim">${Sesi.daftar.map(t => `<option value="${t.team_id}" ${t.team_id === Sesi.tim ? 'selected' : ''}>${esc(t.nama)}</option>`).join('')}</select>` : ''}
        ${admin ? `<button class="btn utama" data-undang>${ic('user-plus')} Undang anggota</button>` : ''}</div></div>
      <div class="grid2"><section class="panel"><div class="panel-kepala"><h3>Anggota</h3></div>
        <div class="daftar">${A.map(x => `<div class="item" data-id="${x.id}" style="flex-wrap:wrap">
          <span class="num" style="width:40px;height:40px;border-radius:50%;background:var(--raised);display:flex;align-items:center;justify-content:center;font-size:16px;flex:none">${esc(inisial(x.name || x.email))}</span>
          <span class="utama-teks" style="flex:1 1 200px"><b>${esc(x.name || x.email.split('@')[0])}${x.email === Sesi.email ? ' <span class="chip">Anda</span>' : ''}</b><small>${esc(x.email)}${x.instrument ? ' · ' + esc(x.instrument) : ''}</small></span>
          ${admin ? `<select class="in" data-peran style="width:auto;min-width:150px;min-height:38px" aria-label="Peran ${esc(x.email)}">${PERAN.map(p => `<option value="${p}" ${p === x.role ? 'selected' : ''}>${labelPeran(p)}</option>`).join('')}</select>
            <button class="chip ${x.status === 'aktif' ? 'ok' : 'bad'}" data-status style="border:0;cursor:pointer;height:32px" aria-label="Ubah status ${esc(x.email)}">${x.status === 'aktif' ? 'Aktif' : 'Nonaktif'}</button>
            <button class="btn hantu kotak" data-ubah aria-label="Ubah ${esc(x.email)}">${ic('pencil', 'sm')}</button><button class="btn hantu kotak" data-hapus aria-label="Keluarkan ${esc(x.email)}">${ic('trash-2', 'sm')}</button>`
          : `<span class="chip">${labelPeran(x.role)}</span>${x.status !== 'aktif' ? '<span class="chip bad">Nonaktif</span>' : ''}`}</div>`).join('') || '<div class="kosong">Belum ada anggota.</div>'}</div></section>
      <div class="tumpuk"><section class="panel"><h3>Data tim</h3>
          ${admin ? `<form class="form" data-ftim style="margin-top:10px"><label class="f"><span>Nama tim</span><input class="in" name="name" maxlength="80" value="${esc(tim.name || '')}"></label>
            <label class="f"><span>Kuota penyimpanan audio (MB)</span><input class="in" name="quota_mb" type="number" min="100" max="200000" step="100" value="${tim.quota_mb || 1000}"></label>
            <p class="mut kecil" style="margin:0">Terpakai ±${ukuran(terpakai)}. Paket gratis Supabase menyediakan 1 GB; sesuaikan kuota dengan paket proyek.</p>
            <div style="display:flex;justify-content:flex-end"><button class="btn utama" type="submit">${ic('save')} Simpan</button></div></form>`
          : `<p class="mut" style="margin-top:8px">${esc(tim.name || '')} · audio terpakai ±${ukuran(terpakai)} dari ${tim.quota_mb || 1000} MB</p>`}</section>
        <section class="panel"><h3>Peran & hak akses</h3><div class="daftar kecil" style="margin-top:6px">
          <div class="item" style="min-height:0"><span class="utama-teks"><b>Admin tim</b><small>Semua hak MD + kelola anggota, peran, kuota, dan Penyedia AI.</small></span></div>
          <div class="item" style="min-height:0"><span class="utama-teks"><b>MD / Worship leader</b><small>Tambah & ubah lagu, peta lagu, chart, mix; susun acara & setlist; kendalikan playback.</small></span></div>
          <div class="item" style="min-height:0"><span class="utama-teks"><b>Operator</b><small>Putar setlist, loop, vamp, lompat section, mixer saat live. Tidak mengubah bank lagu.</small></span></div>
          <div class="item" style="min-height:0"><span class="utama-teks"><b>Anggota</b><small>Lihat lagu & setlist; transpose, ukuran huruf, dan catatan pribadi.</small></span></div></div>
          <p class="mut kecil" style="margin-top:8px">Hak akses dijaga di server (Row Level Security), bukan hanya disembunyikan di tampilan.</p></section>
        <section class="panel"><h3>Jadwal pelayanan</h3><p class="mut" style="margin:6px 0 0">Siapa main apa per acara dan konfirmasi hadir hadir di Rilis 2.</p></section>
        ${admin && !DEMO ? `<section class="panel"><h3>Tim lain</h3><p class="mut kecil">Buat tim terpisah (mis. tim youth). Data tiap tim tidak saling terlihat.</p><button class="btn" data-timbaru>${ic('plus')} Buat tim baru</button></section>` : ''}</div></div>`;
    };
    ctx.el.onchange = async e => {
      if (e.target.matches('[data-pilihtim]')) { Sesi.pilihTim(e.target.value); Sinkron.jalan(); gambar(); return; }
      const it = e.target.closest('[data-id]'); if (!it) return;
      if (e.target.matches('[data-peran]')) { const x = DB.get('team_members', it.dataset.id); if (x.email === Sesi.email && x.role === 'admin' && e.target.value !== 'admin' && !(await konfirmasi('Turunkan peran Anda sendiri dari Admin? Anda tidak bisa mengelola anggota lagi.', { ok: 'Turunkan', bahaya: true }))) { gambar(); return; } await DB.simpan('team_members', { id: x.id, role: e.target.value }); toast('Peran ' + (x.name || x.email) + ' jadi ' + labelPeran(e.target.value) + '.'); }
    };
    ctx.el.onclick = async e => {
      if (e.target.closest('[data-undang]')) return formAnggota();
      if (e.target.closest('[data-timbaru]')) return timBaru();
      const it = e.target.closest('[data-id]'); if (!it) return; const x = DB.get('team_members', it.dataset.id);
      if (e.target.closest('[data-status]')) { await DB.simpan('team_members', { id: x.id, status: x.status === 'aktif' ? 'nonaktif' : 'aktif' }); gambar(); }
      if (e.target.closest('[data-ubah]')) formAnggota(x);
      if (e.target.closest('[data-hapus]') && await konfirmasi('Keluarkan <b>' + esc(x.email) + '</b> dari tim? Ia tidak bisa membuka data tim lagi.', { bahaya: true, ok: 'Keluarkan' })) { await DB.hapus('team_members', x.id); gambar(); }
    };
    ctx.el.onsubmit = async e => { if (!e.target.matches('[data-ftim]')) return; e.preventDefault(); const f = e.target; await DB.simpan('teams', { id: Sesi.tim, name: f.name.value.trim() || 'Tim', quota_mb: Math.max(100, +f.quota_mb.value || 1000) }); toast('Data tim disimpan.', 'ok'); };

    function formAnggota(x) {
      const baru = !x; x = x || { role: 'anggota', status: 'aktif' };
      const d = dialog({ judul: baru ? 'Undang anggota' : 'Ubah anggota', lebar: 500, isi: `<form class="form" data-f>
        <label class="f"><span>Email Google</span><input class="in" name="email" type="email" required maxlength="120" value="${esc(x.email || '')}" placeholder="nama@gmail.com" ${baru ? 'autofocus' : 'disabled'}></label>
        <div class="form-2"><label class="f"><span>Nama</span><input class="in" name="name" maxlength="80" value="${esc(x.name || '')}"></label><label class="f"><span>Alat musik / tugas</span><input class="in" name="instrument" maxlength="40" value="${esc(x.instrument || '')}" placeholder="mis. Keys, Vokal"></label></div>
        <label class="f"><span>Peran</span><select class="in" name="role">${PERAN.map(p => `<option value="${p}" ${p === x.role ? 'selected' : ''}>${labelPeran(p)}</option>`).join('')}</select></label></form>`,
        kaki: `<button class="btn" data-tutup>Batal</button><button class="btn utama" data-ok>${baru ? 'Undang' : 'Simpan'}</button>` });
      const f = d.el.querySelector('[data-f]');
      const kirim = async () => {
        const email = f.email.value.trim().toLowerCase();
        if (baru && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { toast('Email tidak valid.', 'bad'); return f.email.focus(); }
        if (baru && DB.semua('team_members').some(m => m.email === email)) return toast(email + ' sudah ada di tim ini.', 'bad');
        const row = Object.assign({}, baru ? { id: uuid(), team_id: Sesi.tim, email, status: 'aktif' } : { id: x.id }, { name: f.name.value.trim(), instrument: f.instrument.value.trim(), role: f.role.value });
        await DB.simpan('team_members', row); d.tutup(); gambar();
        if (baru) bagikanUndangan(email);
      };
      d.el.querySelector('[data-ok]').onclick = kirim; f.onsubmit = e => { e.preventDefault(); kirim(); };
    }
    function bagikanUndangan(email) {
      const teks = 'Halo! Kamu diundang ke tim "' + Sesi.namaTim() + '" di MME (Mulyana Music Editing). Buka ' + linkApp() + ' lalu tekan "Masuk dengan Google" memakai email ' + email + '.';
      const d = dialog({ judul: 'Kirim link undangan', lebar: 500, isi: `<p>${esc(email)} sudah terdaftar. Kirim pesan ini agar ia bisa masuk:</p><textarea class="in" readonly style="min-height:110px;font-family:var(--f-b)">${esc(teks)}</textarea>`,
        kaki: `<a class="btn" href="https://wa.me/?text=${encodeURIComponent(teks)}" target="_blank" rel="noopener">${ic('share-2')} WhatsApp</a><button class="btn" data-salin>${ic('copy')} Salin</button>${navigator.share ? `<button class="btn utama" data-share>${ic('share-2')} Bagikan</button>` : '<button class="btn utama" data-tutup>Selesai</button>'}` });
      d.el.querySelector('[data-salin]').onclick = async () => { try { await navigator.clipboard.writeText(teks); toast('Pesan undangan disalin.', 'ok'); } catch (e) { d.el.querySelector('textarea').select(); } };
      const sh = d.el.querySelector('[data-share]'); if (sh) sh.onclick = () => navigator.share({ title: 'Undangan MME', text: teks }).catch(() => { });
    }
    function timBaru() {
      const d = dialog({ judul: 'Buat tim baru', lebar: 440, isi: '<label class="f"><span>Nama tim</span><input class="in" data-n maxlength="80" autofocus placeholder="mis. Tim Youth"></label>', kaki: '<button class="btn" data-tutup>Batal</button><button class="btn utama" data-ok>Buat</button>' });
      const b = d.el.querySelector('[data-ok]');
      b.onclick = () => sibuk(b, async () => { const n = d.el.querySelector('[data-n]').value.trim(); if (!n) return; const r = await gas('tim.buat', { name: n }); if (!r.ok) return toast(r.message, 'bad'); await Cloud.muatSaya(); Sesi.pilihTim(r.data.id); d.tutup(); toast(r.message, 'ok'); Sinkron.jalan(); gambar(); });
    }
    gambar(); ctx.onData(gambar, 400);
  }
};
const inisial = s => String(s || '?').replace(/@.*/, '').split(/[\s._-]+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('') || '?';

