/* Halaman Pengaturan: output, click & aba-aba, pedal, tampilan, penyimpanan, Penyedia AI, akun, diagnostik */
import { Sesi, DEMO, VERSI, labelPeran, usernameDari } from '../core/sesi.js';
import { DB } from '../core/db.js';
import { Berkas } from '../core/berkas.js';
import { Cloud, Sinkron } from '../core/cloud.js';
import { gas, statusApi } from '../core/api.js';
import { Pemain } from '../core/pemain.js';
import { Setelan, simpanSetelan, AKSI_PEDAL, setelanBawaanPedal, pakaiMono } from '../core/setelan.js';
import { esc, ukuran, $, $$ } from '../core/util.js';
import { ic } from '../core/ikon.js';
import { nadaAudio, namaNada } from '../core/nada.js';
import { toast, sibuk, konfirmasi, dialog } from '../core/ui.js';
import { bacaPaket, simpanPaket, hapusPaket, muatPaket, paketKini } from '../core/suara.js';
import { PILIHAN_ABA } from '../core/peta.js';
import { pergi } from '../core/router.js';
import { acaraSemua, setlist, trackLagu, lagu } from './bersama.js';

const BAG = [['output', 'Output & audio', 'speaker'], ['click', 'Click & aba-aba', 'timer'], ['pedal', 'Pedal & shortcut', 'keyboard'], ['tampil', 'Tampilan', 'type'], ['simpan', 'Penyimpanan offline', 'hard-drive'], ['ai', 'Penyedia AI', 'wand-sparkles'], ['akun', 'Akun', 'users'], ['diag', 'Diagnostik', 'zap']];
const namaTombol = k => k === ' ' ? 'Spasi' : k.replace(/^arrow/, 'Panah ').replace('pagedown', 'Page Down').replace('pageup', 'Page Up').replace(/^(.)$/, c => c.toUpperCase());

