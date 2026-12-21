/* Halaman Acara & setlist (D1–D4) */
import { Sesi } from '../core/sesi.js';
import { DB } from '../core/db.js';
import { Berkas } from '../core/berkas.js';
import { Cloud } from '../core/cloud.js';
import { esc, uuid, tglPanjang, tglPendek, ukuran, lokal, $, $$ } from '../core/util.js';
import { ic } from '../core/ikon.js';
import { toast, sibuk, konfirmasi, dialog, tanya } from '../core/ui.js';
import { pergi } from '../core/router.js';
import { nadaAudio, nadaLagu, siapkanNada, laguSiap } from '../core/nada.js';
import { Pemain } from '../core/pemain.js';
import { decode } from '../core/engine.js';
import { lagu, setlist, acaraSemua, templateSemua, statusAudio, trackLagu, pilihLagu, formAcara, duplikatAcara, kunciTampil, teksDurasi, durasiLagu } from './bersama.js';

export const DaftarAcara = {
  id: 'acara', nav: 'acara',
  render(ctx) {
    const bisa = Sesi.boleh('konten'); let tab = lokal.get('mme-tab-acara', 'datang');
    const gambar = () => {
      const kini = Date.now() - 6 * 3600e3, semua = acaraSemua();
      const L = tab === 'datang' ? semua.filter(e => !e.starts_at || Date.parse(e.starts_at) >= kini) : tab === 'lewat' ? semua.filter(e => e.starts_at && Date.parse(e.starts_at) < kini).reverse() : templateSemua();
      ctx.el.innerHTML = `<div class="kepala"><h1>Acara & setlist</h1><div class="aksi">${bisa ? `<button class="btn utama" data-baru>${ic('calendar-plus')} Buat acara</button><button class="btn" data-tpl>${ic('layout-template')} Template baru</button>` : ''}</div></div>
        <div class="tabs" role="tablist">${[['datang', 'Mendatang'], ['lewat', 'Sudah lewat'], ['tpl', 'Template']].map(([k, t]) => `<button role="tab" data-tab="${k}" aria-selected="${k === tab}">${t}</button>`).join('')}</div>
        <div class="panel">${L.length ? `<div class="daftar">${L.map(e => { const sl = setlist(e.id), siap = sl.length && sl.every(x => ['siap', 'tanpa'].includes(statusAudio(x.song_id).s)); return `<a class="item" href="#/acara/${e.id}">
          <span style="width:58px;text-align:center;flex:none">${e.is_template ? ic('layout-template', 'lg') : `<b class="num" style="display:block;font-size:24px;line-height:1">${e.starts_at ? new Date(e.starts_at).getDate() : '–'}</b><small class="mut">${e.starts_at ? tglPendek(e.starts_at).split(' ').slice(1).join(' ') : ''}</small>`}</span>
          <span class="utama-teks"><b>${esc(e.title)}</b><small>${e.is_template ? 'Template' : esc(tglPanjang(e.starts_at))}${e.location ? ' · ' + esc(e.location) : ''} · ${sl.length} lagu</small></span>
          <span class="chip">${esc(e.kind || 'Ibadah')}</span>${!e.is_template && sl.length ? (siap ? '<span class="chip ok sembunyi-hp">Siap offline</span>' : '<span class="chip warn sembunyi-hp">Belum diunduh</span>') : ''}</a>`; }).join('')}</div>`
        : `<div class="kosong"><b>${tab === 'tpl' ? 'Belum ada template' : tab === 'lewat' ? 'Belum ada acara yang lewat' : 'Belum ada acara mendatang'}</b>${bisa ? (tab === 'tpl' ? 'Template menyimpan susunan setlist yang sering dipakai.' : 'Buat acara, lalu pilih lagu dari bank lagu.') : ''}</div>`}</div>`;
    };
    ctx.el.onclick = async e => {
      const t = e.target.closest('[data-tab]'); if (t) { tab = t.dataset.tab; lokal.set('mme-tab-acara', tab); gambar(); return; }
      if (e.target.closest('[data-baru]')) { const r = await formAcara(null); if (r) pergi('/acara/' + r.id); }
      if (e.target.closest('[data-tpl]')) { const r = await formAcara(null, { template: true }); if (r) pergi('/acara/' + r.id); }
    };
    gambar(); ctx.onData(gambar, 300);
    if (ctx.q.baru && bisa) setTimeout(async () => { history.replaceState(null, '', '#/acara'); const r = await formAcara(null); if (r) pergi('/acara/' + r.id); }, 50);
  }
};

