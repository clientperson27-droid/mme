/* Halaman Tim (E1, E2): anggota, peran, akun username + sandi (atau undangan Google), reset sandi, tim baru */
import { Sesi, DEMO, labelPeran, CFG, usernameDari, namaAkun } from '../core/sesi.js';
import { DB } from '../core/db.js';
import { Cloud, Sinkron } from '../core/cloud.js';
import { gas } from '../core/api.js';
import { esc, uuid, ukuran, $ } from '../core/util.js';
import { ic } from '../core/ikon.js';
import { toast, sibuk, konfirmasi, dialog } from '../core/ui.js';

const PERAN = ['admin', 'md', 'operator', 'anggota'];
const linkApp = () => location.origin + location.pathname;
const POLA_U = /^[a-z0-9][a-z0-9._-]{2,29}$/;
/** Sandi awal acak yang mudah dibacakan (tanpa 0/O/1/l), berisi huruf dan angka. */
function sandiAcak(n = 10) {
  const h = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789', a = crypto.getRandomValues(new Uint8Array(n));
  const s = Array.from(a, x => h[x % h.length]).join('');
  return /\d/.test(s) && /[a-z]/i.test(s) ? s : sandiAcak(n);
}
const saranUsername = nama => String(nama || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/\s+/).filter(Boolean).slice(0, 2).join('.').replace(/[^a-z0-9._-]/g, '').slice(0, 30);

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
        ${admin ? `<button class="btn utama" data-undang>${ic('user-plus')} Tambah anggota</button>` : ''}</div></div>
      <div class="grid2"><section class="panel"><div class="panel-kepala"><h3>Anggota</h3></div>
        <div class="daftar">${A.map(x => `<div class="item" data-id="${x.id}" style="flex-wrap:wrap">
          <span class="num" style="width:40px;height:40px;border-radius:50%;background:var(--raised);display:flex;align-items:center;justify-content:center;font-size:16px;flex:none">${esc(inisial(x.name || x.email))}</span>
          <span class="utama-teks" style="flex:1 1 200px"><b>${esc(x.name || namaAkun(x.email).split('@')[0])}${x.email === Sesi.email ? ' <span class="chip">Anda</span>' : ''}</b><small>${usernameDari(x.email) ? '@' + esc(usernameDari(x.email)) : esc(x.email) + ' · Google'}${x.instrument ? ' · ' + esc(x.instrument) : ''}</small></span>
          ${admin ? `<select class="in" data-peran style="width:auto;min-width:150px;min-height:38px" aria-label="Peran ${esc(x.email)}">${PERAN.map(p => `<option value="${p}" ${p === x.role ? 'selected' : ''}>${labelPeran(p)}</option>`).join('')}</select>
            <button class="chip ${x.status === 'aktif' ? 'ok' : 'bad'}" data-status style="border:0;cursor:pointer;height:32px" aria-label="Ubah status ${esc(x.email)}">${x.status === 'aktif' ? 'Aktif' : 'Nonaktif'}</button>
            ${usernameDari(x.email) && !DEMO ? `<button class="btn hantu kotak" data-reset aria-label="Buat sandi baru untuk ${esc(namaAkun(x.email))}" title="Buat sandi baru">${ic('key-round', 'sm')}</button>` : ''}<button class="btn hantu kotak" data-ubah aria-label="Ubah ${esc(namaAkun(x.email))}">${ic('pencil', 'sm')}</button><button class="btn hantu kotak" data-hapus aria-label="Keluarkan ${esc(x.email)}">${ic('trash-2', 'sm')}</button>`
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
      if (e.target.closest('[data-reset]')) resetSandi(x);
      if (e.target.closest('[data-hapus]') && await konfirmasi('Keluarkan <b>' + esc(namaAkun(x.email)) + '</b> dari tim? Ia tidak bisa membuka data tim lagi.', { bahaya: true, ok: 'Keluarkan' })) { await DB.hapus('team_members', x.id); gambar(); }
    };
    ctx.el.onsubmit = async e => { if (!e.target.matches('[data-ftim]')) return; e.preventDefault(); const f = e.target; await DB.simpan('teams', { id: Sesi.tim, name: f.name.value.trim() || 'Tim', quota_mb: Math.max(100, +f.quota_mb.value || 1000) }); toast('Data tim disimpan.', 'ok'); };

    function formAnggota(x) {
      const baru = !x; x = x || { role: 'anggota', status: 'aktif' };
      const google = baru && !DEMO && Cloud.googleTersimpan();
      const peranPilih = `<label class="f"><span>Peran</span><select class="in" name="role">${PERAN.map(p => `<option value="${p}" ${p === x.role ? 'selected' : ''}>${labelPeran(p)}</option>`).join('')}</select></label>`;
      const namaAlat = `<div class="form-2"><label class="f"><span>Nama</span><input class="in" name="name" maxlength="80" value="${esc(x.name || '')}" ${baru ? 'autofocus' : ''} placeholder="mis. Rian"></label><label class="f"><span>Alat musik / tugas</span><input class="in" name="instrument" maxlength="40" value="${esc(x.instrument || '')}" placeholder="mis. Keys, Vokal"></label></div>`;
      const isi = !baru ? `<form class="form" data-f><label class="f"><span>${usernameDari(x.email) ? 'Username' : 'Email Google'}</span><input class="in" value="${esc(namaAkun(x.email))}" disabled></label>${namaAlat}${peranPilih}</form>`
        : `<form class="form" data-f>
          ${google ? `<span class="seg" role="group" aria-label="Cara masuk"><button type="button" data-cara="sandi" aria-pressed="true">Username & sandi</button><button type="button" data-cara="google" aria-pressed="false">Akun Google</button></span>` : ''}
          ${namaAlat}
          <div data-blok="sandi" class="form">
            <div class="form-2"><label class="f"><span>Username</span><input class="in" name="username" maxlength="30" autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="mis. rian"><small class="mut kecil">3–30 huruf kecil/angka, boleh . _ -</small></label>
            ${DEMO ? '' : `<label class="f"><span>Sandi awal</span><span class="sandi"><input class="in" name="sandi" maxlength="72" autocomplete="off" spellcheck="false" value="${sandiAcak()}"><button type="button" class="btn hantu kotak" data-acak aria-label="Buat sandi acak lain" title="Sandi acak lain">${ic('refresh-cw', 'sm')}</button></span><small class="mut kecil">Minimal 8 karakter. Anggota bisa menggantinya nanti.</small></label>`}</div>
          </div>
          ${google ? `<div data-blok="google" hidden><label class="f"><span>Email Google</span><input class="in" name="email" type="email" maxlength="120" placeholder="nama@gmail.com"></label></div>` : ''}
          ${peranPilih}
          ${DEMO ? `<p class="mut kecil" style="margin:0">Mode demo: akun hanya dicatat di perangkat ini, tanpa sandi.</p>` : ''}</form>`;
      const d = dialog({ judul: baru ? 'Tambah anggota' : 'Ubah anggota', lebar: 540, isi, kaki: `<button class="btn" data-tutup>Batal</button><button class="btn utama" data-ok>${baru ? 'Buat akun' : 'Simpan'}</button>` });
      const f = d.el.querySelector('[data-f]'), ok = d.el.querySelector('[data-ok]');
      let cara = 'sandi', usernameDiubah = false;
      if (baru) {
        f.name.oninput = () => { if (!usernameDiubah) f.username.value = saranUsername(f.name.value); };
        f.username.oninput = () => { usernameDiubah = true; f.username.value = f.username.value.toLowerCase().replace(/\s+/g, ''); };
        const acak = d.el.querySelector('[data-acak]'); if (acak) acak.onclick = () => { f.sandi.value = sandiAcak(); };
        d.el.querySelectorAll('[data-cara]').forEach(bt => bt.onclick = () => {
          cara = bt.dataset.cara; d.el.querySelectorAll('[data-cara]').forEach(y => y.setAttribute('aria-pressed', y === bt));
          d.el.querySelector('[data-blok="sandi"]').hidden = cara !== 'sandi'; d.el.querySelector('[data-blok="google"]').hidden = cara !== 'google';
          ok.textContent = cara === 'sandi' ? 'Buat akun' : 'Undang';
        });
      }
      const kirim = () => sibuk(ok, async () => {
        const dasar = { name: f.name.value.trim(), instrument: f.instrument.value.trim(), role: f.role.value };
        if (!baru) { await DB.simpan('team_members', Object.assign({ id: x.id }, dasar)); d.tutup(); gambar(); return; }
        if (cara === 'google') {
          const email = f.email.value.trim().toLowerCase();
          if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { toast('Email tidak valid.', 'bad'); return f.email.focus(); }
          if (DB.semua('team_members').some(m => m.email === email)) return toast(email + ' sudah ada di tim ini.', 'bad');
          await DB.simpan('team_members', Object.assign({ id: uuid(), team_id: Sesi.tim, email, status: 'aktif' }, dasar)); d.tutup(); gambar(); bagikanUndangan(email); return;
        }
        const u = f.username.value.trim().toLowerCase(), sandi = f.sandi ? f.sandi.value.trim() : '';
        if (!POLA_U.test(u)) { toast('Username 3–30 huruf kecil/angka, boleh . _ -, diawali huruf/angka.', 'bad'); return f.username.focus(); }
        if (DB.semua('team_members').some(m => usernameDari(m.email) === u)) { toast('Username ' + u + ' sudah ada di tim ini.', 'bad'); return f.username.focus(); }
        if (DEMO) { await DB.simpan('team_members', Object.assign({ id: uuid(), team_id: Sesi.tim, email: u + '@' + CFG.akunDomain, status: 'aktif' }, dasar)); d.tutup(); gambar(); toast('Anggota ' + u + ' ditambahkan (demo).', 'ok'); return; }
        if (sandi.length < 8 || /\s/.test(sandi)) { toast('Sandi minimal 8 karakter, tanpa spasi.', 'bad'); return f.sandi.focus(); }
        if (!navigator.onLine) return toast('Membuat akun perlu internet. Coba lagi saat tersambung.', 'bad');
        const r = await gas('akun.buat', Object.assign({ team_id: Sesi.tim, id: uuid(), username: u, sandi }, dasar));
        if (!r.ok) { toast(r.message, 'bad'); if (r.error && r.error.fields && r.error.fields.username) f.username.focus(); return; }
        await DB.terima('team_members', [r.data.row], { paksa: true });
        d.tutup(); gambar(); bagikanAkun(r.data.username, r.data.sandi, dasar.name, r.data.baru, r.message);
      }, baru ? 'Membuat…' : 'Menyimpan…');
      ok.onclick = kirim; f.onsubmit = e => { e.preventDefault(); kirim(); };
    }
    function resetSandi(x) {
      const u = usernameDari(x.email);
      const d = dialog({ judul: 'Buat sandi baru', lebar: 460, isi: `<p style="margin-top:0">Sandi lama <b>${esc(u)}</b> langsung tidak berlaku. Berikan sandi baru ini kepada ${esc(x.name || u)}.</p>
        <label class="f"><span>Sandi baru</span><span class="sandi"><input class="in" data-s maxlength="72" autocomplete="off" spellcheck="false" value="${sandiAcak()}"><button type="button" class="btn hantu kotak" data-acak aria-label="Buat sandi acak lain">${ic('refresh-cw', 'sm')}</button></span></label>`,
        kaki: `<button class="btn" data-tutup>Batal</button><button class="btn utama" data-ok>${ic('key-round')} Simpan sandi baru</button>` });
      const inp = d.el.querySelector('[data-s]'), ok = d.el.querySelector('[data-ok]');
      d.el.querySelector('[data-acak]').onclick = () => { inp.value = sandiAcak(); };
      ok.onclick = () => sibuk(ok, async () => {
        const sandi = inp.value.trim();
        if (sandi.length < 8 || /\s/.test(sandi)) { toast('Sandi minimal 8 karakter, tanpa spasi.', 'bad'); return inp.focus(); }
        if (!navigator.onLine) return toast('Reset sandi perlu internet.', 'bad');
        const r = await gas('akun.reset', { team_id: Sesi.tim, member_id: x.id, sandi });
        if (!r.ok) return toast(r.message, 'bad');
        d.tutup(); bagikanAkun(u, r.data.sandi, x.name, true, r.message, true);
      }, 'Menyimpan…');
    }
    function bagikanAkun(u, sandi, nama, baru, pesan, reset) {
      const teks = baru
        ? 'Halo ' + (nama || u) + '! ' + (reset ? 'Sandi Moelyana Music Editing kamu sudah diganti.' : 'Akun Moelyana Music Editing kamu untuk tim "' + Sesi.namaTim() + '" sudah dibuat.') + '\nBuka: ' + linkApp() + '\nUsername: ' + u + '\nKata sandi: ' + sandi + '\nSetelah masuk, ganti sandi di Pengaturan → Akun.'
        : 'Halo ' + (nama || u) + '! Akun Moelyana Music Editing kamu (' + u + ') sekarang juga terdaftar di tim "' + Sesi.namaTim() + '". Buka ' + linkApp() + ' dan masuk dengan sandi yang biasa kamu pakai.';
      const d = dialog({ judul: reset ? 'Sandi baru siap' : 'Akun siap', lebar: 500, isi: `<p style="margin-top:0">${esc(pesan || '')} Kirim pesan ini ke ${esc(nama || u)}${baru ? '. Sandi ini hanya tampil sekarang' : ''}:</p><textarea class="in" readonly style="min-height:150px;font-family:var(--f-b)">${esc(teks)}</textarea>`,
        kaki: `<a class="btn" href="https://wa.me/?text=${encodeURIComponent(teks)}" target="_blank" rel="noopener">${ic('share-2')} WhatsApp</a><button class="btn" data-salin>${ic('copy')} Salin</button><button class="btn utama" data-tutup>Selesai</button>` });
      d.el.querySelector('[data-salin]').onclick = async () => { try { await navigator.clipboard.writeText(teks); toast('Pesan disalin.', 'ok'); } catch (e) { d.el.querySelector('textarea').select(); } };
    }
    function bagikanUndangan(email) {
      const teks = 'Halo! Kamu diundang ke tim "' + Sesi.namaTim() + '" di Moelyana Music Editing. Buka ' + linkApp() + ' lalu tekan "Masuk dengan Google" memakai email ' + email + '.';
      const d = dialog({ judul: 'Kirim link undangan', lebar: 500, isi: `<p>${esc(email)} sudah terdaftar. Kirim pesan ini agar ia bisa masuk:</p><textarea class="in" readonly style="min-height:110px;font-family:var(--f-b)">${esc(teks)}</textarea>`,
        kaki: `<a class="btn" href="https://wa.me/?text=${encodeURIComponent(teks)}" target="_blank" rel="noopener">${ic('share-2')} WhatsApp</a><button class="btn" data-salin>${ic('copy')} Salin</button><button class="btn utama" data-tutup>Selesai</button>` });
      d.el.querySelector('[data-salin]').onclick = async () => { try { await navigator.clipboard.writeText(teks); toast('Pesan undangan disalin.', 'ok'); } catch (e) { d.el.querySelector('textarea').select(); } };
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

