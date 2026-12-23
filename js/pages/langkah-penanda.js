/* Langkah 3 — Penanda Bagian: putar lagu lalu tekan M saat tiap bagian mulai (nama diambil berurutan dari chart),
   geser segitiga di garis waktu (menempel ke bar), tabel bagian (mulai, bar, panjang, nama, catatan), urungkan/ulangi.
   Ikuti chart = penanda dibuat dari baris bar chart. Gunting = pisah satu bagian jadi dua. Panjang bisa diperbesar
   melewati bagian berikutnya (bagian sesudahnya terpakai/terpotong). */
import { DB } from '../core/db.js';
import { Pemain } from '../core/pemain.js';
import { setSections } from '../core/engine.js';
import { garisWaktu } from '../core/garis.js';
import { bersihBagian, nomorBar, warnaBagian } from '../core/peta.js';
import { fmtPersepuluh } from '../core/transport.js';
import { esc, debounce, bus, $, $$ } from '../core/util.js';
import { ic } from '../core/ikon.js';
import { toast, konfirmasi, tanya } from '../core/ui.js';
import { petaDariChart } from '../core/samakan.js';
import { warisiBagian } from '../core/mix.js';

export const LangkahPenanda = {
  render(S) {
    const { id, isi, E, bisa } = S, so = S.song;
    if (!so) { isi.innerHTML = `<div class="info warn">${ic('cloud-off')}<div>${esc(S.galat || 'Lagu belum termuat.')}</div></div>`; return; }
    const namaChart = () => { const t = S.lagu().chart || ''; return t.trim() ? window.mmeParseChart(t).blocks.map(b => b.name).filter(n => n !== 'Lagu') : []; };
    let rekam = false, undo = [], redo = [];
    isi.innerHTML = `<div class="info kecil-info">${ic('info')}<div>Cara tercepat: tekan <b>Ikuti chart</b> bila chart sudah ditulis dengan baris bar (<code>| F | Dm | % |</code>). Atur dengan tangan: ketik <b>Panjang</b> (bar) di tabel, tombol ${ic('scissors', 'sm')} untuk memisah bagian, ${ic('x', 'sm')} untuk menggabung, atau putar lagu lalu tekan <b>M</b> saat bagian baru mulai. Seret segitiga di garis waktu untuk menggeser awal bagian. <span class="mut">Ctrl + gulir = perbesar.</span></div></div>
      <section class="panel">
        <div class="alat-chart">
          <button class="btn sorot" data-rekam>${ic('circle-dot')} Rekam penanda dari awal</button>
          <button class="btn" data-tambah title="Tandai awal bagian baru di posisi playhead (M)">${ic('flag')} Tambah di playhead (M)</button>
          <span class="btn-grup"><button class="btn kecil" data-undo disabled title="Urungkan">${ic('undo-2', 'sm')} Urungkan</button><button class="btn kecil" data-redo disabled title="Ulangi">${ic('redo-2', 'sm')} Ulangi</button></span>
          <span class="btn-grup"><button class="btn kecil kotak" data-z="1.25" aria-label="Perkecil">${ic('zoom-out', 'sm')}</button><button class="btn kecil kotak" data-z="0.8" aria-label="Perbesar">${ic('zoom-in', 'sm')}</button></span>
          <span class="spasi"></span>
          <button class="btn kecil sorot" data-ikutchart title="Urutan dan panjang tiap bagian diambil dari baris bar di chart">${ic('flag', 'sm')} Ikuti chart</button>
          <button class="btn kecil" data-darichart title="Beri nama bagian sesuai urutan di chart">${ic('list-music', 'sm')} Nama dari chart</button>
          <button class="btn kecil bahaya-teks" data-hapussemua>${ic('trash-2', 'sm')} Hapus semua</button></div>
        <div class="gw-wadah" data-gw></div>
        <p class="mut kecil" data-info style="margin:8px 0 0"></p></section>
      <section class="panel"><div class="panel-kepala"><h3>Bagian <span class="hitung" data-n></span></h3></div>
        <div class="tabel-gulir"><table class="tabel tabel-bagian"><thead><tr><th style="width:34px">#</th><th class="sembunyi-hp">Mulai</th><th>Bar</th><th style="width:96px">Panjang</th><th>Nama</th><th class="sembunyi-hp">Catatan</th><th class="aksi-sel"></th></tr></thead><tbody data-rows></tbody></table></div></section>`;
    const g = garisWaktu($('[data-gw]', isi), {
      bisa,
      onUbah: L => terapkan(L.map(bersihBagian), 'Penanda dipindah.'),
      onPilih: k => { pilihBaris(k); if (!E.playing) E.jumpTo(E.song.sections[k].start); },
      onCari: b => { E.jumpTo(b); },
      onGantiNama: k => gantiNama(k)
    });
    const pk = S.puncak();
    function gambar() {
      const s = E.song; g.set(s, pk && pk.data, pk && pk.dur);
      $('[data-n]', isi).textContent = s.sections.length;
      $('[data-rows]', isi).innerHTML = s.sections.map((x, k) => `<tr data-k="${k}"><td><span class="titik-bag" style="--c:${warnaBagian(x.name)}"></span>${k + 1}</td>
        <td class="num sembunyi-hp">${fmtPersepuluh(Math.max(0, s.barT[x.start]))}</td><td class="num">bar ${nomorBar(x.start, s.pre)}</td>
        <td><input class="in num" type="number" min="1" max="999" value="${x.bars}" data-bars="${k}" ${k === s.sections.length - 1 || !bisa ? 'disabled' : ''} aria-label="Panjang ${esc(x.name)} (bar)"></td>
        <td><input class="in" value="${esc(x.name)}" maxlength="40" data-nama="${k}" ${bisa ? '' : 'disabled'} aria-label="Nama bagian ${k + 1}"></td>
        <td class="sembunyi-hp"><input class="in" value="${esc(x.note || '')}" maxlength="120" data-catatan="${k}" placeholder="mis. drum masuk" ${bisa ? '' : 'disabled'} aria-label="Catatan ${esc(x.name)}"></td>
        <td class="aksi-sel"><button class="btn hantu kotak" data-lompat="${k}" aria-label="Lompat ke ${esc(x.name)}" title="Lompat ke sini">${ic('play', 'sm')}</button>${x.bars > 1 && bisa ? `<button class="btn hantu kotak" data-pisah="${k}" aria-label="Pisah ${esc(x.name)} jadi dua" title="Pisah jadi dua bagian">${ic('scissors', 'sm')}</button>` : ''}${k > 0 && bisa ? `<button class="btn hantu kotak" data-gabung="${k}" aria-label="Hapus penanda ${esc(x.name)}" title="Hapus penanda (gabung ke bagian sebelumnya)">${ic('x', 'sm')}</button>` : ''}</td></tr>`).join('');
      $('[data-undo]', isi).disabled = !undo.length; $('[data-redo]', isi).disabled = !redo.length;
      const nc = namaChart(); $('[data-info]', isi).textContent = (nc.length ? 'Urutan nama dari chart: ' + nc.join(' → ') + '.' : 'Chart belum punya nama bagian — tombol M memberi nama "Bagian N". Isi chart di langkah 2 agar nama otomatis.') + ' Total ' + s.total + ' bar.';
      $('[data-rekam]', isi).innerHTML = rekam ? ic('square') + ' Selesai merekam' : ic('circle-dot') + ' Rekam penanda dari awal';
      $('[data-rekam]', isi).classList.toggle('rekam', rekam);
    }
    function pilihBaris(k) { $$('[data-rows] tr', isi).forEach(tr => tr.classList.toggle('pilih', +tr.dataset.k === k)); g.pilih(k); }
    const simpanDB = debounce(async L => { await DB.simpan('songs', { id, sections: L }); S.catatSig(); }, 300);
    function terapkan(L, pesan, tanpaUndo) {
      if (!tanpaUndo) { undo.push(E.song.sections.map(bersihBagian)); if (undo.length > 60) undo.shift(); redo = []; }
      setSections(E.song, L); simpanDB(E.song.sections.map(bersihBagian)); bus.emit('peta', id); gambar(); if (pesan) S.pesan(pesan);
    }
    S.saatPeta = () => gambar();
    S.saatData = () => 'tahan';
    S.frame = i => { g.playhead(i.t); const k = i.nowI >= 0 ? i.nowI : i.curI; if (k !== S._kini) { S._kini = k; $$('[data-rows] tr', isi).forEach(tr => tr.classList.toggle('kini', +tr.dataset.k === k)); } if (rekam && !i.playing && !Pemain.memuat) { rekam = false; gambar(); S.pesan('Rekam penanda selesai. Periksa nama dan posisi tiap bagian.'); } };
    function tambahDiPlayhead() {
      if (!bisa) return;
      const s = E.song, p = E.pos();
      let b = E.playing && p && p.kind === 'song' ? (p.f < 0.5 ? p.bar : p.bar + 1) : E.cursor;
      if (b <= 0 || b >= s.total) return S.pesan('Penanda tidak bisa di awal atau akhir lagu.');
      if (s.starts.has(b)) return S.pesan('Sudah ada penanda di bar ' + nomorBar(b, s.pre) + '.');
      const nc = namaChart(), L = [];
      s.sections.forEach((x, k) => {
        if (b > x.start && b < x.end) {
          L.push(Object.assign(bersihBagian(x), { bars: b - x.start }));
          const idx = k + 1, dipakai = new Set(s.sections.map(y => y.name));
          const nama = rekam ? (nc[idx] || 'Bagian ' + (idx + 1)) : (nc[idx] && !dipakai.has(nc[idx]) ? nc[idx] : 'Bagian ' + (idx + 1));
          L.push(Object.assign({ name: nama, bars: x.end - b, note: '' }, x.oto ? { oto: x.oto } : {}, x.pola ? { pola: x.pola } : {}));       // otomasi track berlanjut di potongan baru
        } else L.push(bersihBagian(x));
      });
      terapkan(L, 'Bagian "' + L[s.sections.findIndex(x => b > x.start && b < x.end) + 1].name + '" mulai di bar ' + nomorBar(b, s.pre) + '.');
    }
    S.tandai = tambahDiPlayhead;
    /** Panjang bagian k jadi nb bar. Lebih pendek → bagian berikutnya mulai lebih awal. Lebih panjang → bar diambil dari
     *  bagian-bagian sesudahnya (yang habis terpakai ikut terhapus). Bagian terakhir selalu menyisakan ≥ 1 bar. */
    function ubahPanjang(L, k, nb) {
      const total = L.reduce((a, x) => a + x.bars, 0), awal = L.slice(0, k).reduce((a, x) => a + x.bars, 0);
      nb = Math.max(1, Math.min(nb, total - awal - (k < L.length - 1 ? 1 : 0)));
      if (k === L.length - 1 || nb === L[k].bars) return null;
      const d = nb - L[k].bars;
      if (d < 0) { L[k].bars = nb; L[k + 1].bars -= d; return { L, pesan: L[k].name + ' jadi ' + nb + ' bar.' }; }
      let sisa = d, j = k + 1; const hilang = [];
      while (sisa > 0 && j < L.length) {
        if (L[j].bars > sisa) { L[j].bars -= sisa; sisa = 0; }
        else { sisa -= L[j].bars; hilang.push(L[j].name); L.splice(j, 1); }
      }
      L[k].bars = nb;
      return { L, pesan: L[k].name + ' jadi ' + nb + ' bar' + (hilang.length ? '; ' + hilang.length + ' bagian sesudahnya tergabung (' + hilang.join(', ') + ').' : '.') };
    }
    async function pisah(k) {
      const x = E.song.sections[k]; if (!x || x.bars < 2) return;
      const v = await tanya({ judul: 'Pisah "' + x.name + '"', label: 'Panjang bagian pertama (1–' + (x.bars - 1) + ' bar)', nilai: String(Math.floor(x.bars / 2)), tipe: 'number', min: 1, max: x.bars - 1, ok: 'Pisah',
        bantuan: x.name + ' sekarang ' + x.bars + ' bar, mulai bar ' + nomorBar(x.start, E.song.pre) + '. Sisanya menjadi bagian baru; namanya bisa diganti di tabel.' });
      if (v == null) return;
      const a = Math.round(+v); if (!(a >= 1 && a < x.bars)) return toast('Isi angka 1 sampai ' + (x.bars - 1) + '.', 'bad');
      const L = E.song.sections.map(bersihBagian), nc = namaChart(), dipakai = new Set(L.map(y => y.name));
      const nama = nc[k + 1] && !dipakai.has(nc[k + 1]) ? nc[k + 1] : 'Bagian ' + (k + 2);
      L.splice(k, 1, Object.assign(bersihBagian(x), { bars: a }), Object.assign({ name: nama, bars: x.bars - a, note: '' }, x.oto ? { oto: x.oto } : {}, x.pola ? { pola: x.pola } : {}));
      terapkan(L, x.name + ' dipisah: ' + a + ' + ' + (x.bars - a) + ' bar. Bagian baru "' + nama + '" mulai bar ' + nomorBar(x.start + a, E.song.pre) + '.');
      pilihBaris(k + 1);
    }
    async function ikutiChart() {
      const s = E.song, r = petaDariChart(S.lagu().chart || '', s.total, s.pre || 0);
      if (!r.bagian.length && !r.kurang.length) return toast('Chart masih kosong. Isi di langkah Chord & Lirik.', 'bad');
      if (r.kurang.length) return toast('Bagian ' + r.kurang.join(', ') + ' belum punya baris bar (| F | Dm |), jadi panjangnya belum bisa dihitung.', 'bad');
      if (s.sections.length > 1 && !(await konfirmasi('Ganti ' + s.sections.length + ' penanda sekarang dengan ' + r.bagian.length + ' bagian dari chart?' + (r.catatan ? ' ' + r.catatan : '') + ' Bisa diurungkan.', { ok: 'Ikuti chart' }))) return;
      terapkan(warisiBagian(r.bagian, s.sections.map(bersihBagian)), 'Penanda mengikuti chart: ' + r.bagian.length + ' bagian.' + (r.catatan ? ' ' + r.catatan : ''));
    }
    async function gantiNama(k) { const x = E.song.sections[k], n = await tanya({ judul: 'Ganti nama bagian', label: 'Nama bagian', nilai: x.name }); if (n && n.trim()) { const L = E.song.sections.map(bersihBagian); L[k].name = n.trim().slice(0, 40); terapkan(L, 'Nama diganti.'); } }
    isi.addEventListener('click', async e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.matches('[data-rekam]')) {
        if (rekam) { rekam = false; Pemain.stop(); gambar(); return; }
        if (E.song.sections.length > 1 && !(await konfirmasi('Rekam ulang semua penanda? Penanda lama diganti (bisa diurungkan).', { ok: 'Mulai rekam' }))) return;
        const nc = namaChart(); terapkan([{ name: nc[0] || 'Intro', bars: E.song.total, note: '' }], '', false);
        Pemain.stop(); E.jumpTo(0); await Pemain.main(); rekam = true; gambar(); S.pesan('Merekam… tekan M (atau tombol Tambah di playhead) tepat saat bagian berikutnya mulai.'); return;
      }
      if (b.matches('[data-tambah]')) return tambahDiPlayhead();
      if (b.matches('[data-undo]') && undo.length) { redo.push(E.song.sections.map(bersihBagian)); terapkan(undo.pop(), 'Diurungkan.', true); return; }
      if (b.matches('[data-redo]') && redo.length) { undo.push(E.song.sections.map(bersihBagian)); terapkan(redo.pop(), 'Diulangi.', true); return; }
      if (b.matches('[data-z]')) return g.zoom(+b.dataset.z);
      if (b.matches('[data-ikutchart]')) return ikutiChart();
      if (b.matches('[data-pisah]')) return pisah(+b.dataset.pisah);
      if (b.matches('[data-darichart]')) { const nc = namaChart(); if (!nc.length) return toast('Chart belum punya nama bagian. Isi di langkah 2.', 'bad'); const L = E.song.sections.map(bersihBagian); L.forEach((x, k) => { if (nc[k]) x.name = nc[k]; }); terapkan(L, Math.min(nc.length, L.length) + ' bagian dinamai sesuai chart.'); return; }
      if (b.matches('[data-hapussemua]')) { if (!(await konfirmasi('Hapus semua penanda? Lagu jadi satu bagian (bisa diurungkan).', { bahaya: true, ok: 'Hapus semua' }))) return; terapkan([{ name: namaChart()[0] || 'Lagu', bars: E.song.total, note: '' }], 'Semua penanda dihapus.'); return; }
      if (b.matches('[data-lompat]')) { const k = +b.dataset.lompat; E.jumpTo(E.song.sections[k].start); pilihBaris(k); return; }
      if (b.matches('[data-gabung]')) { const k = +b.dataset.gabung, L = E.song.sections.map(bersihBagian); L[k - 1].bars += L[k].bars; L.splice(k, 1); terapkan(L, 'Penanda dihapus.'); return; }
    });
    const tb = $('[data-rows]', isi);
    tb.addEventListener('change', e => {
      const t = e.target, L = E.song.sections.map(bersihBagian);
      if (t.dataset.nama != null) { const k = +t.dataset.nama; if (!t.value.trim()) { t.value = L[k].name; return; } L[k].name = t.value.trim().slice(0, 40); return terapkan(L); }
      if (t.dataset.catatan != null) { L[+t.dataset.catatan].note = t.value.slice(0, 120); return terapkan(L); }
      if (t.dataset.bars != null) {
        const k = +t.dataset.bars, r = ubahPanjang(L, k, Math.round(+t.value || 1));
        if (!r) { t.value = L[k].bars; return toast('Panjang tidak bisa diubah ke ' + t.value + ' bar.', 'bad'); }
        return terapkan(r.L, r.pesan);
      }
    });
    tb.addEventListener('focusin', e => { const tr = e.target.closest('tr[data-k]'); if (tr) pilihBaris(+tr.dataset.k); });
    gambar();
    return () => g.lepas();
  }
};
