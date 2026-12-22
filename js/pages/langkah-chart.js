/* Langkah 2 — Chord & Lirik: editor + pratinjau panggung, Cari di Google, Tempel & rapikan, Rapikan dengan AI,
   Deteksi chord dari audio (per bar), Buat bagian dari baris terpilih. */
import { Sesi, DEMO } from '../core/sesi.js';
import { DB } from '../core/db.js';
import { gas } from '../core/api.js';
import { mixdown, setSections } from '../core/engine.js';
import { bersihBagian, nomorBar } from '../core/peta.js';
import { ringkasDeteksi, periksaHasilAI, petaDariChart, barVokal } from '../core/samakan.js';
import { Setelan, simpanSetelan } from '../core/setelan.js';
import { ChartView, kerangka } from '../core/chartview.js';
import { rapikanTempelan } from '../core/tempel.js';
import { esc, uuid, debounce, bus, $, $$ } from '../core/util.js';
import { ic } from '../core/ikon.js';
import { toast, sibuk as sibukUi, konfirmasi, dialog, tanya, adaDialog } from '../core/ui.js';
import { pref } from './bersama.js';
import { nadaLagu, teksGeser } from '../core/nada.js';
import { warisiBagian } from '../core/mix.js';

export const LangkahChart = {
  render(S) {
    const { id, isi, bisa, E } = S, s = S.lagu(), p = pref(id) || {}, view = p.view || Setelan.tampil || 'semua', fs = +p.font || Setelan.fs;
    const tp0 = +p.transpose || 0, capo = +p.capo || 0;
    isi.innerHTML = `${bisa ? `<div class="info kecil-info">${ic('info')}<div>Tulis nama bagian di kurung siku: <code>[Intro]</code>, <code>[Verse 1]</code>, <code>[Chorus]</code>. Chord di baris atas lirik (seperti situs chord) atau di dalam lirik: <code>[G]kata</code>. Baris bar: <code>| D | % | Bm A |</code>.</div></div>
      <div class="alat-chart">
        <a class="btn" data-google href="https://www.google.com/search?q=${encodeURIComponent([s.title, s.artist, 'chord'].filter(Boolean).join(' '))}" target="_blank" rel="noopener">${ic('search')} Cari di Google</a>
        <button class="btn sorot" data-tempel>${ic('clipboard-paste')} Tempel & rapikan</button>
        <button class="btn" data-aibtn title="AI menyamakan chord & lirik tempelan dengan lagu: urutan bagian, panjang tiap bagian, dan chord per bar">${ic('wand-sparkles')} Samakan dengan AI</button>
        <button class="btn" data-deteksi>${ic('audio-waveform')} Deteksi chord dari audio</button>
        <button class="btn" data-bagian title="Pilih baris di editor, lalu tekan tombol ini">${ic('list-plus')} Buat bagian</button>
        <button class="btn" data-petachart title="Penanda bagian lagu dibuat ulang dari chart: urutan dan panjang tiap bagian = jumlah kotak di baris bar">${ic('flag')} Penanda ikut chart</button>
        <button class="btn hantu" data-kerangka>${ic('layout-template')} Kerangka dari peta</button></div>` : ''}
      <div class="${bisa ? 'grid-chart' : ''}">
        ${bisa ? `<section class="panel tulis"><div class="panel-kepala"><h3>Tulis</h3><small class="mut" data-simpaninfo>Tersimpan otomatis</small></div>
          <textarea class="in" data-teks spellcheck="false" aria-label="Teks chord dan lirik">${esc(s.chart || '')}</textarea>
          <p class="mut kecil" data-cinfo style="margin:8px 0 0"></p></section>` : ''}
        <section class="panel pratinjau"><div class="panel-kepala"><h3>Tampilan di panggung</h3></div>
          <div class="chart-alat">
            <span class="tp" role="group" aria-label="Transpose pribadi"><button class="btn kotak kecil" data-tp="-1" aria-label="Turunkan setengah nada">${ic('minus', 'sm')}</button><output class="num" data-key></output><button class="btn kotak kecil" data-tp="1" aria-label="Naikkan setengah nada">${ic('plus', 'sm')}</button></span>
            <label class="f" style="display:flex;align-items:center;gap:6px">Capo <select class="in" data-capo style="width:72px;min-height:36px;padding:4px 26px 4px 10px">${[0, 1, 2, 3, 4, 5, 6, 7].map(n => `<option ${n === capo ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
            <span class="seg" role="group" aria-label="Tampilan">${[['semua', 'Semua'], ['chord', 'Chord saja'], ['lirik', 'Lirik saja']].map(([k, t]) => `<button data-view="${k}" aria-pressed="${k === view}">${t}</button>`).join('')}</span>
            <button class="btn kecil tg-btn" data-lampu aria-pressed="${Setelan.lampuChord !== false}" title="Chord yang sedang berbunyi menyala">Chord light</button>
            <span class="tp" role="group" aria-label="Ukuran huruf"><button class="btn kotak kecil" data-fs="-2" aria-label="Perkecil huruf">A−</button><button class="btn kotak kecil" data-fs="2" aria-label="Perbesar huruf">A+</button></span></div>
          <div class="chart" data-chart></div>
          <p class="mut kecil" style="margin:8px 0 0">Transpose, capo, tampilan, dan ukuran huruf ini pribadi untuk Anda. Transpose di sini hanya mengubah chord di layar Anda (audio tidak ikut). Untuk mengubah nada lagu (audio + chord untuk seluruh tim), pakai <b>Nada lagu</b> di langkah Lagu &amp; Track.${nadaLagu(s) ? ' Nada lagu sekarang: ' + teksGeser(nadaLagu(s)) + '.' : ''}</p></section></div>`;
    const sibuk = async (b, fn, teks) => { kerja++; try { return await sibukUi(b, fn, teks); } finally { kerja--; } };
    const cv = new ChartView($('[data-chart]', isi)); cv.lampu = Setelan.lampuChord !== false;
    const ta = $('[data-teks]', isi);
    const secs = () => (S.song ? S.song.sections : (S.lagu().sections || []));
    const P = () => pref(id) || {};
    const nl = () => nadaLagu(S.lagu());                                 // nada lagu (audio + chord, langkah 1)
    const kunciTeks = n => { const k = S.lagu().song_key, t = nl() + n; return k ? window.mmeTpKey(k, t) : (t > 0 ? '+' + t : t || '±0'); };
    $('[data-key]', isi).textContent = kunciTeks(tp0);
    function setC(teks) {
      cv.set({ teks, sections: secs(), ketuk: S.song && S.song.ketukBar, beats: S.song && S.song.beats, tp: nl() + (+P().transpose || 0), capo: +P().capo || 0, view: P().view || view, fs: +P().font || fs, kosong: bisa ? 'Tempel chord & lirik di kolom Tulis, atau pakai Tempel & rapikan.' : 'MD atau Admin belum menambahkan chart.' });
      const ci = $('[data-cinfo]', isi); if (ci) ci.textContent = cv.chart ? (cv.sinkron ? cv.cocok + ' dari ' + secs().length + ' bagian punya chord dan ikut lagu.' : 'Nama bagian belum cocok dengan peta lagu (langkah 3).') + (cv.chart.key ? ' Kunci: ' + cv.chart.key + '.' : '') + (bisa && bedaDenganChart(teks) ? ' Panjang bagian di chart beda dengan penanda lagu: tekan "Penanda ikut chart".' : '') : '';
    }
    function bedaDenganChart(teks) {             // chart sudah lengkap dengan baris bar, tetapi penanda lagu belum sama
      const so = S.song; if (!so || !so.total) return false;
      const r = petaDariChart(teks, so.total, so.pre || 0); if (!r.bagian.length || r.kurang.length) return false;
      const a = r.bagian.map(x => x.name + ':' + x.bars).join('|'), b = so.sections.filter(x => x.name !== 'Sisa').map(x => x.name + ':' + x.bars).join('|');
      return a !== b;
    }
    setC(s.chart || '');
    S.frame = i => cv.update(i);
    S.saatPeta = () => setC(ta ? ta.value : S.lagu().chart);
    let kotor = false;                         // ada ketikan yang belum tersimpan (hanya ini yang boleh disimpan otomatis)
    const simpan = async () => { if (!ta) return; kotor = false; const ch = window.mmeParseChart(ta.value), upd = { id, chart: ta.value }; if (ch.key && !S.lagu().song_key) upd.song_key = ch.key; await DB.simpan('songs', upd); S.catatSig(); S.kepala(); const si = $('[data-simpaninfo]', isi); if (si) si.textContent = 'Tersimpan ' + new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }); };
    const simpanNanti = debounce(() => { if (kotor) simpan(); }, 1200);
    if (ta) {
      let t = 0; ta.oninput = () => { kotor = true; const si = $('[data-simpaninfo]', isi); if (si) si.textContent = 'Mengetik…'; clearTimeout(t); t = setTimeout(() => setC(ta.value), 250); simpanNanti(); };
      ta.onblur = () => { if (kotor) simpan(); };
    }
    let kerja = 0;                             // AI / deteksi sedang jalan: halaman jangan digambar ulang, supaya hasilnya masuk ke editor yang tampil
    S.saatData = () => { if (kerja || adaDialog() || (ta && document.activeElement === ta)) return 'tahan'; };
    const ganti = async (teksBaru, judul) => {
      const lama = ta.value;
      if (lama.trim() && lama.trim() !== teksBaru.trim()) { const ok = await konfirmasi('Ganti isi editor dengan ' + (judul || 'teks baru') + '? Teks lama bisa dikembalikan lewat tombol "Kembalikan" setelahnya.', { ok: 'Ganti' }); if (!ok) return false; }
      ta.value = teksBaru; setC(teksBaru); await simpan();
      if (lama.trim()) toastKembali(lama);
      return true;
    };
    function toastKembali(lama, petaLama) {     // bilah urungkan di atas editor (tidak menghalangi layar seperti dialog)
      const tua = $('.kembali-bar', isi); if (tua) tua.remove();
      const bar = document.createElement('div'); bar.className = 'kembali-bar'; bar.setAttribute('role', 'status');
      bar.innerHTML = '<span>' + (petaLama ? 'Chart dan penanda bagian diganti.' : 'Chart diganti.') + ' Periksa pratinjau di sebelah.</span><button class="btn kecil" data-k>' + ic('undo-2', 'sm') + ' Kembalikan teks lama</button><button class="btn hantu kotak kecil" data-x aria-label="Tutup">' + ic('x', 'sm') + '</button>';
      ta.before(bar);
      bar.querySelector('[data-k]').onclick = async () => {
        if (petaLama) await pakaiPeta(petaLama);
        ta.value = lama; setC(lama); await simpan(); bar.remove(); toast(petaLama ? 'Chart dan penanda bagian lama dikembalikan.' : 'Teks lama dikembalikan.');
      };
      bar.querySelector('[data-x]').onclick = () => bar.remove();
    }

    isi.addEventListener('click', async e => {
      if (e.target.closest('[data-google]')) { toast('Salin chord & lirik dari hasil pencarian, lalu tekan "Tempel & rapikan".'); return; }   // tautan biasa: dibuka browser di tab baru
      const b = e.target.closest('button'); if (!b) return;
      if (b.matches('[data-tempel]')) return dialogTempel();
      if (b.matches('[data-aibtn]')) return rapikanAI(b);
      if (b.matches('[data-deteksi]')) return deteksiChord(b);
      if (b.matches('[data-bagian]')) return buatBagian();
      if (b.matches('[data-petachart]')) return penandaDariChart();
      if (b.matches('[data-kerangka]')) { if (ta.value.trim() && !(await konfirmasi('Ganti isi editor dengan kerangka dari peta lagu?', { ok: 'Ganti' }))) return; ta.value = kerangka(secs(), S.lagu().song_key); setC(ta.value); simpan(); return; }
    });
    function dialogTempel() {
      const d = dialog({ judul: 'Tempel & rapikan', lebar: 720, isi: `<p class="mut kecil" style="margin-top:0">Tempel apa saja: lirik dari Google, halaman situs chord, atau catatan. Iklan, tautan, tab gitar, dan hak cipta dibuang; judul bagian diseragamkan (Reff → Chorus); "Back to Reff" diulang otomatis; bila tidak ada judul bagian, bait berulang dijadikan Chorus.</p>
        <textarea class="in" data-mentah style="min-height:42dvh;font-family:var(--f-m)" placeholder="Tempel di sini (Ctrl+V)" spellcheck="false"></textarea>
        <div class="baris-tg" style="margin-top:8px"><label style="display:flex;gap:8px;align-items:center"><input type="radio" name="cara" value="ganti" checked> Ganti isi editor</label><label style="display:flex;gap:8px;align-items:center"><input type="radio" name="cara" value="tambah"> Tambahkan di bawah</label></div>`,
        kaki: '<button class="btn" data-tutup>Batal</button><button class="btn utama" data-ok>Rapikan & pakai</button>' });
      const m = d.el.querySelector('[data-mentah]');
      navigator.clipboard && navigator.clipboard.readText && navigator.clipboard.readText().then(t => { if (t && !m.value && t.length > 20) { m.value = t; } }).catch(() => { });
      d.el.querySelector('[data-ok]').onclick = async () => {
        if (m.value.trim().length < 5) return toast('Tempel teks chord atau lirik dulu.', 'bad');
        const r = rapikanTempelan(m.value), cara = d.el.querySelector('input[name=cara]:checked').value; d.tutup();
        const baru = cara === 'tambah' && ta.value.trim() ? ta.value.replace(/\s+$/, '') + '\n\n' + r.teks : r.teks;
        if (await ganti(baru, 'hasil tempelan')) toast(r.bagian + ' bagian dirapikan' + (r.dibuang ? ', ' + r.dibuang + ' baris sampah dibuang' : '') + (r.punyaChord ? '.' : '. Belum ada chord: coba "Deteksi chord dari audio".'), 'ok');
      };
    }
    async function pakaiPeta(L) {             // ganti penanda bagian (sama seperti langkah 3) lalu gambar ulang transport & pratinjau
      if (!S.song) return;
      setSections(S.song, L); await DB.simpan('songs', { id, sections: S.song.sections.map(bersihBagian) }); S.catatSig(); bus.emit('peta', id);
    }
    function bilahPeta(petaLama, pesan) {     // bilah urungkan khusus penanda (teks chart tidak disentuh)
      const tua = $('.kembali-bar', isi); if (tua) tua.remove();
      const bar = document.createElement('div'); bar.className = 'kembali-bar'; bar.setAttribute('role', 'status');
      bar.innerHTML = '<span>' + esc(pesan) + '</span><button class="btn kecil" data-k>' + ic('undo-2', 'sm') + ' Kembalikan penanda lama</button><button class="btn hantu kotak kecil" data-x aria-label="Tutup">' + ic('x', 'sm') + '</button>';
      ta.before(bar);
      bar.querySelector('[data-k]').onclick = async () => { await pakaiPeta(petaLama); setC(ta.value); bar.remove(); toast('Penanda bagian lama dikembalikan.'); };
      bar.querySelector('[data-x]').onclick = () => bar.remove();
    }
    async function penandaDariChart() {
      const so = S.song; if (!so || !so.total) return toast('Atur tempo lagu di langkah 1 dulu.', 'bad');
      if (kotor) await simpan();
      const r = petaDariChart(ta.value, so.total, so.pre || 0);
      if (!r.bagian.length && !r.kurang.length) return toast('Chart masih kosong.', 'bad');
      if (r.kurang.length) {
        dialog({ judul: 'Penanda ikut chart', lebar: 500, isi: `<p style="margin-top:0">Panjang bagian ini belum bisa dihitung karena chord-nya belum ditulis sebagai baris bar: <b>${r.kurang.map(esc).join(', ')}</b>.</p>
          <p class="mut kecil">Tulis chord tiap bagian sebagai baris bar, satu kotak = satu bar, lalu lirik di bawahnya:</p><pre class="pra-chart">[Verse 1]
| F | Dm | Gm |
tak tempuh sewelas ewu kilometer</pre>
          <p class="mut kecil">Bisa juga atur penanda dengan tangan di langkah <b>Penanda Bagian</b>: ketik panjang (bar), tombol gunting untuk memisah, atau tekan M saat lagu diputar.</p>`, kaki: '<button class="btn utama" data-tutup>Oke</button>' });
        return;
      }
      let mulai = 0; const baris = r.bagian.map((x, k) => { const m = mulai; mulai += x.bars; return `<tr${m >= so.total ? ' class="mut"' : ''}><td>${k + 1}</td><td>${esc(x.name)}</td><td class="num">bar ${nomorBar(m, so.pre || 0)}</td><td class="num">${x.bars}</td></tr>`; }).join('');
      const d = dialog({ judul: 'Penanda ikut chart', lebar: 560, isi: `<p style="margin-top:0">Penanda bagian lagu (${so.sections.length} bagian) diganti dengan ${r.bagian.length} bagian dari chart. Panjang tiap bagian = jumlah kotak di baris bar-nya.</p>
        ${r.catatan ? `<div class="info warn kecil-info">${ic('triangle-alert')}<div>${esc(r.catatan)}</div></div>` : ''}
        <div class="tabel-gulir" style="max-height:46dvh"><table class="tabel"><thead><tr><th>#</th><th>Bagian</th><th>Mulai</th><th>Panjang</th></tr></thead><tbody>${baris}</tbody></table></div>`,
        kaki: '<button class="btn" data-tutup>Batal</button><button class="btn utama" data-ok>Pakai penanda ini</button>' });
      d.el.querySelector('[data-ok]').onclick = async () => {
        d.tutup(); const lama = secs().map(bersihBagian);
        await pakaiPeta(warisiBagian(r.bagian, lama)); setC(ta.value);
        bilahPeta(lama, 'Penanda bagian sekarang mengikuti chart (' + S.song.sections.length + ' bagian).');
      };
    }
    async function rapikanAI(b) {
      let aktif = false; if (!DEMO) { const r = await gas('ai.status', {}); aktif = r.ok && r.data.aktif; }
      if (!aktif) { dialog({ judul: 'Samakan dengan AI', lebar: 460, isi: `<p>${DEMO ? 'Fitur AI tidak tersedia di Mode Demo.' : 'Belum ada Penyedia AI yang aktif.'} Admin bisa memasang kunci API gratis (mis. Google Gemini) di <b>Pengaturan → Penyedia AI</b>.</p><p class="mut kecil">Tanpa AI, pakai <b>Tempel & rapikan</b> lalu <b>Deteksi chord dari audio</b>.</p>`, kaki: '<button class="btn utama" data-tutup>Oke</button>' }); return; }
      if (!ta.value.trim()) return toast('Tempel chord & lirik dulu (tombol "Tempel & rapikan").', 'bad');
      const so = S.song; if (!so || !so.total) return toast('Atur tempo lagu di langkah 1 dulu.', 'bad');
      await sibuk(b, async () => {
        let det = null;
        if (E.tracks.length) { try { S.pesan('Langkah 1/2 · mendengarkan chord per bar dari audio…'); det = await jalankanDeteksi(); } catch (e) { det = null; } }
        S.pesan('Langkah 2/2 · AI menyamakan chart dengan lagu… (biasanya 15–60 detik)');
        const lagu = S.lagu();
        const r = await gas('ai.samakanChart', {
          teks: ta.value + catatanVokal(), judul: lagu.title, artis: lagu.artist, kunci: lagu.song_key, bpm: lagu.bpm, meter: lagu.meter, total: so.total, pre: so.pre || 0,
          sections: so.sections.map(x => ({ name: x.name, bars: x.bars })), deteksi: det ? { key: det.key, bars: ringkasDeteksi(det.bars) } : null
        }, { batasMs: 180000 });
        S.pesan('');
        if (!r.ok) return toast(r.message, 'bad');
        dialogHasilAI(r.data, det);
      }, 'AI bekerja…');
    }
    /** Letak vokal per bar (dari track Vokal hasil pemisahan) supaya AI tahu bagian mana yang instrumental. */
    function catatanVokal() {
      const so = S.song, t = E.tracks.find(x => /vokal|vocal|voc\b/i.test(x.name)); if (!t || E.tracks.length < 2) return '';
      const d = t.buffer.getChannelData(0), sr = t.buffer.sampleRate, L = []; for (let b = 0; b < so.total; b++) { const a = Math.max(0, Math.floor(so.barT[b] * sr)), z = Math.min(d.length, Math.floor(so.barT[b + 1] * sr)); let e = 0, n = 0; for (let i = a; i < z; i += 16) { e += d[i] * d[i]; n++; } L.push(n ? Math.sqrt(e / n) : 0); }
      const v = barVokal(L); return v ? '\n\n(Catatan dari aplikasi, jangan ditulis di chart: vokal terdengar di bar ' + v + '. Bar lain instrumental, jadi jangan diberi lirik.)' : '';
    }
    function dialogHasilAI(o, det) {
      const so = S.song, cek = periksaHasilAI(o, so.total, so.sections, det && det.bars), lamaN = so.sections.length;
      const L = cek.bagian; let awal = 1;
      const tabel = L ? L.map(x => { const t = '<tr><td>' + esc(x.name) + '</td><td class="num">' + awal + '–' + (awal + x.bars - 1) + '</td><td class="num">' + x.bars + '</td></tr>'; awal += x.bars; return t; }).join('') : '';
      const d = dialog({ judul: 'Hasil Samakan dengan AI', lebar: 820, isi: `
        <p style="margin-top:0">${o.dariDeteksi ? 'Chart disusun dari teks tempelan Anda dan chord per bar yang terdengar di audio.' : 'Lagu ini belum punya audio, jadi chord dibagi ke panjang bagian yang ada.'} <b>${cek.cocok} dari ${cek.jumlah}</b> bagian punya chord.</p>
        ${o.catatan ? `<div class="info kecil-info">${ic('info')}<div>${esc(o.catatan)}</div></div>` : ''}
        <div class="hasil-ai">
          <div>${L ? `<h4>Bagian lagu <small class="mut">${lamaN} penanda → ${L.length} bagian</small></h4><div class="tabel-gulir"><table class="tabel"><thead><tr><th>Nama</th><th>Bar</th><th>Panjang</th></tr></thead><tbody>${tabel}</tbody></table></div>`
            : `<h4>Bagian lagu</h4><p class="mut kecil">Jumlah bar dari AI tidak cocok dengan lagu, jadi penanda bagian yang sekarang tetap dipakai.</p>`}
            ${cek.audio && cek.audio.geser ? `<p class="mut kecil">Teks tempelan memakai kunci lain, jadi chord digeser ${cek.audio.geser > 0 ? '+' : '−'}${Math.abs(cek.audio.geser)} semitone ke kunci rekaman.</p>` : ''}${cek.audio && cek.audio.diganti ? `<p class="mut kecil">${cek.audio.diganti} bar dibetulkan mengikuti chord yang terdengar di audio.</p>` : ''}
            ${cek.laporan.length ? `<p class="mut kecil">Jumlah bar dirapikan: ${esc(cek.laporan.join(' · '))}</p>` : ''}</div>
          <div><h4>Chart</h4><pre class="pra-chart">${esc(cek.chart)}</pre></div>
        </div>
        ${L ? `<label style="display:flex;gap:8px;align-items:center;margin-top:10px"><input type="checkbox" data-gantipeta checked> Ganti penanda bagian (langkah 3) dengan bagian di atas</label>` : ''}
        <p class="mut kecil" style="margin-bottom:0">Dari ${esc(o.penyedia || 'AI')}${o.model ? ' · ' + esc(o.model) : ''}. AI bisa keliru: putar lagu dan cek chord light. Semuanya bisa dikembalikan.</p>`,
        kaki: '<button class="btn" data-tutup>Batal</button><button class="btn utama" data-ok>Pakai hasil ini</button>' });
      d.el.querySelector('[data-ok]').onclick = async () => {
        const gp = d.el.querySelector('[data-gantipeta]'), ubahPeta = !!(L && gp && gp.checked);
        const lama = ta.value, petaLama = ubahPeta ? so.sections.map(bersihBagian) : null;
        d.tutup();
        if (ubahPeta) await pakaiPeta(warisiBagian(L.map(x => ({ name: x.name, bars: x.bars, note: '' })), petaLama));
        ta.value = cek.chart; setC(ta.value);
        const upd = { id, chart: ta.value }; if (o.kunci && !S.lagu().song_key) upd.song_key = o.kunci;
        await DB.simpan('songs', upd); S.catatSig(); S.kepala();
        toastKembali(lama, petaLama);
        toast('Chart' + (ubahPeta ? ' dan penanda bagian' : '') + ' sudah disamakan. Putar lagu untuk mengecek.', 'ok');
      };
    }
    async function buatBagian() {
      const a = ta.selectionStart, z = ta.selectionEnd, v = ta.value;
      if (a === z) return toast('Pilih (blok) baris lirik di kolom Tulis dulu, lalu tekan Buat bagian.', 'bad');
      const awal = v.lastIndexOf('\n', a - 1) + 1, akhirBaris = v.indexOf('\n', z - 1), sampai = akhirBaris < 0 ? v.length : akhirBaris;
      const dipakai = (window.mmeParseChart(v).blocks || []).map(x => x.name), saran = secs().map(x => x.name).find(n => !dipakai.includes(n)) || 'Verse ' + (dipakai.filter(n => /^verse/i.test(n)).length + 1);
      const nama = await tanya({ judul: 'Buat bagian', label: 'Nama bagian (mis. Verse 1, Chorus, Bridge)', nilai: saran }); if (!nama || !nama.trim()) return;
      ta.value = v.slice(0, awal) + (awal > 0 && v[awal - 2] !== '\n' ? '\n' : '') + '[' + nama.trim() + ']\n' + v.slice(awal, sampai) + v.slice(sampai);
      setC(ta.value); simpan(); toast('Bagian "' + nama.trim() + '" dibuat.', 'ok');
    }
    /** Audio yang nadanya digeser (Nada lagu) terdengar di kunci baru; chart ditulis di kunci asli. */
    function nadaAsli(h) { const n = nl(); if (!n) return h; const k = window.mmeTpKey(h.key, -n), d = window.mmeUseFlat(h.key, -n); return { key: k, bars: h.bars.map(b => b.map(c => (c === 'N' ? c : window.mmeTp(c, -n, d)))) }; }
    async function jalankanDeteksi() {
      const so = S.song;
      const harmoni = E.tracks.filter(t => !/drum|perkusi|percus|vokal|vocal|voc|click|klik|guide|cue/i.test(t.name) && !t.mute);
      const pakai = harmoni.length && harmoni.length < E.tracks.length ? harmoni : E.tracks;
      // stem Bass terpisah: nada dasar dari Bass yang bersih, harmoni dari stem lain (lebih tepat untuk lagu hasil pisah instrumen)
      const bass = pakai.filter(t => /bass|bas\b/i.test(t.name)), lain = pakai.filter(t => !bass.includes(t));
      const pisahBass = bass.length && lain.length;
      S.pesan('Mendeteksi chord dari ' + (pakai === E.tracks ? 'audio lagu' : pakai.map(t => t.name).join(', ') + (pisahBass ? ' (nada dasar dari ' + bass.map(t => t.name).join(', ') + ')' : '')) + '…');
      const mono = await mixdown(pakai.map(t => t.buffer)), monoB = pisahBass ? await mixdown(bass.map(t => t.buffer)) : null, beatT = [], barB = [];
      for (let i = 0; i < so.total; i++) { const len = so.barLen(i), n = so.ketukBar(i); barB.push(n); for (let j = 0; j < n; j++) beatT.push(so.barT[i] + j * len / n); }
      beatT.push(so.barT[so.total]);
      return await new Promise((ok, no) => { const w = new Worker('js/chord-worker.js'); w.onmessage = ev => { w.terminate(); ev.data.ok ? ok(nadaAsli(ev.data.hasil)) : no(new Error(ev.data.m)); }; w.onerror = er => { w.terminate(); no(new Error(er.message || 'worker gagal')); }; const x = new Float32Array(mono.data), xb = monoB && monoB.sr === mono.sr ? new Float32Array(monoB.data) : null; w.postMessage({ x, xb, sr: mono.sr, beatT: Float64Array.from(beatT), beatsPerBar: so.beats, barB }, xb ? [x.buffer, xb.buffer] : [x.buffer]); });
    }
    async function deteksiChord(b) {
      const so = S.song; if (!so || !E.tracks.length) return toast('Butuh audio lagu (langkah 1) untuk mendeteksi chord.', 'bad');
      await sibuk(b, async () => {
        const hasil = await jalankanDeteksi();
        S.pesan(''); dialogHasilChord(hasil);
      }, 'Mendeteksi…');
    }
    function barisBar(cells) {
      const out = []; let prev = null, row = [];
      cells.forEach(c => { const t = c.length === 1 && prev && prev.length === 1 && prev[0] === c[0] ? '%' : c.join(' '); row.push(t); prev = c; if (row.length === 4) { out.push('| ' + row.join(' | ') + ' |'); row = []; } });
      if (row.length) out.push('| ' + row.join(' | ') + ' |');
      return out.map(l => l.replace(/\bN\b/g, '%'));
    }
    function dialogHasilChord(h) {
      const so = S.song, ch = window.mmeParseChart(ta.value || ''), punya = x => { const bl = window.mmeFindBlock(ch, x.name); return !!(bl && bl.lines.some(l => l.segs.some(sg => sg.c))); };
      const rows = so.sections.map((x, k) => ({ x, k, cells: h.bars.slice(x.start, x.end), ada: punya(x) }));
      const d = dialog({ judul: 'Hasil deteksi chord', lebar: 760, isi: `<p style="margin-top:0">Kunci terdeteksi: <b>${esc(h.key)}</b>. Chord per bar ini <b>perkiraan</b> dari audio — dengarkan dan betulkan bila perlu.</p>
        <div class="hasil-chord">${rows.map(r => `<div class="hc"><span class="hc-nm" style="--c:var(--play)"><b>${esc(r.x.name)}</b><small>${r.x.bars} bar${r.ada ? ' · sudah ada chord' : ''}</small></span><code>${barisBar(r.cells).map(esc).join('<br>')}</code></div>`).join('')}</div>
        <div class="baris-tg" style="margin-top:10px"><label style="display:flex;gap:8px;align-items:center"><input type="radio" name="hc" value="kosong" checked> Hanya bagian yang belum punya chord</label><label style="display:flex;gap:8px;align-items:center"><input type="radio" name="hc" value="semua"> Semua bagian (ganti baris bar lama)</label></div>`,
        kaki: '<button class="btn" data-tutup>Tutup</button><button class="btn utama" data-ok>Tambahkan ke chart</button>' });
      d.el.querySelector('[data-ok]').onclick = async () => {
        const semua = d.el.querySelector('input[name=hc]:checked').value === 'semua'; d.tutup();
        let L = (ta.value || '').replace(/\r/g, '').split('\n'); const lama = ta.value;
        if (!ta.value.trim()) L = ['{key: ' + h.key + '}'];
        let n = 0; const sudah = new Set();
        for (const r of rows) {
          if (!semua && r.ada) continue;
          const bar = barisBar(r.cells); if (!bar.length) continue;
          const canon = window.mmeCanon(r.x.name);
          if (sudah.has(canon)) continue; sudah.add(canon);          // bagian yang diulang (Chorus ke-2, ke-3) memakai baris chord yang sama
          let hi = L.findIndex(l => { const hh = window.mmeHeader(l.trim()); return hh && window.mmeCanon(hh.name) === canon; });
          if (hi < 0) { L.push('', '[' + r.x.name + ']', ...bar); n++; continue; }
          if (semua) { let j = hi + 1; while (j < L.length && !window.mmeHeader(L[j].trim())) { if (/\|/.test(L[j]) && window.mmeIsChordLine(L[j].trim())) L.splice(j, 1); else j++; } }
          L.splice(hi + 1, 0, ...bar); n++;
        }
        ta.value = L.join('\n').replace(/\n{3,}/g, '\n\n'); setC(ta.value);
        const upd = { id, chart: ta.value }; if (!S.lagu().song_key) upd.song_key = h.key; await DB.simpan('songs', upd); S.catatSig(); S.kepala();
        toast(n ? 'Baris chord ditambahkan ke ' + n + ' bagian.' : 'Tidak ada bagian yang diubah.', n ? 'ok' : undefined);
        if (n && lama.trim()) toastKembali(lama);
      };
    }

    const simpanPref = async ubah => { const p0 = pref(id); await DB.simpan('user_song_prefs', Object.assign({ id: p0 ? p0.id : uuid(), team_id: Sesi.tim, email: Sesi.email, song_id: id, transpose: 0, capo: 0, font: 0, view: 'semua', notes: '' }, p0 || {}, ubah)); S.catatSig(); };
    isi.querySelector('.chart-alat').onclick = async e => {
      const t = e.target.closest('[data-tp]'), v = e.target.closest('[data-view]'), f = e.target.closest('[data-fs]'), l = e.target.closest('[data-lampu]');
      if (t) { const n = Math.max(-11, Math.min(11, (+P().transpose || 0) + +t.dataset.tp)); await simpanPref({ transpose: n }); $('[data-key]', isi).textContent = kunciTeks(n); setC(ta ? ta.value : S.lagu().chart); }
      if (v) { await simpanPref({ view: v.dataset.view }); $$('[data-view]', isi).forEach(x => x.setAttribute('aria-pressed', x === v)); cv.tampil(v.dataset.view); }
      if (f) { const n = Math.max(14, Math.min(56, (+P().font || Setelan.fs) + +f.dataset.fs)); await simpanPref({ font: n }); cv.tampil(null, n); }
      if (l) { const on = l.getAttribute('aria-pressed') !== 'true'; l.setAttribute('aria-pressed', on); simpanSetelan({ lampuChord: on }); cv.lampu = on; cv.last = {}; }
    };
    $('[data-capo]', isi).onchange = async e => { await simpanPref({ capo: +e.target.value }); setC(ta ? ta.value : S.lagu().chart); };
    // Saat pindah langkah / data datang dari perangkat lain: simpan hanya bila ada ketikan baru.
    // (Dulu teks lama di editor ikut tersimpan dan menimpa chart yang baru datang dari perangkat lain.)
    return () => { if (ta && kotor) simpan(); };
  }
};