export const Pengaturan = {
  id: 'pengaturan', nav: 'pengaturan',
  render(ctx) {
    const adaAi = Sesi.admin && !DEMO;
    ctx.el.innerHTML = `<div class="kepala"><h1>Pengaturan</h1><span class="chip sembunyi-hp">Setelan audio & tampilan berlaku untuk perangkat ini</span></div>
      <div style="display:grid;grid-template-columns:220px minmax(0,1fr);gap:16px" class="set-grid">
        <nav class="panel sembunyi-hp" style="padding:8px;align-self:start;position:sticky;top:16px" aria-label="Bagian pengaturan">${BAG.filter(b => b[0] !== 'ai' || adaAi).map(([k, t, i]) => `<a class="item" href="#/pengaturan?b=${k}" data-b="${k}" style="min-height:44px;padding:8px 10px">${ic(i, 'sm')}<span>${t}</span></a>`).join('')}</nav>
        <div class="tumpuk" data-isi></div></div>`;
    const isi = $('[data-isi]', ctx.el);
    const panel = (k, judul, html) => `<section class="panel" id="set-${k}"><h2 style="margin-bottom:6px">${judul}</h2>${html}</section>`;
    const baris = (judul, ket, kontrol) => `<div class="baris-set"><div class="teks"><b>${judul}</b>${ket ? `<small>${ket}</small>` : ''}</div>${kontrol}</div>`;
    const seg = (nama, pilihan, nilai) => `<span class="seg" role="group" data-seg="${nama}">${pilihan.map(([v, t]) => `<button type="button" data-v="${v}" aria-pressed="${String(v) === String(nilai)}">${t}</button>`).join('')}</span>`;
    const saklar = (nama, on, label) => `<label class="saklar"><input type="checkbox" data-sk="${nama}" ${on ? 'checked' : ''} aria-label="${esc(label)}"><span></span></label>`;
    const slider = (nama, v, min, max, label) => `<span style="display:flex;align-items:center;gap:10px;min-width:200px"><input type="range" min="${min}" max="${max}" value="${v}" data-sl="${nama}" aria-label="${esc(label)}" style="flex:1;accent-color:var(--play)"><output class="num" data-o="${nama}" style="width:38px;text-align:right">${v}</output></span>`;
    /** Suara aba-aba & click: bawaan, atau paket milik pengguna yang disimpan di perangkat ini. */
    function paketHtml() {
      const p = paketKini(), adaAba = p && Object.keys(p.aba).length, K = p ? Object.keys(p.klik) : [];
      const pilihAba = Setelan.suaraAba === 'paket' && adaAba ? 'paket' : Setelan.bahasa === 'id' ? 'id' : 'en';
      return baris('Suara aba-aba', adaAba ? 'Kata yang tidak ada di paket memakai suara bawaan Inggris.' : 'Inggris: "Verse, Chorus". Indonesia: "Bait, Reff" (suara buatan komputer).', seg('suaraAba', (adaAba ? [['paket', 'Paket saya']] : []).concat([['en', 'Inggris'], ['id', 'Indonesia']]), pilihAba))
        + (K.length ? baris('Suara click', 'Soft lebih halus: tidak mudah bocor ke mic saat lagu pelan.', seg('suaraKlik', [['bawaan', 'Bawaan']].concat(K.map(j => [j, j])), K.includes(Setelan.suaraKlik) ? Setelan.suaraKlik : 'bawaan')) : '')
        + baris('Paket suara', p ? esc(p.nama) + ' · ' + Object.keys(p.aba).length + ' aba-aba · ' + K.length + ' suara click. Tersimpan di perangkat ini saja.' : 'Pakai rekaman aba-aba dan click sendiri. Pilih file ZIP, atau beberapa file WAV/MP3 sekaligus. Tersimpan di perangkat ini saja, tidak diunggah.',
          `<span style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn kecil" data-pasangpaket>${ic('upload', 'sm')} ${p ? 'Ganti' : 'Pasang paket suara'}</button>${p ? `<button class="btn kecil" data-hapuspaket>${ic('trash-2', 'sm')} Hapus</button>` : ''}</span><input type="file" data-filepaket accept=".zip,application/zip,audio/*" multiple hidden>`);
    }
    const gambarPaket = () => { const el = $('[data-paket]', isi); if (el) el.innerHTML = paketHtml(); };
    async function pasangPaket(files) {
      if (!files.length) return;
      const btn = $('[data-pasangpaket]', isi);
      await sibuk(btn, async () => {
        try {
          await Pemain.siapkan();
          const p = await bacaPaket(files, Pemain.ctx, (i, n) => { btn.innerHTML = '<span class="muat" aria-hidden="true"></span> ' + (i + 1) + ' dari ' + n; });
          await simpanPaket(p); Berkas.mintaPermanen();
          const K = Object.keys(p.klik), A = Object.keys(p.aba);
          simpanSetelan({ suaraAba: A.length ? 'paket' : 'bawaan', suaraKlik: K.length ? (K.includes('Hard') ? 'Hard' : K[0]) : 'bawaan' });
          await Pemain.muatAba();
          const nama = Object.fromEntries(PILIHAN_ABA), kurang = PILIHAN_ABA.map(x => x[0]).filter(k => !['auto', 'hitung', 'none', 'solo', 'break'].includes(k) && !p.aba[k]);
          dialog({ judul: 'Paket suara terpasang', lebar: 480, isi: `<p style="margin-top:0"><b>${esc(p.nama)}</b> sekarang dipakai di perangkat ini.</p>
            <ul class="daftar-poin"><li><b>${A.length} aba-aba</b>${A.length ? ': ' + esc(PILIHAN_ABA.filter(x => p.aba[x[0]]).map(x => x[1]).join(', ')) + (p.aba.c1 ? ', hitungan 1-2-3-4' : '') : ''}</li><li><b>${K.length} suara click</b>${K.length ? ': ' + esc(K.join(', ')) : ''}</li>
            ${A.length && kurang.length ? `<li>Tidak ada di paket, memakai suara bawaan: ${esc(kurang.map(k => nama[k]).join(', '))}</li>` : ''}${p.gagal.length ? `<li>Tidak bisa dibuka: ${esc(p.gagal.join(', '))}</li>` : ''}</ul>
            <p class="mut kecil">Pasang juga di perangkat lain yang memutar audio. Perangkat yang hanya mengikuti chart tidak perlu.</p>`,
            kaki: `<button class="btn" data-dengar>${ic('play', 'sm')} Dengar contoh</button><button class="btn utama" data-tutup>Selesai</button>` }).el.querySelector('[data-dengar]').onclick = contoh;
        } catch (e) { toast(e.message || 'Paket suara gagal dibaca.', 'bad'); }
      }, 'Membaca…');
      gambarPaket();
    }
    function gambar() {
      isi.innerHTML = [
        panel('output', 'Output & audio', `<div class="info warn" style="margin:8px 0">${ic('triangle-alert')}<div>Pakai kabel ke mixer atau audio interface. Bluetooth menambah jeda ratusan milidetik, sehingga click dan lagu tidak pas untuk pemain di panggung.</div></div>
          ${baris('Mode output', 'Split: click & aba-aba ke satu sisi (in-ear), musik ke sisi lain (PA). Pakai kabel splitter stereo ke 2 mono.', seg('mode', [['split', 'Split'], ['stereo', 'Stereo']], Setelan.mode))}
          ${baris('Tukar kiri/kanan', Setelan.swap ? 'Kanan = in-ear, kiri = PA' : 'Kiri = in-ear, kanan = PA', saklar('swap', Setelan.swap, 'Tukar kiri dan kanan'))}
          ${baris('Tes sisi output', 'Bunyikan click di sisi in-ear, lalu nada di sisi PA.', `<span style="display:flex;gap:6px"><button class="btn kecil" data-tes="ear">${ic('ear', 'sm')} In-ear</button><button class="btn kecil" data-tes="pa">${ic('speaker', 'sm')} PA</button></span>`)}
          ${baris('Volume master', '', slider('master', Setelan.master, 0, 100, 'Volume master'))}
          ${baris('Limiter', 'Menahan puncak suara di bawah −1 dB supaya tidak pecah di PA. Volume normal tidak berubah.', saklar('limiter', Setelan.limiter !== false, 'Limiter'))}
          ${baris('Hemat memori', 'Audio diubah ke mono agar 6 track muat di HP RAM 4 GB. Otomatis: aktif bila RAM ≤ 4 GB' + (navigator.deviceMemory ? ' (perangkat ini ±' + navigator.deviceMemory + ' GB)' : '') + '.', seg('hemat', [['auto', 'Otomatis'], ['on', 'Aktif'], ['off', 'Mati']], Setelan.hemat))}`),
        panel('click', 'Click & aba-aba', `${baris('Count-in', 'Bar click sebelum lagu mulai', seg('countIn', [[0, 'Mati'], [1, '1 bar'], [2, '2 bar']], Setelan.countIn))}
          ${baris('Suara hitungan', 'Suara "one, two, three, four" di bar count-in. Ikut mati bila Aba-aba suara dimatikan.', seg('hitungSuara', [['true', 'Click + suara'], ['false', 'Click saja']], String(Setelan.hitungSuara !== false)))}
          ${baris('Click Before 1', 'Bar click tambahan saat mulai dari awal (untuk intro a cappella)', seg('acap', [[0, 'Mati'], [1, '1 bar'], [2, '2 bar']], Setelan.acap))}
          ${baris('Ketukan kecil', 'Click 1/8 atau triol bila lagu memakainya', saklar('sub', Setelan.sub, 'Ketukan kecil'))}
          ${baris('Aba-aba suara', 'Nama section diucapkan di in-ear 1 bar sebelum section dimulai', saklar('cues', Setelan.cues, 'Aba-aba suara'))}
          ${baris('Gaya aba-aba', 'Nama + hitungan penuh: "Chorus" disebut satu bar lebih awal, lalu 1-2-3-4 tepat sebelum bagian dimulai. Nama saja: tanpa hitungan.', seg('gayaAba', [['katahitung', 'Nama + 1-2-3-4'], ['kata', 'Nama saja']], Setelan.gayaAba === 'katahitung' ? 'katahitung' : 'kata'))}
          <div data-paket>${paketHtml()}</div>
          ${baris('Volume click', '', slider('klik', Setelan.klik, 0, 100, 'Volume click'))}
          ${baris('Volume aba-aba', '', slider('aba', Setelan.aba, 0, 100, 'Volume aba-aba'))}
          ${baris('Dengar contoh', '', `<button class="btn kecil" data-contoh>${ic('play', 'sm')} Count-in + aba-aba</button>`)}`),
        panel('pedal', 'Pedal & shortcut', `<p class="mut kecil">Foot pedal Bluetooth biasanya mengirim tombol keyboard (mis. Page Up/Down atau panah). Tekan "Ubah", lalu injak pedal.</p>
          ${AKSI_PEDAL.map(([k, t]) => baris(t, (Setelan.pedal[k] || []).map(namaTombol).join(' · ') || 'belum diatur', `<button class="btn kecil" data-pedal="${k}">${ic('keyboard', 'sm')} Ubah</button>`)).join('')}
          <div style="margin-top:10px"><button class="btn kecil" data-pedalreset>${ic('rotate-ccw', 'sm')} Kembalikan bawaan</button></div>`),
        panel('tampil', 'Tampilan chart', `${baris('Ukuran huruf bawaan', 'Bisa diubah per lagu di layar chart', slider('fs', Setelan.fs, 14, 48, 'Ukuran huruf'))}
          ${baris('Auto-scroll', 'Chart menggulir mengikuti lagu; berhenti 4 detik saat Anda menggulir sendiri', saklar('autoscroll', Setelan.autoscroll, 'Auto-scroll'))}
          ${baris('Tampilan bawaan', 'Lirik saja cocok untuk singer', seg('tampil', [['semua', 'Semua'], ['chord', 'Chord saja'], ['lirik', 'Lirik saja']], Setelan.tampil))}`),
        panel('simpan', 'Penyimpanan offline', `<div data-simpan><span class="muat"></span></div>`),
        adaAi ? panel('ai', 'Penyedia AI', `<p class="mut kecil">AI dipakai untuk <b>merapikan chart</b> tempelan menjadi format chord di atas lirik. Kunci API disimpan di server (Script Properties) dan hanya tampil tersamar. Paket gratis bisa memakai data untuk pelatihan model; jangan kirim data pribadi.</p><div data-ai></div>`) : '',
        panel('akun', 'Akun', DEMO ? '<p class="mut">Mode demo — tidak ada akun. Isi <code>js/config.js</code> untuk login dan sinkron tim.</p><button class="btn bahaya" data-resetdemo>' + ic('trash-2') + ' Hapus data demo di perangkat ini</button>'
          : `${baris(esc(usernameDari(Sesi.email) ? 'Username: ' + usernameDari(Sesi.email) : Sesi.email), esc(Sesi.namaTim()) + ' · ' + esc(labelPeran(Sesi.peran)) + (usernameDari(Sesi.email) ? '' : ' · masuk dengan Google'), `<button class="btn bahaya" data-keluar>${ic('log-out')} Keluar</button>`)}
          ${usernameDari(Sesi.email) ? `<form class="form" data-fsandi style="margin-top:14px;max-width:520px" autocomplete="on"><h3 style="margin:0">Ganti kata sandi</h3>
            <input type="text" name="username" value="${esc(usernameDari(Sesi.email))}" autocomplete="username" hidden>
            <label class="f"><span>Sandi sekarang</span><input class="in" name="lama" type="password" autocomplete="current-password" maxlength="72" required></label>
            <div class="form-2"><label class="f"><span>Sandi baru</span><input class="in" name="baru" type="password" autocomplete="new-password" minlength="8" maxlength="72" required></label>
            <label class="f"><span>Ulangi sandi baru</span><input class="in" name="ulang" type="password" autocomplete="new-password" minlength="8" maxlength="72" required></label></div>
            <p class="mut kecil" style="margin:0">Minimal 8 karakter. Gabungkan huruf dan angka agar sulit ditebak.</p>
            <div><button class="btn utama" type="submit" data-gsandi>${ic('key-round')} Simpan sandi baru</button></div></form>` : ''}`),
        panel('diag', 'Diagnostik', `<dl data-diag style="display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.4fr);gap:6px 14px;margin:8px 0 0;font-size:14.5px"></dl><button class="btn kecil" data-salindiag style="margin-top:10px">${ic('copy', 'sm')} Salin hasil</button>`)
      ].join('');
      penyimpanan(); diag();
      if (adaAi) pasangAi();
      if (ctx.q.b) setTimeout(() => { const el = document.getElementById('set-' + ctx.q.b); el && el.scrollIntoView({ block: 'start' }); }, 30);
    }
    const terapkan = ubah => { simpanSetelan(ubah); Pemain.terapkanSetelan(); };
    isi.addEventListener('submit', async e => {
      if (!e.target.matches('[data-fsandi]')) return; e.preventDefault();
      const f = e.target, lama = f.lama.value, baru = f.baru.value;
      if (baru.length < 8 || /\s/.test(baru)) { toast('Sandi baru minimal 8 karakter, tanpa spasi.', 'bad'); return f.baru.focus(); }
      if (baru !== f.ulang.value) { toast('Ulangi sandi baru belum sama.', 'bad'); return f.ulang.focus(); }
      if (!navigator.onLine) return toast('Ganti sandi perlu internet.', 'bad');
      await sibuk(f.querySelector('[data-gsandi]'), async () => {
        try { await Cloud.gantiSandi(lama, baru); f.reset(); toast('Sandi berhasil diganti.', 'ok'); }
        catch (er) { toast(er.message, 'bad'); }
      }, 'Menyimpan…');
    });
    isi.onclick = async e => {
      const sg = e.target.closest('[data-seg] [data-v]');
      if (e.target.closest('[data-pasangpaket]')) return $('[data-filepaket]', isi).click();
      if (e.target.closest('[data-hapuspaket]')) { if (await konfirmasi('Hapus paket suara dari perangkat ini? Aba-aba dan click kembali ke suara bawaan.', { ok: 'Hapus' })) { await hapusPaket(); simpanSetelan({ suaraAba: 'bawaan', suaraKlik: 'bawaan' }); await Pemain.muatAba(); gambarPaket(); toast('Paket suara dihapus.'); } return; }
      const sp = sg && sg.closest('[data-seg="suaraAba"],[data-seg="suaraKlik"]');
      if (sp) {
        const v = sg.dataset.v, aba = sp.dataset.seg === 'suaraAba';
        simpanSetelan(!aba ? { suaraKlik: v } : v === 'paket' ? { suaraAba: 'paket' } : { suaraAba: 'bawaan', bahasa: v }); $$('[data-v]', sp).forEach(b => b.setAttribute('aria-pressed', b === sg));
        const E = await Pemain.siapkan(); await Pemain.muatAba(); if (aba) E.coba('chorus'); else E.cobaKlik(); return;
      }
      if (sg) { const nama = sg.closest('[data-seg]').dataset.seg, v = sg.dataset.v, num = ['countIn', 'acap'].includes(nama); terapkan({ [nama]: num ? +v : nama === 'hitungSuara' ? v === 'true' : v }); $$('[data-v]', sg.parentElement).forEach(b => b.setAttribute('aria-pressed', b === sg)); if (nama === 'hemat') toast('Berlaku saat lagu dibuka berikutnya.'); return; }
      const tes = e.target.closest('[data-tes]'); if (tes) return tesSisi(tes.dataset.tes);
      if (e.target.closest('[data-contoh]')) return contoh();
      const pd = e.target.closest('[data-pedal]'); if (pd) return tangkapPedal(pd.dataset.pedal);
      if (e.target.closest('[data-pedalreset]')) { setelanBawaanPedal(); gambar(); toast('Shortcut kembali ke bawaan.'); return; }
      if (e.target.closest('[data-keluar]')) return keluar();
      if (e.target.closest('[data-resetdemo]')) { if (await konfirmasi('Hapus semua data demo (lagu, acara, audio) di perangkat ini?', { bahaya: true, ok: 'Hapus' })) { await DB.kosongkan(); for (const f of await Berkas.daftar()) await Berkas.hapus(f.hash); location.reload(); } return; }
      if (e.target.closest('[data-persist]')) { const ok = await Berkas.mintaPermanen(); toast(ok ? 'Penyimpanan permanen aktif.' : 'Browser belum mengizinkan. Pasang Moelyana Music Editing sebagai aplikasi (PWA) lalu coba lagi.', ok ? 'ok' : 'bad'); penyimpanan(); return; }
      const bs = e.target.closest('[data-bersih]'); if (bs) return bersihkan(bs);
      if (e.target.closest('[data-salindiag]')) { const t = $$('[data-diag] dt', isi).map((dt, i) => dt.textContent + ': ' + $$('[data-diag] dd', isi)[i].textContent).join('\n'); try { await navigator.clipboard.writeText(t); toast('Diagnostik disalin.', 'ok'); } catch (er) { } }
    };
    isi.onchange = e => { if (e.target.matches('[data-filepaket]')) { const F = [...e.target.files]; e.target.value = ''; pasangPaket(F); return; } const sk = e.target.dataset.sk; if (sk) { terapkan({ [sk]: e.target.checked }); if (sk === 'swap') gambar(); } };
    isi.oninput = e => { const sl = e.target.dataset.sl; if (sl) { $(`[data-o="${sl}"]`, isi).textContent = e.target.value; terapkan({ [sl]: +e.target.value }); } };

    async function tesSisi(sisi) {
      const E = await Pemain.siapkan(), c = E.ctx, t = c.currentTime + 0.05;
      if (sisi === 'ear') for (let i = 0; i < 4; i++) E.shot(E.clicks[i ? 'lo' : 'hi'], t + i * 0.4, E.clickBus);
      else { const o = c.createOscillator(), g = c.createGain(); o.frequency.value = 440; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.4, t + 0.05); g.gain.linearRampToValueAtTime(0, t + 1.2); o.connect(g); g.connect(E.pa); o.start(t); o.stop(t + 1.3); }
      toast(sisi === 'ear' ? 'Click di sisi in-ear (' + (Setelan.mode === 'split' ? (Setelan.swap ? 'kanan' : 'kiri') : 'dua telinga') + ').' : 'Nada di sisi PA (' + (Setelan.mode === 'split' ? (Setelan.swap ? 'kiri' : 'kanan') : 'dua telinga') + ').');
    }
    async function contoh() {
      const E = await Pemain.siapkan(); await Pemain.muatAba(); const c = E.ctx, t0 = c.currentTime + 0.1, beat = 0.5;
      for (let i = 0; i < 4; i++) { E.shot(E.clicks[i ? 'lo' : 'hi'], t0 + i * beat, E.clickBus); E.cue('c' + (i + 1), t0 + i * beat); }
      for (let i = 0; i < 4; i++) E.shot(E.clicks[i ? 'lo' : 'hi'], t0 + (4 + i) * beat, E.clickBus);
      E.cue('chorus', t0 + 4 * beat);
    }
    function tangkapPedal(aksi) {
      const d = dialog({ judul: 'Tekan tombol atau injak pedal', lebar: 420, isi: `<p>Untuk: <b>${esc(AKSI_PEDAL.find(a => a[0] === aksi)[1])}</b></p><p class="mut kecil">Tekan Esc untuk batal. Tombol yang sama dilepas dari aksi lain.</p><p class="num" data-k style="font-size:28px;text-align:center;margin:16px 0">…</p>` });
      const h = e => {
        if (e.key === 'Escape') return; e.preventDefault(); e.stopPropagation();
        const k = e.key.toLowerCase(), P = Setelan.pedal; Object.keys(P).forEach(a => (P[a] = (P[a] || []).filter(x => x !== k))); P[aksi] = [k];
        simpanSetelan({ pedal: P }); d.el.querySelector('[data-k]').textContent = namaTombol(k);
        setTimeout(() => { d.tutup(); gambar(); }, 400); document.removeEventListener('keydown', h, true);
      };
      document.addEventListener('keydown', h, true);
      const lama = d.tutup; d.tutup = v => { document.removeEventListener('keydown', h, true); lama(v); };
    }
    async function penyimpanan() {
      const el = $('[data-simpan]', isi); if (!el) return;
      const k = await Berkas.kuota(), F = await Berkas.daftar(), totalAudio = F.reduce((a, f) => a + f.size, 0);
      const pakai = hashAcaraMendatang(), tidak = F.filter(f => !pakai.has(f.hash));
      el.innerHTML = `<div class="ringkas" style="margin:8px 0 12px"><div><span class="label">Terpakai</span><b>${ukuran(k.pakai)}</b></div><div><span class="label">Batas browser</span><b>${k.batas ? ukuran(k.batas) : '–'}</b></div><div><span class="label">Audio</span><b>${F.length} file</b><small class="mut">${ukuran(totalAudio)} · ${Berkas.jenis()}</small></div></div>
        ${baris('Penyimpanan permanen', k.permanen ? '<span class="ok">Aktif</span> — browser tidak akan menghapus audio saat ruang penuh.' : 'Belum aktif — browser bisa menghapus audio saat ruang hampir penuh.', k.permanen ? '<span class="chip ok">Aktif</span>' : `<button class="btn kecil" data-persist>Aktifkan</button>`)}
        ${baris('Bersihkan audio', tidak.length ? tidak.length + ' file (' + ukuran(tidak.reduce((a, f) => a + f.size, 0)) + ') tidak dipakai acara mendatang. Masih bisa diunduh lagi dari tim.' : 'Semua audio dipakai acara mendatang.', `<button class="btn kecil" data-bersih ${tidak.length && !DEMO ? '' : 'disabled'}>${ic('trash-2', 'sm')} Bersihkan</button>`)}`;
    }
    function hashAcaraMendatang() {
      const kini = Date.now() - 6 * 3600e3, set = new Set();
      for (const ev of acaraSemua().filter(e => !e.starts_at || Date.parse(e.starts_at) >= kini)) for (const x of setlist(ev.id)) { const n = nadaAudio(lagu(x.song_id), x.transpose); for (const t of trackLagu(x.song_id)) { set.add(t.file_hash); if (n) set.add(namaNada(t.file_hash, n)); } }
      for (const t of DB.semua('song_tracks')) if (!t.uploaded) set.add(t.file_hash);       // belum terunggah: jangan dihapus
      return set;
    }
    async function bersihkan(btn) {
      const pakai = hashAcaraMendatang(), F = (await Berkas.daftar()).filter(f => !pakai.has(f.hash));
      if (!(await konfirmasi('Hapus ' + F.length + ' file audio dari perangkat ini? File tetap ada di penyimpanan tim dan bisa diunduh lagi.', { ok: 'Bersihkan' }))) return;
      await sibuk(btn, async () => { for (const f of F) await Berkas.hapus(f.hash); });
      toast(F.length + ' file dihapus dari perangkat.', 'ok'); penyimpanan();
    }
    function pasangAi() {
      const el = $('[data-ai]', isi); if (!el || !window.AiSetup) return;
      window.AiSetup.pasang(el, {
        api: (aksi, data) => gas(aksi, data, { batasMs: aksi === 'ai.uji' || aksi === 'ai.model' ? 90000 : 45000 }),
        toast: (m, j) => toast(m, j === 'ok' ? 'ok' : j === 'bad' ? 'bad' : ''),
        ikon: n => ic({ naik: 'arrow-up', turun: 'arrow-down', uji: 'zap', ubah: 'pencil', hapus: 'trash-2', tambah: 'plus', muat: 'refresh-cw', tautan: 'external-link', info: 'info' }[n] || 'info', 'sm')
      });
    }
    async function keluar() {
      const n = DB.jumlahAntre();
      if (n && navigator.onLine) await Sinkron.jalan();
      const sisa = DB.jumlahAntre();
      if (!(await konfirmasi((sisa ? '<b>' + sisa + ' perubahan belum terkirim</b> dan akan hilang. ' : '') + 'Keluar dari Moelyana Music Editing di perangkat ini? Data tim di perangkat ini dihapus; audio tetap tersimpan.', { bahaya: !!sisa, ok: 'Keluar' }))) return;
      Pemain.stop(); await Cloud.keluar(); await DB.kosongkan(); Sesi.hapus(); pergi('/masuk', true);
    }
    function diag() {
      const el = $('[data-diag]', isi); if (!el) return;
      const E = Pemain.E, c = Pemain.ctx, u = navigator.userAgent, s = Sinkron.status;
      const dev = (u.match(/Android [\d.]+; ([^;)]+)/) || [])[1] ? 'Android · ' + u.match(/Android [\d.]+; ([^;)]+)/)[1].trim() : /iPhone|iPad/.test(u) ? 'iOS' : /Windows/.test(u) ? 'Windows' : /Mac OS/.test(u) ? 'Mac' : 'Lainnya';
      const rows = [['Versi aplikasi', VERSI + (statusApi.versi ? ' · server ' + statusApi.versi : '')], ['Mode', DEMO ? 'Demo (tanpa server)' : 'Tersambung Supabase + Apps Script'], ['Perangkat', dev + (navigator.deviceMemory ? ' · RAM ±' + navigator.deviceMemory + ' GB' : '')],
        ['Audio', c ? c.state + ' · ' + c.sampleRate + ' Hz' : 'belum dibuka'], ['Latensi output', c ? Math.round(((c.baseLatency || 0) + (c.outputLatency || 0)) * 1000) + ' ms' : '–'], ['Penjadwal', E ? E.timerKind : '–'],
        ['Jadwal telat', E ? String(E.late) : '–'], ['Jeda timer terbesar', E ? Math.round(E.maxGap * 1000) + ' ms' : '–'], ['Memori audio lagu', E && E.song ? E.memMB().toFixed(0) + ' MB' + (pakaiMono() ? ' (mono)' : '') : '–'],
        ['Layar tetap menyala', Pemain.wakeStatus || ('wakeLock' in navigator ? 'siap' : 'tidak didukung')], ['Sinkron', DEMO ? '–' : (s.online ? 'online' : 'offline') + ' · antre ' + s.antre + (s.galat ? ' · ' + s.galat : '') + (statusApi.lastMs ? ' · server ' + statusApi.lastMs + ' ms' : '')],
        ['Penyimpanan audio', Berkas.jenis()], ['Service Worker', navigator.serviceWorker && navigator.serviceWorker.controller ? 'aktif' : 'belum aktif']];
      el.innerHTML = rows.map(([k, v]) => `<dt class="mut">${esc(k)}</dt><dd style="margin:0">${esc(v)}</dd>`).join('');
    }
    gambar(); muatPaket().then(p => { if (p && !ctx.basi()) gambarPaket(); });
    const t = setInterval(diag, 2000); ctx.saatLepas(() => clearInterval(t));
  }
};