const TRANSISI = [['stop', 'Berhenti'], ['auto', 'Lanjut otomatis'], ['gap', 'Jeda lalu lanjut']];

export const DetailAcara = {
  id: 'acara-detail', nav: 'acara',
  render(ctx) {
    const id = ctx.param[0], bisa = Sesi.boleh('konten');
    const gambar = () => {
      const ev = DB.get('events', id);
      if (!ev) { ctx.el.innerHTML = `<div class="kepala"><a class="btn hantu kotak" href="#/acara" aria-label="Kembali">${ic('arrow-left')}</a><h1>Acara tidak ditemukan</h1></div>`; return; }
      const sl = setlist(id), total = sl.reduce((a, x) => a + durasiLagu(lagu(x.song_id) || {}), 0);
      ctx.el.innerHTML = `<div class="kepala"><a class="btn hantu kotak" href="#/acara" aria-label="Kembali ke daftar acara">${ic('arrow-left')}</a><h1>${esc(ev.title)}</h1>
        <div class="aksi">${!ev.is_template && Sesi.boleh('panggung') ? `<a class="btn utama" href="#/panggung/${id}" ${sl.length ? '' : 'aria-disabled="true" style="pointer-events:none;opacity:.45"'}>${ic('play')} Mode panggung</a>` : ''}${!ev.is_template ? `<a class="btn" href="#/ikut/${id}">${ic('monitor-play')} Ikuti chart</a>` : ''}${bisa ? `<button class="btn kotak" data-menu aria-label="Menu acara">${ic('ellipsis')}</button>` : ''}</div></div>
        <p class="mut" style="margin:-8px 0 14px">${ev.is_template ? 'Template setlist' : esc(tglPanjang(ev.starts_at))}${ev.location ? ' · ' + esc(ev.location) : ''} · <span class="chip">${esc(ev.kind || 'Ibadah')}</span> · ${sl.length} lagu · ±${Math.round(total / 60)} menit${ev.notes ? '<br>' + esc(ev.notes) : ''}</p>
        <div class="tumpuk"><section class="panel"><div class="panel-kepala"><h3>Urutan setlist</h3>${bisa ? `<button class="btn kecil" data-tambah>${ic('plus', 'sm')} Tambah lagu</button>` : ''}</div>
          ${sl.length ? `<div class="sl-tabel" data-sl><div class="r kepala-r"><span></span><span class="no">#</span><span>Lagu</span><span>Kunci</span><span class="tr">Transisi</span><span class="ct">Catatan</span><span></span></div>
          ${sl.map((x, i) => { const s = lagu(x.song_id); if (!s) return ''; return `<div class="r" data-i="${i}" data-id="${x.id}">
            ${bisa ? `<button class="pegangan" data-geser aria-label="Pindahkan ${esc(s.title)} (panah atas/bawah)">${ic('grip-vertical')}</button>` : '<span></span>'}<span class="no num">${String(i + 1).padStart(2, '0')}</span>
            <a href="#/lagu/${s.id}" style="color:inherit;text-decoration:none;min-width:0"><b style="display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(s.title)}</b><small class="mut">${esc(s.artist || '–')} · ${s.bpm ? Math.round(s.bpm) + ' BPM' : '–'} · ${teksDurasi(s)}${x.notes ? ' · ' + esc(x.notes) : ''}</small></a>
            <span class="tp">${bisa ? `<button class="btn kotak kecil" data-tp="-1" aria-label="Turunkan kunci">${ic('minus', 'sm')}</button>` : ''}<output title="Kunci lagu di acara ini: audio dan chord ikut">${esc(kunciTampil(s, nadaAudio(s, x.transpose)))}${x.transpose ? ' (' + (x.transpose > 0 ? '+' : '') + x.transpose + ')' : ''}</output>${bisa ? `<button class="btn kotak kecil" data-tp="1" aria-label="Naikkan kunci">${ic('plus', 'sm')}</button>` : ''}</span>
            <span class="tr">${bisa ? `<select class="in" data-tr style="min-height:36px;padding:4px 26px 4px 8px;font-size:14px" aria-label="Transisi setelah lagu ini">${TRANSISI.map(([k, t]) => `<option value="${k}" ${x.transition === k ? 'selected' : ''}>${t}${k === 'gap' && x.transition === 'gap' ? ' ' + (x.gap_sec || 0) + ' dtk' : ''}</option>`).join('')}</select>` : esc((TRANSISI.find(t => t[0] === x.transition) || TRANSISI[0])[1])}</span>
            <span class="ct">${bisa ? `<input class="in" data-ct value="${esc(x.notes || '')}" maxlength="200" placeholder="Catatan" style="min-height:36px;font-size:14px" aria-label="Catatan untuk ${esc(s.title)}">` : esc(x.notes || '')}</span>
            ${bisa ? `<button class="btn hantu kotak" data-hapus aria-label="Hapus ${esc(s.title)} dari setlist">${ic('x', 'sm')}</button>` : '<span></span>'}</div>`; }).join('')}</div>`
          : `<div class="kosong"><b>Setlist masih kosong</b>${bisa ? 'Tekan "Tambah lagu" untuk memilih dari bank lagu.' : ''}</div>`}
          ${bisa && sl.length ? '<p class="mut kecil" style="margin-top:8px">Seret pegangan untuk mengubah urutan. Transpose di sini hanya mengubah chord untuk acara ini.</p>' : ''}</section>
        ${!ev.is_template && sl.length ? panelOffline(sl) : ''}</div>`;
      if (bisa) pasangSeret();
    };
    function panelOffline(sl) {
      const rows = sl.map((x, i) => { const s = lagu(x.song_id), st = statusAudio(x.song_id), n = s ? nadaAudio(s, x.transpose) : 0; return { i, s, st, nadaOk: !s || laguSiap(x.song_id, n) }; }).filter(r => r.s);
      const total = rows.reduce((a, r) => a + r.st.ukuran, 0), siap = rows.every(r => ['siap', 'tanpa'].includes(r.st.s) && r.nadaOk);
      return `<section class="panel" data-off><div class="panel-kepala"><h3>${siap ? '<span class="ok">' + ic('circle-check') + '</span> ' : ''}Siapkan offline</h3><span class="num mut">${ukuran(total)}</span><button class="btn kecil ${siap ? '' : 'utama'}" data-siapkan>${ic('download', 'sm')} ${siap ? 'Cek lagi' : 'Siapkan offline'}</button></div>
        <p class="mut kecil">Audio, chart, click, dan aba-aba disimpan di perangkat ini agar acara tetap jalan tanpa internet (mode pesawat).</p>
        <div class="daftar">${rows.map(r => `<div class="item" data-o="${r.s.id}"><span class="num dim" style="width:24px">${String(r.i + 1).padStart(2, '0')}</span><span class="utama-teks"><b>${esc(r.s.title)}</b><small>${r.st.s === 'tanpa' ? 'Tanpa audio (chart & click saja)' : r.st.ada + '/' + r.st.n + ' track · ' + ukuran(r.st.ukuran) + (r.nadaOk ? '' : ' · nada belum diproses')}</small></span>
          <span style="width:120px"><div class="bilah"><i style="width:${r.st.s === 'tanpa' ? 100 : Math.round(r.st.ada / r.st.n * 100)}%"></i></div></span><span class="kecil num" style="width:44px;text-align:right">${r.st.s === 'tanpa' ? '–' : Math.round(r.st.ada / r.st.n * 100) + '%'}</span></div>`).join('')}</div></section>`;
    }
    async function siapkanOffline(btn) {
      const sl = setlist(id); let gagal = 0, ok = 0;
      await sibuk(btn, async () => {
        for (const x of sl) {
          const T = trackLagu(x.song_id).filter(t => t.file_hash && !Berkas.ada(t.file_hash));
          for (const t of T) { try { await Cloud.unduh(t); ok++; } catch (e) { gagal++; toast(e.message, 'bad'); } }
          // cek isi: file ada dan ukurannya sesuai catatan
          for (const t of trackLagu(x.song_id).filter(t => t.file_hash && Berkas.ada(t.file_hash))) { const b = await Berkas.ambil(t.file_hash); if (!b || (t.file_size && b.size !== +t.file_size)) { await Berkas.hapus(t.file_hash); gagal++; } }
          gambar();
        }
        // nada yang digeser (nada lagu / kunci acara): proses sekarang supaya di panggung tidak menunggu
        const perluNada = sl.filter(x => nadaAudio(lagu(x.song_id), x.transpose) && !laguSiap(x.song_id, nadaAudio(lagu(x.song_id), x.transpose)));
        if (perluNada.length) {
          const E = await Pemain.siapkan();
          for (const [k, x] of perluNada.entries()) {
            const s = lagu(x.song_id);
            try { await siapkanNada(x.song_id, nadaAudio(s, x.transpose), ab => decode(E.ctx, ab), p => { btn.lastChild.textContent = ' Nada ' + (k + 1) + '/' + perluNada.length + ': ' + p.nama + '…'; }); }
            catch (e) { gagal++; toast(s.title + ': ' + e.message, 'bad'); }
          }
        }
        try { await fetch('audio/cues-en.json'); await fetch('audio/cues-id.json'); } catch (e) { }
        const p = await Berkas.mintaPermanen();
        toast(gagal ? gagal + ' file belum berhasil. Cek internet lalu coba lagi.' : 'Acara siap offline' + (ok ? ' (' + ok + ' file diunduh)' : '') + (p ? '.' : '. Browser belum mengizinkan penyimpanan permanen.'), gagal ? 'bad' : 'ok');
      }, 'Menyiapkan…');
      gambar();
    }
    async function simpanUrut(urut) { await DB.simpanBanyak(urut.map((x, i) => ['setlist_items', { id: x.id, position: i }])); }
    function pasangSeret() {
      const box = $('[data-sl]', ctx.el); if (!box) return;
      let seret = null;
      box.addEventListener('pointerdown', e => {
        const g = e.target.closest('[data-geser]'); if (!g) return;
        const r = g.closest('.r'); seret = { r, i: +r.dataset.i, ke: +r.dataset.i }; r.classList.add('seret'); g.setPointerCapture(e.pointerId); e.preventDefault();
      });
      box.addEventListener('pointermove', e => {
        if (!seret) return; const rows = $$('.r[data-i]', box);
        let ke = rows.length - 1; for (let k = 0; k < rows.length; k++) { const b = rows[k].getBoundingClientRect(); if (e.clientY < b.top + b.height / 2) { ke = k; break; } }
        seret.ke = ke; rows.forEach((x, k) => x.classList.toggle('sasaran', k === ke && k !== seret.i));
      });
      const akhir = async () => { if (!seret) return; const { i, ke } = seret; seret = null; $$('.r', box).forEach(x => x.classList.remove('seret', 'sasaran')); if (ke === i) return; const L = setlist(id), [m] = L.splice(i, 1); L.splice(ke > i ? ke - 1 : ke, 0, m); await simpanUrut(L); gambar(); };
      box.addEventListener('pointerup', akhir); box.addEventListener('pointercancel', akhir);
      box.addEventListener('keydown', async e => { const g = e.target.closest('[data-geser]'); if (!g || !/ArrowUp|ArrowDown/.test(e.key)) return; e.preventDefault(); const i = +g.closest('.r').dataset.i, j = i + (e.key === 'ArrowUp' ? -1 : 1), L = setlist(id); if (j < 0 || j >= L.length) return; [L[i], L[j]] = [L[j], L[i]]; await simpanUrut(L); gambar(); $$('[data-geser]', ctx.el)[j].focus(); });
    }
    ctx.el.onclick = async e => {
      const ev = DB.get('events', id); if (!ev) return;
      if (e.target.closest('[data-tambah]')) { const sl = setlist(id), ids = await pilihLagu('Tambah lagu ke setlist', sl.map(x => x.song_id)); if (ids.length) { await DB.simpanBanyak(ids.map((sid, k) => ['setlist_items', { id: uuid(), team_id: Sesi.tim, event_id: id, song_id: sid, position: sl.length + k, transpose: 0, tempo: 100, transition: 'stop', gap_sec: 0, notes: '', mix: null }])); gambar(); } }
      const r = e.target.closest('.r[data-id]');
      const tp = e.target.closest('[data-tp]'); if (tp && r) { const x = DB.get('setlist_items', r.dataset.id), s0 = lagu(x.song_id), n = Math.max(-6 - nadaLagu(s0), Math.min(6 - nadaLagu(s0), (x.transpose || 0) + +tp.dataset.tp)); await DB.simpan('setlist_items', { id: x.id, transpose: n }); gambar(); if (n && trackLagu(x.song_id).length && !DetailAcara._infoNada) { DetailAcara._infoNada = true; toast('Audio lagu ini ikut digeser nadanya saat dimainkan. Tekan "Siapkan offline" supaya prosesnya selesai sebelum acara.'); } }
      if (e.target.closest('[data-hapus]') && r) { await DB.hapus('setlist_items', r.dataset.id); await simpanUrut(setlist(id)); gambar(); }
      const sp = e.target.closest('[data-siapkan]'); if (sp) siapkanOffline(sp);
      if (e.target.closest('[data-menu]')) menu(ev);
    };
    ctx.el.onchange = async e => {
      const r = e.target.closest('.r[data-id]'); if (!r) return;
      if (e.target.matches('[data-tr]')) { const v = e.target.value; let gap = 0; if (v === 'gap') { const j = await tanya({ judul: 'Jeda antarlagu', label: 'Jeda berapa detik sebelum lagu berikutnya?', nilai: '4', tipe: 'number', min: 1, max: 60, ok: 'Pakai' }); if (j == null) { gambar(); return; } gap = Math.max(1, Math.min(60, Math.round(+j) || 4)); } await DB.simpan('setlist_items', { id: r.dataset.id, transition: v, gap_sec: gap }); gambar(); }
      if (e.target.matches('[data-ct]')) await DB.simpan('setlist_items', { id: r.dataset.id, notes: e.target.value.trim() });
    };
    function menu(ev) {
      const d = dialog({ judul: ev.title, lebar: 420, isi: `<div class="daftar">
        <button class="item" data-a="ubah">${ic('pencil')}<span class="utama-teks"><b>Ubah data acara</b></span></button>
        <button class="item" data-a="dup">${ic('copy')}<span class="utama-teks"><b>Duplikat acara</b><small>Salin setlist ke acara baru</small></span></button>
        ${ev.is_template ? '' : `<button class="item" data-a="tpl">${ic('layout-template')}<span class="utama-teks"><b>Simpan sebagai template</b></span></button>`}
        <button class="item" data-a="hapus" style="color:#ff8f92">${ic('trash-2')}<span class="utama-teks"><b>Hapus ${ev.is_template ? 'template' : 'acara'}</b></span></button></div>` });
      d.el.onclick = async e => {
        const a = e.target.closest('[data-a]'); if (!a) return; d.tutup();
        if (a.dataset.a === 'ubah') { await formAcara(ev); gambar(); }
        if (a.dataset.a === 'dup') { const n = await duplikatAcara(ev, false); toast('Acara diduplikat.', 'ok'); pergi('/acara/' + n); }
        if (a.dataset.a === 'tpl') { await duplikatAcara(ev, true); toast('Disimpan sebagai template.', 'ok'); }
        if (a.dataset.a === 'hapus' && await konfirmasi('Hapus <b>' + esc(ev.title) + '</b> beserta setlist-nya?', { bahaya: true, ok: 'Hapus' })) { for (const x of setlist(id)) await DB.hapus('setlist_items', x.id); await DB.hapus('events', id); pergi('/acara'); }
      };
    }
    gambar(); ctx.onData(gambar, 400);
  }
};
