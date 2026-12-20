/* Halaman: Masuk, Beranda, Latihan (segera hadir) */
import { DEMO, Sesi, CFG } from '../core/sesi.js';
import { Cloud, Sinkron } from '../core/cloud.js';
import { DB } from '../core/db.js';
import { Berkas } from '../core/berkas.js';
import { esc, tglPanjang, ukuran } from '../core/util.js';
import { ic } from '../core/ikon.js';
import { toast, sibuk, kredit } from '../core/ui.js';
import { pergi } from '../core/router.js';
import { svgGitar, svgGelombang } from '../core/gitar.js';
import { acaraBerikut, setlist, laguSemua, statusAudio, chipAudio, teksDurasi } from './bersama.js';

const G = '<svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2c-2 1.5-4.5 2.4-7.2 2.4-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>';

export const Masuk = {
  id: 'masuk', nav: null, penuh: true,
  render(ctx) {
    const galat = sessionStorage.getItem('mme-galat-masuk') || ''; sessionStorage.removeItem('mme-galat-masuk');
    ctx.el.innerHTML = `<div class="masuk-v2">
      <div class="masuk-seni" aria-hidden="true">${svgGitar({ kelas: 'tegak' })}${svgGitar({ mendatar: true, kelas: 'datar' })}</div>
      <section class="masuk-panel" aria-labelledby="judul-masuk">
        <div class="masuk-kepala"><h1 id="judul-masuk" class="masuk-merek">Moelyana<span>Music Editing</span></h1>${svgGelombang({ mulai: 1380 })}<p class="masuk-sub">Masuk ke tim Anda</p></div>
        ${DEMO ? `<div class="info">${ic('info')}<div>Aplikasi berjalan dalam <b>Mode Demo</b>: data hanya tersimpan di perangkat ini. Untuk login dan sinkron tim, isi <code>js/config.js</code>.</div></div><a class="btn utama masuk-tombol" href="#/">Buka aplikasi</a>`
        : `<form class="form masuk-form" data-f novalidate>
          <div class="info bad" role="alert" data-galat ${galat ? '' : 'hidden'}>${ic('triangle-alert')}<div data-pesan>${esc(galat)}</div></div>
          <label class="f"><span>Username</span><input class="in" name="u" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" maxlength="120" placeholder="mis. budi" required></label>
          <label class="f"><span>Kata sandi</span><span class="sandi"><input class="in" name="p" type="password" autocomplete="current-password" maxlength="72" required><button type="button" class="btn hantu kotak" data-lihat aria-label="Tampilkan kata sandi" aria-pressed="false">${ic('eye')}</button></span></label>
          <button class="btn utama masuk-tombol" type="submit" data-masuk>${ic('log-in')} Masuk</button>
          <p class="mut kecil masuk-bantu">Lupa sandi? Minta Admin tim membuat sandi baru di menu Tim.</p>
          <div class="masuk-google" data-google ${Cloud.googleTersimpan() ? '' : 'hidden'}><div class="atau"><span>atau</span></div><button type="button" class="btn btn-google" data-g>${G} Masuk dengan Google</button></div>
        </form>`}
      </section>${kredit()}</div>`;
    if (DEMO) return;
    const f = ctx.el.querySelector('[data-f]'), kotakGalat = ctx.el.querySelector('[data-galat]');
    const tampilGalat = m => { kotakGalat.querySelector('[data-pesan]').textContent = m; kotakGalat.hidden = !m; };
    setTimeout(() => { try { f.u.focus({ preventScroll: true }); } catch (e) { } }, 60);
    Cloud.googleAktif().then(g => { const el = ctx.el.querySelector('[data-google]'); if (el && !ctx.basi()) el.hidden = !g; });
    ctx.el.querySelector('[data-lihat]').onclick = e => {
      const b = e.currentTarget, lihat = f.p.type === 'password';
      f.p.type = lihat ? 'text' : 'password'; b.setAttribute('aria-pressed', lihat); b.setAttribute('aria-label', lihat ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi');
      b.innerHTML = ic(lihat ? 'eye-off' : 'eye'); f.p.focus();
    };
    f.onsubmit = e => {
      e.preventDefault();
      const u = f.u.value.trim(), p = f.p.value;
      if (!u) { tampilGalat('Isi username Anda.'); return f.u.focus(); }
      if (!p) { tampilGalat('Isi kata sandi Anda.'); return f.p.focus(); }
      tampilGalat('');
      const tombol = ctx.el.querySelector('[data-masuk]');
      sibuk(tombol, async () => {
        try { await Cloud.masukSandi(u, p); }
        catch (er) { tampilGalat(er.message || String(er)); f.p.select(); return; }
        sessionStorage.setItem('mme-pembuka', '1');                 // layar pembuka tidak diulang setelah login
        const t = sessionStorage.getItem('mme-tujuan'); sessionStorage.removeItem('mme-tujuan');
        history.replaceState(null, '', location.pathname + (t && !/masuk/.test(t) ? t : '#/'));
        location.reload();
      }, 'Masuk…');
    };
    const bg = ctx.el.querySelector('[data-g]');
    bg.onclick = () => sibuk(bg, async () => { try { await Cloud.masukGoogle(); } catch (e) { tampilGalat('Gagal membuka login Google: ' + (e.message || e)); } }, 'Membuka Google…');
  }
};

export const Beranda = {
  id: 'beranda', nav: 'beranda',
  render(ctx) {
    const gambar = async () => {
      const ev = acaraBerikut(), sl = ev ? setlist(ev.id) : [], L = laguSemua(), baru = L.slice().sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).slice(0, 5);
      const siap = sl.length && sl.every(x => ['siap', 'tanpa'].includes(statusAudio(x.song_id).s));
      const k = await Berkas.kuota();
      if (ctx.basi()) return;
      ctx.el.innerHTML = `<div class="kepala"><h1>Beranda</h1><span class="chip">${esc(Sesi.namaTim() || '')}</span></div>
      <div class="grid2"><div class="tumpuk">
        <section class="panel" aria-labelledby="h-ev">
          ${ev ? `<div class="panel-kepala"><span class="label" id="h-ev">Acara berikutnya</span>${sl.length ? (siap ? '<span class="chip ok">' + ic('circle-check', 'sm') + ' Siap offline</span>' : '<span class="chip warn">Belum siap offline</span>') : ''}</div>
            <h2 style="font-size:28px">${esc(ev.title)}</h2><p class="mut">${esc(tglPanjang(ev.starts_at))}${ev.location ? ' · ' + esc(ev.location) : ''} · ${sl.length} lagu</p>
            <div style="display:flex;gap:8px;flex-wrap:wrap">${Sesi.boleh('panggung') ? `<a class="btn utama" href="#/panggung/${ev.id}">${ic('play')} Mode panggung</a>` : ''}<a class="btn" href="#/ikut/${ev.id}">${ic('monitor-play')} Ikuti chart</a><a class="btn" href="#/acara/${ev.id}">${ic('list-music')} Buka setlist</a></div>`
          : `<div class="kosong"><b>Belum ada acara mendatang</b>${Sesi.boleh('konten') ? 'Buat acara dan susun setlist di menu Acara.' : 'MD atau Admin tim akan menyusun acara.'}${Sesi.boleh('konten') ? '<p style="margin-top:12px"><a class="btn utama" href="#/acara?baru=1">' + ic('calendar-plus') + ' Buat acara</a></p>' : ''}</div>`}
        </section>
        <section class="panel"><div class="panel-kepala"><h3>Lagu terbaru</h3><a class="btn hantu kecil" href="#/lagu">Lihat semua ${ic('chevron-right', 'sm')}</a></div>
          ${baru.length ? `<div class="daftar">${baru.map(s => `<a class="item" href="#/lagu/${s.id}"><span class="warna" style="background:${esc(s.color || '#7D8693')}"></span><span class="utama-teks"><b>${esc(s.title)}</b><small>${esc(s.artist || '–')} · ${esc(s.song_key || '–')} · ${s.bpm ? Math.round(s.bpm) + ' BPM' : '–'} · ${teksDurasi(s)}</small></span>${chipAudio(s.id)}</a>`).join('')}</div>`
          : `<div class="kosong"><b>Bank lagu masih kosong</b>${Sesi.boleh('konten') ? '<p style="margin-top:12px"><a class="btn utama" href="#/impor">' + ic('upload') + ' Impor lagu pertama</a></p>' : ''}</div>`}
        </section></div>
        <div class="tumpuk">
          <section class="panel"><h3>Penyimpanan di perangkat</h3>
            <p class="num" style="font-size:22px;margin:6px 0">${ukuran(k.pakai)} <span class="mut" style="font-size:15px">dari ${k.batas ? ukuran(k.batas) : '–'}</span></p>
            <div class="bilah"><i style="width:${k.batas ? Math.min(100, k.pakai / k.batas * 100).toFixed(1) : 0}%"></i></div>
            <p class="mut kecil" style="margin-top:8px">${k.permanen ? 'Penyimpanan permanen aktif: audio tidak dihapus browser.' : 'Tekan "Siapkan offline" di acara agar audio tidak dihapus browser.'}</p></section>
          <section class="panel"><h3>Tim</h3><p class="mut" style="margin:6px 0 0">${esc(Sesi.namaTim())} · peran Anda: <b style="color:var(--ink)">${esc({ admin: 'Admin tim', md: 'MD / Worship leader', operator: 'Operator', anggota: 'Anggota' }[Sesi.peran] || '-')}</b></p>
            ${DEMO ? '<p class="mut kecil" style="margin-top:8px">Mode demo: data contoh tersimpan di perangkat ini saja.</p>' : ''}</section>
        </div></div>`;
    };
    gambar(); ctx.onData(gambar, 400);
  }
};

export const Latihan = {
  id: 'latihan', nav: 'latihan',
  render(ctx) {
    ctx.el.innerHTML = `<div class="kepala"><h1>Latihan</h1><span class="chip">Rilis 2</span></div>
    <div class="panel" style="max-width:720px"><h2>Sedang disiapkan untuk Rilis 2</h2>
      <p class="mut" style="margin-top:8px">Halaman ini akan berisi tempo 50–100% tanpa mengubah nada, rekam take latihan satu klik, catatan per section, dan berbagi rekaman ke tim.</p>
      <p>Sambil menunggu, latihan tetap bisa dilakukan sekarang:</p>
      <ul class="mut" style="line-height:1.8"><li>Buka lagu, lalu pakai <b style="color:var(--ink)">L</b> untuk mengulang section yang sulit dan <b style="color:var(--ink)">V</b> untuk keluar.</li><li>Matikan track yang sedang dilatih di Mixer (mute), sisanya jadi pengiring.</li><li>Anggota bisa membuka chart dengan transpose dan ukuran huruf sendiri.</li></ul>
      <a class="btn utama" href="#/lagu">${ic('music')} Buka bank lagu</a></div>`;
  }
};
export { pergi, DB, Sinkron, CFG };
