/* Langkah 1 — Lagu & Track: data lagu, tempo & ketukan 1 (manual atau ikuti rekaman), daftar track + Pisahkan instrumen (AI). */
import { panHtml, setPanUi } from '../core/pan.js';
import { Sesi, DEMO } from '../core/sesi.js';
import { DB } from '../core/db.js';
import { Berkas } from '../core/berkas.js';
import { Cloud } from '../core/cloud.js';
import { Pemain, beatsDari } from '../core/pemain.js';
import { Setelan, simpanSetelan } from '../core/setelan.js';
import { mixdown, runAnalysis, ringkasAnalisis, decode } from '../core/engine.js';
import { gridTetap, gridUlang, isiUjung, rapikanKetuk, nomorBar, barSebelum, aturPre, petaDariWaktu, bersihBagian, fmtPresisi, bacaPresisi } from '../core/peta.js';
import { esc, uuid, sha256, extDari, namaBersih, warnaTrack, ukuran, debounce, bus, $, $$ } from '../core/util.js';
import { ic } from '../core/ikon.js';
import { toast, sibuk, konfirmasi, dialog, tanya } from '../core/ui.js';
import { trackLagu, statusAudio } from './bersama.js';
import { alatGrid, infoAnalisis } from './komponen.js';
import { bukaPemisah } from './pisah-hasil.js';
import { pasangArranger } from './arranger.js';
import { bukaEq } from './eq.js';
import { tempoLagu } from '../core/tempo.js';
import { POLA, rapikanPola, polaCocok, isiBar } from '../core/pola.js';
import { nadaLagu, rapikanNada, siapkanNada, laguSiap, teksGeser, NADA_MAKS } from '../core/nada.js';

/** Gambar satu bar: 1 e & a 2 e & a … tinggi batang = keras bunyi. */
function gambarPola(k, sub) {
  const N = 16, isi = new Map(isiBar(k, { nk: 4, sub }).map(([q, s, v]) => [q, [s, s === 'sub' ? .35 : s === 'isi' ? v * .6 : v]])), L = [...isi.keys()].some(q => Math.abs(q * 4 - Math.round(q * 4)) > .01);
  const pos = L ? Array.from({ length: 12 }, (_, i) => i / 3) : Array.from({ length: N }, (_, i) => i / 4), cari = q => { for (const [x, y] of isi) if (Math.abs(x - q) < .02) return y; return null; };
  return `<div class="pola-bar" style="--n:${pos.length}" aria-hidden="true">${pos.map(q => { const y = cari(q), kt = Math.abs(q - Math.round(q)) < .01; return `<span class="${kt ? 'kt' : ''}"><i class="${y ? 'b-' + y[0] : 'b-nol'}" style="height:${y ? Math.round(12 + y[1] * 26) : 3}px"></i><b>${kt ? Math.round(q) + 1 : Math.abs(q % 1 - .5) < .01 ? '&' : ''}</b></span>`; }).join('')}</div>`;
}
const BIRAMA = ['2/4', '3/4', '4/4', '5/4', '6/4', '7/4', '6/8', '9/8', '12/8'];
const dB = v => (v <= 0.001 ? '−∞' : ((v = 20 * Math.log10(v)) >= 0 ? '+' : '−') + Math.abs(v).toFixed(1)) + ' dB';

export const LangkahTrack = {
  render(S) {
    const { id, E, isi } = S, s = S.lagu(), so = S.song, adaAudio = !!(so && so.tracks.length);
    const bm = s.beat_map || {}, mode = !adaAudio ? 'tanpa' : bm.mode === 'tetap' ? 'tetap' : bm.barT ? 'rekaman' : 'tetap';
    const pre = bm.pre || 0, beats = bm.beats || beatsDari(s.meter);
    const T0 = bm.tetap || { bpm: +s.bpm || 90, beat1: bm.barT ? (so ? so.barT[pre] : bm.barT[pre]) : 0 };
    const ketuk0 = rapikanKetuk(bm.ketuk, beats) || {}, bpmAsli = () => { const t = so && so.barT, n = t ? t.length - 1 : 0; if (!(s.analysis && s.analysis.steady) || n < 4) return Math.round((+s.bpm || 90) * 100) / 100; let k = 0; for (let i = pre; i < n; i++) k += so.ketukBar(i); return Math.round(60000 * k / (t[n] - t[pre])) / 1000; };
    isi.innerHTML = `${adaAudio ? '<div data-arr></div>' : ''}<div class="st-grid">
      <div class="tumpuk">
        <section class="panel" aria-labelledby="h-lagu"><h3 id="h-lagu">Lagu</h3><form class="form" data-f style="margin-top:10px">
          <label class="f"><span>Judul</span><input class="in" name="title" maxlength="120" value="${esc(s.title)}" required></label>
          <div class="form-2"><label class="f"><span>Artis</span><input class="in" name="artist" maxlength="120" value="${esc(s.artist || '')}"></label><label class="f"><span>Kunci</span><input class="in" name="song_key" maxlength="6" value="${esc(s.song_key || '')}" placeholder="mis. D"></label></div>
          <div class="form-2"><label class="f"><span>Tag</span><input class="in" name="tags" maxlength="80" value="${esc(s.tags || '')}" placeholder="mis. pujian, cepat"></label><label class="f"><span>Warna</span><input class="in" type="color" name="color" value="${esc(s.color || '#3DDC84')}" style="padding:4px"></label></div>
          <label class="f"><span>Catatan lagu</span><textarea class="in" name="notes" maxlength="2000" style="min-height:64px;font-family:var(--f-b)">${esc(s.notes || '')}</textarea></label>
          <div style="display:flex;justify-content:flex-end"><button class="btn utama" type="submit">${ic('save')} Simpan</button></div></form></section>

        <section class="panel" aria-labelledby="h-tempo"><div class="panel-kepala"><h3 id="h-tempo">Tempo & ketukan 1</h3>${adaAudio ? `<span class="seg" role="group" aria-label="Cara menentukan ketukan"><button data-mode="tetap" aria-pressed="${mode === 'tetap'}" title="Tempo rata, ketukan 1 diatur sendiri">Tempo tetap</button><button data-mode="rekaman" aria-pressed="${mode === 'rekaman'}" title="Click mengikuti ketukan hasil analisis rekaman">Ikuti rekaman</button></span>` : ''}</div>
          <p class="mut kecil">${mode === 'tanpa' ? 'Lagu tanpa audio: tempo dan birama menentukan click dan panjang tiap bar.' : mode === 'tetap' ? 'Menggerakkan click, nomor bar, dan count-in. Pakai ini bila rekaman memakai click (tempo stabil).' : 'Click mengikuti ketukan hasil analisis. Cocok untuk rekaman live tanpa click.'}</p>
          <div class="form" style="margin-top:6px">
            <div class="form-3">
              <label class="f"><span>Tempo (BPM)</span><span class="gabung"><input class="in num" data-bpm type="number" min="20" max="320" step="0.01" value="${mode === 'rekaman' ? (+s.bpm || 90) : (+T0.bpm).toFixed(2).replace(/\.00$/, '')}" ${mode === 'rekaman' ? 'disabled' : ''}><button class="btn" type="button" data-tap ${mode === 'rekaman' ? 'disabled' : ''} title="Ketuk mengikuti lagu">Tap</button></span></label>
              <label class="f"><span>Birama</span><select class="in" data-meter>${BIRAMA.map(m => `<option ${m === (s.meter || '4/4') ? 'selected' : ''}>${m}</option>`).join('')}</select></label>
              <label class="f"><span>Ketukan kecil</span><select class="in" data-sub><option value="1">Tidak</option><option value="2" ${(bm.sub || 1) === 2 ? 'selected' : ''}>2 (1/8)</option><option value="3" ${(bm.sub || 1) === 3 ? 'selected' : ''}>3 (triol)</option></select></label>
            </div>
            <div class="pola-kotak"><label class="f"><span>Pola click</span><span class="gabung"><select class="in" data-pola ${S.bisa ? '' : 'disabled'}><option value="">Biasa (1-2-3-4)</option>${Object.keys(POLA).map(k => `<option value="${k}">${esc(POLA[k].nama)}</option>`).join('')}</select><button class="btn" type="button" data-polacoba title="Dengar dua bar di tempo lagu ini">${ic('volume-2')} Coba</button></span></label>
              <div data-polagambar></div><p class="mut kecil" data-polaket style="margin:0"></p></div>
            ${adaAudio && mode === 'tetap' ? `<label class="f"><span>Ketukan 1 di</span><span class="gabung bungkus"><input class="in num" data-b1 value="${fmtPresisi(T0.beat1)}" style="max-width:130px" aria-label="Waktu ketukan 1 (menit:detik)">
              <button class="btn kecil" type="button" data-geser="-1">−1 ketukan</button><button class="btn kecil" type="button" data-geser="1">+1 ketukan</button>
              <button class="btn kecil" type="button" data-ms="-0.01">−10 ms</button><button class="btn kecil" type="button" data-ms="0.01">+10 ms</button>
              <button class="btn kecil" type="button" data-playhead>Di playhead</button></span></label>
              <button class="btn sorot" type="button" data-gelombang>${ic('audio-waveform')} Atur ketukan 1 di gelombang…</button>` : ''}
            ${adaAudio ? `<div class="baris-tg"><button class="btn kecil tg-btn" type="button" data-pre aria-pressed="${pre > 0}">${ic(pre > 0 ? 'circle-check' : 'circle', 'sm')} Click sebelum ketukan 1</button>
              <span class="mut kecil">${pre > 0 ? pre + ' bar sebelum ketukan 1 ikut diberi click (bar −' + pre + ' … −1).' : 'Audio sebelum ketukan 1 ikut terdengar dengan click.'}</span></div>
              <div class="bar-pendek"><div><b>Bar pendek</b><p class="mut kecil">Untuk lagu yang di tengahnya ada bar ${beats === 4 ? '2/4' : 'dengan jumlah ketukan lain'}. Bar sesudahnya ikut bergeser, jadi click dan chord tetap pas.</p></div>
                <div class="chip-baris">${Object.keys(ketuk0).map(Number).sort((a, b) => a - b).map(i => `<span class="chip warn">bar ${i + 1} · ${ketuk0[i]} ketukan${S.bisa ? `<button type="button" data-hapusketuk="${i}" aria-label="Hapus bar pendek ${i + 1}">${ic('x', 'sm')}</button>` : ''}</span>`).join('')}${S.bisa ? `<button class="btn kecil" type="button" data-tambahketuk>${ic('plus', 'sm')} Bar pendek</button>` : ''}</div></div>
              <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" type="button" data-analisis>${ic('wand-sparkles')} Analisis tempo otomatis</button></div>` : ''}
          </div>
          ${mode === 'rekaman' && s.analysis ? `<div class="sub-panel"><p class="mut kecil" style="margin:0 0 8px">${infoAnalisis(s.analysis, bm, so ? so.total : 0)}</p><div data-grid></div></div>` : ''}
        </section>

        <section class="panel" aria-labelledby="h-nada"><div class="panel-kepala"><h3 id="h-nada">Nada lagu</h3><span class="chip" data-nadachip></span></div>
          <p class="mut kecil">Menaikkan atau menurunkan nada ${adaAudio ? '<b>audio dan chord</b> bersama' : 'chord'}, tempo tidak berubah. Berlaku untuk seluruh tim${adaAudio ? '. Audio diproses sekali di perangkat ini (perkiraan ±' + Math.max(5, Math.round(so.tracks.reduce((x, t) => x + t.buffer.duration, 0) / 15)) + ' detik), lalu tersimpan.' : '.'}</p>
          <div class="nada-baris" role="group" aria-label="Nada lagu">
            <button class="btn kotak" type="button" data-nada="-1" aria-label="Turunkan setengah nada" ${S.bisa ? '' : 'disabled'}>${ic('minus')}</button>
            <output class="nada-out" data-nadaout aria-live="polite"></output>
            <button class="btn kotak" type="button" data-nada="1" aria-label="Naikkan setengah nada" ${S.bisa ? '' : 'disabled'}>${ic('plus')}</button>
            <button class="btn utama" type="button" data-nadaok hidden>${ic('check')} Terapkan</button>
            <button class="btn hantu" type="button" data-nadabatal hidden>Batal</button>
          </div>
          <div class="info warn kecil-info" data-nadawarn hidden>${ic('triangle-alert')}<div>Geser lebih dari 3 semitone bisa membuat suara terdengar kurang alami, paling terasa di vokal. Bila perlu, matikan track Vokal dan biarkan penyanyi tim yang bernyanyi.</div></div>
          <div class="bilah" data-nadabar hidden><i style="width:0%"></i></div><p class="mut kecil" data-nadainfo style="margin:6px 0 0"></p>
          ${adaAudio ? `<div class="tempo-tim"><div><b>Tempo main</b> <span class="chip" data-tempochip></span><p class="mut kecil" data-tempoinfo style="margin:4px 0 0"></p></div><button class="btn" type="button" data-tempotim hidden></button></div>` : ''}
        </section>
      </div>

      <section class="panel" aria-labelledby="h-track"><div class="panel-kepala"><h3 id="h-track">Track audio <span class="hitung" data-nt></span></h3>
          <div class="aksi">${adaAudio ? `<button class="btn sorot" data-pisah title="Pisahkan lagu utuh jadi Vokal, Drum, Bass, Gitar, Keys, Lainnya">${ic('split')} Pisahkan instrumen (AI)</button>` : ''}
          <label class="btn utama">${ic('plus')} Tambah file audio<input type="file" accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.flac,.opus" multiple hidden data-tambah></label></div></div>
        <p class="mut kecil">Seret slider untuk volume. <b>In-ear</b> mengirim track ke telinga pemain (bukan PA). Perubahan mix tersimpan otomatis.${adaAudio ? (Setelan.mode === 'stereo' ? ' <b>Pan</b> menggeser track ke kiri/kanan (tekan dua kali = tengah).' : ' Pan kiri/kanan tiap track muncul di mode Stereo (Pengaturan → Mode output).') : ''}</p>
        <div class="track-daftar" data-tracks></div>
        ${adaAudio ? `<div class="trk trk-master" style="--c:var(--ink)"><span class="trk-nm"><b>Master</b><small>Perangkat ini</small></span><span class="trk-vol"><input type="range" min="0" max="100" value="${Setelan.master}" data-master aria-label="Volume master"><output class="num" data-masterout>${Setelan.master}</output></span>
          <span class="trk-tb"><span class="redam num" data-redam title="Seberapa banyak limiter menahan puncak suara"></span><button class="btn kecil" type="button" data-limiter aria-pressed="${Setelan.limiter !== false}" title="Menahan puncak suara agar tidak pecah di PA">Limiter</button></span></div>` : ''}
        <div data-unduh></div></section>
    </div>`;
    const f = $('[data-f]', isi);
    f.onsubmit = async e => { e.preventDefault(); if (!f.title.value.trim()) return toast('Judul wajib diisi.', 'bad'); await DB.simpan('songs', { id, title: f.title.value.trim(), artist: f.artist.value.trim(), song_key: f.song_key.value.trim(), tags: f.tags.value.trim(), color: f.color.value, notes: f.notes.value }); S.catatSig(); S.kepala(); toast('Data lagu disimpan.', 'ok'); };

    /* ---------- tempo ---------- */
    const dur = () => (E.song && E.tracks.length ? Math.max(...E.tracks.map(t => t.buffer.duration)) : 0);
    const state = { bpm: +T0.bpm || 90, beat1: +T0.beat1 || 0, pre, sub: bm.sub || 1, pola: rapikanPola(bm.pola), meter: s.meter || '4/4', ketuk: ketuk0 };
    async function simpanTetap(pesan, ulangGambar, tetapBar) {
      const was = E.playing; if (was) Pemain.stop();
      const bt = beatsDari(state.meter), barDur = 60 / state.bpm * bt;
      if (state.pre > 0) state.pre = barSebelum(state.beat1, barDur);
      const lama = E.song, K = rapikanKetuk(state.ketuk, bt), barT = gridTetap({ bpm: state.bpm, beats: bt, beat1: state.beat1, pre: state.pre, dur: dur(), ketuk: K });
      const secs = lama && lama.barT && !tetapBar ? petaDariWaktu(lama.sections, lama.barT, barT) : isiUjung((lama ? lama.sections : s.sections || []).map(bersihBagian), barT.length - 1);
      await DB.simpan('songs', { id, bpm: +state.bpm.toFixed(2), meter: state.meter, sections: secs, beat_map: { mode: 'tetap', tetap: { bpm: +state.bpm.toFixed(3), beat1: +state.beat1.toFixed(4) }, pre: state.pre, v: 2, barT, beats: bt, ketuk: K || undefined, sub: state.sub, pola: state.pola || undefined, grid: bm.grid || { down: 0, shift: 0 } } });
      S.catatSig(); await S.muatUlang(); if (ulangGambar) S.gambarUlang(); else if (b1In) b1In.value = fmtPresisi(state.beat1); S.pesan(pesan || ''); if (was) Pemain.main();
    }
    async function simpanTanpaAudio() { await DB.simpan('songs', { id, bpm: +state.bpm.toFixed(2), meter: state.meter, beat_map: { beats: beatsDari(state.meter), sub: state.sub, pola: state.pola || undefined } }); S.catatSig(); await S.muatUlang(); S.kepala(); }
    const terapkan = debounce(() => (mode === 'tanpa' ? simpanTanpaAudio() : simpanTetap().then(() => S.kepala())), 450);
    const bpmIn = $('[data-bpm]', isi), b1In = $('[data-b1]', isi);
    if (bpmIn) bpmIn.oninput = () => { const v = +bpmIn.value; if (v >= 20 && v <= 320) { state.bpm = v; terapkan(); } };
    $('[data-meter]', isi).onchange = async e => { state.meter = e.target.value; gambarPolaKini(); if (mode === 'rekaman') return ubahGrid('beats', beatsDari(state.meter), state.meter); mode === 'tanpa' ? simpanTanpaAudio() : simpanTetap('Birama diganti. Cek lagi penanda bagian.'); };
    $('[data-sub]', isi).onchange = async e => { state.sub = +e.target.value; gambarPolaKini(); if (mode === 'rekaman') return ubahGrid('sub', state.sub); if (mode === 'tanpa') return simpanTanpaAudio(); simpanTetap(); };
    const polaIn = $('[data-pola]', isi), subIn = $('[data-sub]', isi);
    function gambarPolaKini() {
      const cocok = polaCocok(beatsDari(state.meter)) && !/\/8$/.test(state.meter), P = POLA[state.pola]; polaIn.value = state.pola; polaIn.disabled = !S.bisa || !cocok; subIn.disabled = !!P && cocok;
      $('[data-polagambar]', isi).innerHTML = cocok ? gambarPola(state.pola, state.sub) : '';
      $('[data-polaket]', isi).textContent = !cocok ? 'Pola genre tersedia untuk lagu 4/4.' : P ? P.ket + ' Bisa dibuat beda per bagian di langkah 4.' : 'Keempat ketukan sama, ketukan 1 lebih tinggi. Pilih pola bila pemain merasa tanggung.';
    }
    gambarPolaKini();
    polaIn.onchange = async () => {
      state.pola = rapikanPola(polaIn.value); const bm2 = Object.assign({}, S.lagu().beat_map || { beats: beatsDari(state.meter), sub: state.sub }); if (state.pola) bm2.pola = state.pola; else delete bm2.pola;
      if (E.song) E.song.pola = state.pola; bm.pola = state.pola;                          // berlaku di bar berikutnya tanpa menghentikan lagu
      await DB.simpan('songs', { id, beat_map: bm2 }); S.catatSig(); gambarPolaKini(); if (!E.playing) E.cobaKlik(state.pola, +state.bpm || +s.bpm);
    };
    $('[data-polacoba]', isi).onclick = () => { if (E.playing) return toast('Lagu sedang main. Click di lagu sudah memakai pola ini.'); E.cobaKlik(state.pola, mode === 'rekaman' ? +s.bpm : state.bpm); };
    if (b1In) b1In.onchange = () => { const v = bacaPresisi(b1In.value); if (!isFinite(v) || v < 0) { b1In.value = fmtPresisi(state.beat1); return toast('Tulis waktu seperti 0:01.250', 'bad'); } state.beat1 = v; simpanTetap(); };
    const ketuk = []; const tap = $('[data-tap]', isi);
    if (tap) tap.onclick = () => { const t = performance.now(); if (ketuk.length && t - ketuk[ketuk.length - 1] > 2200) ketuk.length = 0; ketuk.push(t); if (ketuk.length > 9) ketuk.shift(); if (ketuk.length >= 3) { const d = (ketuk[ketuk.length - 1] - ketuk[0]) / (ketuk.length - 1); state.bpm = Math.round(60000 / d * 10) / 10; bpmIn.value = state.bpm; tap.textContent = 'Tap · ' + state.bpm; terapkan(); } else tap.textContent = 'Tap…'; };
    isi.addEventListener('click', async e => {
      const m = e.target.closest('[data-mode]');
      if (m && m.dataset.mode !== mode) {
        if (m.dataset.mode === 'rekaman') { if (!s.analysis) return analisisOtomatis(); await DB.simpan('songs', { id, beat_map: Object.assign({}, bm, { mode: 'rekaman' }) }); return ubahGrid('ulang'); }
        state.bpm = bpmAsli(); state.beat1 = so ? so.barT[pre] : 0; return simpanTetap('Tempo tetap aktif. Atur ketukan 1 bila click belum pas.', true);
      }
      const g = e.target.closest('[data-geser]'); if (g) { state.beat1 = Math.max(0, state.beat1 + +g.dataset.geser * 60 / state.bpm); return simpanTetap(); }
      const ms = e.target.closest('[data-ms]'); if (ms) { state.beat1 = Math.max(0, state.beat1 + +ms.dataset.ms); return simpanTetap(); }
      if (e.target.closest('[data-playhead]')) { const i = E.info(); if (!i) return; state.beat1 = i.t; return simpanTetap('Ketukan 1 dipindah ke posisi playhead.'); }
      if (e.target.closest('[data-gelombang]')) return aturDiGelombang(S, state, simpanTetap);
      const p = e.target.closest('[data-pre]');
      if (p) {
        const on = p.getAttribute('aria-pressed') !== 'true';
        if (mode === 'tetap') { state.pre = on ? barSebelum(state.beat1, 60 / state.bpm * beatsDari(state.meter)) : 0; if (on && !state.pre) return toast('Ketukan 1 sudah di awal audio, tidak ada bar sebelum ketukan 1.'); return simpanTetap(on ? 'Bar sebelum ketukan 1 sekarang diberi click.' : '', true); }
        const so2 = E.song, len = so2.barT[pre + 1] - so2.barT[pre], k = on ? barSebelum(so2.barT[pre], len) : 0;
        if (on && !k) return toast('Ketukan 1 sudah di awal audio.');
        const barT = aturPre(so2.barT, pre, k), secs = (s.sections || []).map(bersihBagian); if (secs[0]) secs[0].bars = Math.max(1, secs[0].bars + k - pre);
        await DB.simpan('songs', { id, sections: secs, beat_map: Object.assign({}, bm, { barT, pre: k, v: 2 }) }); S.catatSig(); await S.muatUlang(); S.gambarUlang(); return;
      }
      const hk = e.target.closest('[data-hapusketuk]'); if (hk) { const K = Object.assign({}, ketuk0); delete K[hk.dataset.hapusketuk]; return ubahKetuk(K, 'Bar ' + (+hk.dataset.hapusketuk + 1) + ' kembali ' + beats + ' ketukan.'); }
      if (e.target.closest('[data-tambahketuk]')) return tambahKetuk();
      if (e.target.closest('[data-analisis]')) return analisisOtomatis();
      if (e.target.closest('[data-pisah]')) return bukaPemisah(id);
    });
    /** Bar pendek: penanda bagian tetap di nomor bar yang sama; garis bar sesudahnya bergeser. */
    async function ubahKetuk(K, pesan) {
      if (mode === 'tetap') { state.ketuk = K; return simpanTetap(pesan, true, true); }
      const was = E.playing; if (was) Pemain.stop();
      const so2 = E.song, barT = gridUlang(so2.barT, beats, pre, ketuk0, K, dur());
      await DB.simpan('songs', { id, sections: isiUjung(so2.sections.map(bersihBagian), barT.length - 1), beat_map: Object.assign({}, bm, { mode: 'rekaman', v: 2, barT, ketuk: rapikanKetuk(K, beats) || undefined }) });
      S.catatSig(); await S.muatUlang(); S.gambarUlang(); S.pesan(pesan); if (was) Pemain.main();
    }
    function tambahKetuk() {
      const i = E.info(), kini = Math.max(1, i ? nomorBar(i.bar, pre) : 1), pil = [1, 2, 3, 4, 5, 6, 7].filter(n => n !== beats);
      const d = dialog({ judul: 'Tambah bar pendek', lebar: 440, isi: `<p style="margin-top:0">Bar mana yang jumlah ketukannya beda? Cari dengan mendengar click: bar pendek ada tepat sebelum click mulai terasa terbalik (ketukan 1 jatuh di ketukan 3).</p>
        <div class="form-2"><label class="f"><span>Nomor bar</span><input class="in num" data-nb type="number" min="1" max="${so.total - pre}" value="${kini}"></label>
        <label class="f"><span>Jumlah ketukan</span><select class="in" data-nk>${pil.map(n => `<option value="${n}" ${n === (beats === 2 ? 1 : 2) ? 'selected' : ''}>${n}${beats === 4 && n === 2 ? ' (2/4)' : ''}</option>`).join('')}</select></label></div>
        <p class="mut kecil" style="margin-bottom:0">Penanda bagian tetap di nomor bar yang sama.</p>`, kaki: '<button class="btn" data-tutup>Batal</button><button class="btn utama" data-ok>Tambah</button>' });
      d.el.querySelector('[data-ok]').onclick = () => {
        const b = Math.round(+d.el.querySelector('[data-nb]').value), n = +d.el.querySelector('[data-nk]').value; if (!(b >= 1 && b <= so.total - pre)) return toast('Nomor bar 1 sampai ' + (so.total - pre) + '.', 'bad');
        d.tutup(); ubahKetuk(Object.assign({}, ketuk0, { [b - 1]: n }), 'Bar ' + b + ' sekarang ' + n + ' ketukan. Dengarkan click dari bagian itu.');
      };
    }
    async function analisisOtomatis() {
      if (!E.tracks.length) return toast('Butuh audio lagu untuk analisis.', 'bad');
      if (s.beat_map && s.beat_map.mode === 'tetap' && !(await konfirmasi('Analisis otomatis mengganti tempo & ketukan 1 yang sudah diatur manual. Lanjut?', { ok: 'Analisis' }))) return;
      S.pesan('Menganalisis tempo dan ketukan…');
      try {
        const mono = await mixdown(E.tracks.map(t => t.buffer)), A = ringkasAnalisis(await runAnalysis(mono, {}));
        const bt = 4, bars = window.mmeBars(A, bt, A.down, 0); if (!bars) throw new Error('ketukan tidak terdeteksi');
        const lama = E.song, secs = lama ? petaDariWaktu(lama.sections, lama.barT, bars.barT) : window.mmeSections(A, bars, bt);
        await DB.simpan('songs', { id, analysis: A, bpm: +A.pulseBpm.toFixed(2), meter: A.compound ? '12/8' : '4/4', sections: secs, beat_map: { mode: 'rekaman', v: 2, barT: bars.barT.map(x => +x.toFixed(4)), beats: bt, ketuk: rapikanKetuk(bars.ketuk, bt) || undefined, sub: A.compound ? 3 : 1, pola: rapikanPola((s.beat_map || {}).pola) || undefined, grid: { down: A.down, shift: 0 }, pre: 0 } });
        S.catatSig(); await S.muatUlang(); S.gambarUlang(); const pd = Object.keys(bars.ketuk || {}).map(i => +i + 1); S.pesan('Tempo ' + (A.steady ? '' : '±') + (+A.pulseBpm.toFixed(2)) + ' BPM.' + (pd.length ? ' Ada bar pendek 2/4 di bar ' + pd.join(' dan ') + '.' : '') + ' Cek click sambil dengar; atur penanda bagian di langkah 3.');
      } catch (er) { S.pesan(''); toast('Analisis gagal: ' + er.message, 'bad'); }
    }
    async function ubahGrid(a, v, meterBaru) {
      if (a === 'shL' || a === 'shR' || a === 'sub') return geserGrid(a, v);
      const s2 = S.lagu(), bm2 = s2.beat_map || {}, g = Object.assign({ down: 0, shift: 0 }, bm2.grid || {}, { beats: bm2.beats || 4, sub: bm2.sub || 1 });
      let A = s2.analysis; const lama = E.song;
      if (a === 'downL') g.down--; else if (a === 'downR') g.down++;
      else if (a === 'beats') { g.beats = v; g.down = 0; } else if (a === 'sub') g.sub = v;
      else if (a === 'half' || a === 'double') { S.pesan('Menganalisis ulang…'); const mono = await mixdown(E.tracks.map(t => t.buffer)); A = ringkasAnalisis(await runAnalysis(mono, { pulseBpm: A.pulseBpm * (a === 'half' ? 0.5 : 2) })); g.down = A.down; }
      const was = E.playing; if (was) Pemain.stop();
      const bars = window.mmeBars(A, g.beats, g.down, g.shift); if (!bars) return toast('Ketukan tidak terdeteksi.', 'bad');
      const k = bm2.pre || 0, barT = k ? aturPre(bars.barT.map(x => +x.toFixed(4)), 0, k) : bars.barT.map(x => +x.toFixed(4));
      const secs = lama ? petaDariWaktu(lama.sections, lama.barT, barT) : s2.sections;
      await DB.simpan('songs', { id, analysis: A, bpm: +A.pulseBpm.toFixed(2), meter: meterBaru || (g.sub === 3 ? g.beats * 3 + '/8' : g.beats + '/4'), beat_map: { mode: 'rekaman', v: 2, barT, beats: g.beats, ketuk: rapikanKetuk(bars.ketuk, g.beats) || undefined, sub: g.sub, pola: rapikanPola(bm2.pola) || undefined, grid: { down: g.down, shift: g.shift }, pre: k }, sections: secs });
      S.catatSig(); await S.muatUlang(); S.kepala(); S.gambarUlang(); S.pesan('Ketukan dihitung ulang. Cek lagi penanda bagian.');
      if (was) Pemain.main();
    }
    /** Geser click ±10 ms atau ganti ketukan kecil tanpa menghitung ulang ketukan (bar pendek yang diatur sendiri tetap). */
    async function geserGrid(a, v) {
      const bm2 = S.lagu().beat_map || {}, was = E.playing, dt = a === 'shL' ? -0.01 : a === 'shR' ? 0.01 : 0; if (was) Pemain.stop();
      const grid = Object.assign({ down: 0, shift: 0 }, bm2.grid || {}); grid.shift = +(grid.shift + dt).toFixed(3);
      await DB.simpan('songs', { id, beat_map: Object.assign({}, bm2, { mode: 'rekaman', v: 2, barT: E.song.barT.map(t => +(t + dt).toFixed(4)), grid, sub: a === 'sub' ? v : bm2.sub || 1 }) });
      S.catatSig(); await S.muatUlang(); S.kepala(); S.gambarUlang(); S.pesan(dt ? 'Click digeser.' : 'Ketukan kecil diganti.'); if (was) Pemain.main();
    }
    const gEl = $('[data-grid]', isi); if (gEl) alatGrid(gEl, Object.assign({ beats: bm.beats || 4, sub: bm.sub || 1 }, bm.grid || {}), ubahGrid);

    /* ---------- nada lagu (audio + chord) ---------- */
    let nadaBaru = nadaLagu(s);
    const nadaOut = $('[data-nadaout]', isi);
    function gambarNada() {
      const kini = nadaLagu(S.lagu()), k = S.lagu().song_key, kunci = n => (k && window.mmeTpKey ? window.mmeTpKey(k, n) : (n > 0 ? '+' + n : n ? String(n) : 'asli'));
      nadaOut.innerHTML = (k ? '<b>' + esc(k) + '</b> → ' : '') + '<b class="besar">' + esc(kunci(nadaBaru)) + '</b><small>' + esc(teksGeser(nadaBaru)) + '</small>';
      const beda = nadaBaru !== kini;
      $('[data-nadaok]', isi).hidden = !beda; $('[data-nadabatal]', isi).hidden = !beda;
      $('[data-nadawarn]', isi).hidden = Math.abs(nadaBaru) < 4 || !adaAudio;
      const c = $('[data-nadachip]', isi); c.textContent = kini ? 'Dimainkan di ' + kunci(kini) : 'Nada asli'; c.className = 'chip' + (kini ? ' ok' : '');
      $$('[data-nada]', isi).forEach(b => { b.disabled = !S.bisa || (+b.dataset.nada < 0 ? nadaBaru <= -NADA_MAKS : nadaBaru >= NADA_MAKS); });
      if (!beda) $('[data-nadainfo]', isi).textContent = kini && adaAudio && !laguSiap(id, kini) ? 'Audio di nada ini belum ada di perangkat ini; akan diproses saat lagu dibuka.' : '';
    }
    gambarNada();
    $$('[data-nada]', isi).forEach(b => b.onclick = () => { nadaBaru = rapikanNada(Math.max(-NADA_MAKS, Math.min(NADA_MAKS, nadaBaru + +b.dataset.nada))); gambarNada(); });
    $('[data-nadabatal]', isi).onclick = () => { nadaBaru = nadaLagu(S.lagu()); gambarNada(); };
    $('[data-nadaok]', isi).onclick = async e => {
      const n = nadaBaru, b = e.currentTarget, bar = $('[data-nadabar]', isi), info = $('[data-nadainfo]', isi);
      await sibuk(b, async () => {
        if (n && adaAudio) {
          const was = E.playing; if (was) Pemain.stop();
          bar.hidden = false; const t0 = performance.now();
          try {
            await siapkanNada(id, n, ab => decode(E.ctx, ab), p => { bar.firstChild.style.width = Math.round((p.i - 1) / p.n * 100) + '%'; info.textContent = 'Menggeser nada ' + p.nama + ' (' + p.i + '/' + p.n + ')…'; });
            bar.firstChild.style.width = '100%';
          } catch (er) { bar.hidden = true; info.textContent = ''; return toast('Gagal menggeser nada: ' + er.message, 'bad'); }
          info.textContent = 'Selesai dalam ' + Math.round((performance.now() - t0) / 1000) + ' detik.';
        }
        const mix = Object.assign({}, S.lagu().mix || {}); if (n) mix.nada = n; else delete mix.nada;
        await DB.simpan('songs', { id, mix });
        bar.hidden = true;
        await S.muatUlang(); S.kepala(); gambarNada();
        toast(n ? 'Lagu sekarang dimainkan ' + teksGeser(n) + '. Chord ikut berubah.' : 'Lagu kembali ke nada asli.', 'ok');
      }, n ? 'Memproses…' : 'Menyimpan…');
    };

    /* ---------- track ---------- */
    const simpanMix = debounce(async () => {
      const mix = Object.assign({}, S.lagu().mix || {}); E.tracks.forEach(t => (mix[t.id] = Object.assign({}, mix[t.id] || {}, { vol: +t.vol.toFixed(3), mute: !!t.mute, output: t.output || 'PA' }, t.pan ? { pan: +t.pan.toFixed(2) } : { pan: undefined }, { eq: t.eq || undefined })));
      await DB.simpan('songs', { id, mix });
      for (const t of E.tracks) { const r = DB.get('song_tracks', t.id); if (r && r.output !== t.output) await DB.simpan('song_tracks', { id: t.id, output: t.output }); }
      S.catatSig();
    }, 700);
    function gambarTrack() {
      const rows = trackLagu(id), box = $('[data-tracks]', isi); $('[data-nt]', isi).textContent = rows.length;
      if (!rows.length) { box.innerHTML = '<div class="kosong"><b>Belum ada audio</b>Lagu tetap bisa dimainkan dengan click & aba-aba mengikuti peta lagu. Tambahkan satu lagu utuh lalu pisahkan instrumennya, atau langsung beberapa stem.</div>'; return; }
      box.innerHTML = rows.map(r => {
        const k = E.tracks.findIndex(t => t.id === r.id), t = k >= 0 ? E.tracks[k] : null, vol = t ? t.vol : (+r.vol || 0.85), pan = !!t && Setelan.mode === 'stereo';
        return `<div class="trk ${t && t.mute ? 'bisu' : ''}" style="--c:${esc(r.color || '#7D8693')}" data-r="${r.id}">
          <span class="trk-nm"><b>${esc(r.name)}</b><small>${esc((r.file_ext || '').toUpperCase())} · ${ukuran(r.file_size)}${Berkas.ada(r.file_hash) ? '' : ' · belum diunduh'}${DEMO ? '' : r.uploaded ? '' : ' · menunggu unggah'}</small></span>
          <span class="trk-vol ${pan ? 'dua' : ''}">${pan ? '<span class="mut">Vol</span>' : ''}<input type="range" min="0" max="125" value="${Math.round(vol * 100)}" data-vol="${k}" ${t ? '' : 'disabled'} aria-label="Volume ${esc(r.name)}"><output class="num" data-db="${k}">${dB(vol)}</output>${pan ? `<span class="mut">Pan</span>${panHtml('pan', k, (t.pan || 0) * 100, r.name)}` : ''}</span>
          <span class="trk-tb">${t ? `<button class="btn kecil" data-ear="${k}" aria-pressed="${t.output === 'In-ear'}" title="Kirim ke in-ear">In-ear</button><button class="ms m" data-mute="${k}" aria-pressed="${!!t.mute}" aria-label="Mute ${esc(r.name)}">M</button><button class="ms s" data-solo="${k}" aria-pressed="${!!t.solo}" aria-label="Solo ${esc(r.name)}">S</button><button class="ms eq" data-eq="${k}" aria-pressed="${!!t.eq}" aria-label="EQ ${esc(r.name)}">EQ</button>` : ''}
          <button class="btn hantu kotak" data-ubah="${r.id}" aria-label="Ubah nama ${esc(r.name)}">${ic('pencil', 'sm')}</button><button class="btn hantu kotak" data-hapust="${r.id}" aria-label="Hapus track ${esc(r.name)}">${ic('x', 'sm')}</button></span></div>`;
      }).join('');
      const st = statusAudio(id), un = $('[data-unduh]', isi);
      un.innerHTML = st.s === 'awan' || st.s === 'sebagian' ? `<button class="btn" data-dl style="margin-top:10px">${ic('download')} Unduh audio ke perangkat (${ukuran(st.kurang)})</button>` : '';
    }
    gambarTrack();
    const box = $('[data-tracks]', isi);
    const aturPan = (k, v) => { E.setPan(+k, v); setPanUi(box, 'pan', k, E.tracks[+k].pan * 100); simpanMix(); };
    box.oninput = e => {
      if (e.target.dataset.pan != null) return aturPan(e.target.dataset.pan, e.target.value / 100);
      const k = e.target.dataset.vol; if (k == null) return; const t = E.tracks[+k]; t.vol = e.target.value / 100; $(`[data-db="${k}"]`, box).textContent = dB(t.vol); E.applyMix(); simpanMix(); if (arr) arr.segarkan();
    };
    const eqTrack = k => bukaEq({ E, k, saatUbah: () => { simpanMix(); gambarTrack(); if (arr) arr.segarkan(); } });
    box.ondblclick = e => { const p = e.target.closest('[data-pan]'); if (p) aturPan(p.dataset.pan, 0); };
    box.onclick = async e => {
      const p0 = e.target.closest('[data-pan0]'); if (p0) return aturPan(p0.dataset.pan0, 0);
      const ear = e.target.closest('[data-ear]'), m = e.target.closest('[data-mute]'), so2 = e.target.closest('[data-solo]');
      if (ear) { const k = +ear.dataset.ear, t = E.tracks[k], on = t.output !== 'In-ear'; E.setOutput(k, on ? 'In-ear' : 'PA'); ear.setAttribute('aria-pressed', on); simpanMix(); if (arr) arr.segarkan(); return; }
      if (m || so2) { const b = m || so2, t = E.tracks[+(m ? b.dataset.mute : b.dataset.solo)], on = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', on); if (m) { t.mute = on; b.closest('.trk').classList.toggle('bisu', on); } else t.solo = on; E.applyMix(); simpanMix(); if (arr) arr.segarkan(); return; }
      const eq = e.target.closest('[data-eq]'); if (eq) return eqTrack(+eq.dataset.eq);
      const ht = e.target.closest('[data-hapust]'); if (ht) { const r = DB.get('song_tracks', ht.dataset.hapust); if (await konfirmasi('Hapus track <b>' + esc(r.name) + '</b> dari lagu ini?', { bahaya: true, ok: 'Hapus track' })) { await DB.hapus('song_tracks', r.id); S.catatSig(); await S.muatUlang(); S.kepala(); S.gambarUlang(); } return; }
      const ub = e.target.closest('[data-ubah]'); if (ub) { const r = DB.get('song_tracks', ub.dataset.ubah), n = await tanya({ judul: 'Ubah nama track', label: 'Nama track', nilai: r.name }); if (n && n.trim()) { await DB.simpan('song_tracks', { id: r.id, name: n.trim().slice(0, 40), color: warnaTrack(n) }); S.catatSig(); await S.muatUlang(); gambarTrack(); if (arr) arr.ulang(); } }
    };
    $('[data-unduh]', isi).onclick = e => { const b = e.target.closest('[data-dl]'); if (b) sibuk(b, async () => { try { for (const t of trackLagu(id)) await Cloud.unduh(t); await S.muatUlang(); S.gambarUlang(); toast('Audio tersimpan di perangkat.', 'ok'); } catch (er) { toast(er.message, 'bad'); } }, 'Mengunduh…'); };
    $('[data-tambah]', isi).onchange = async e => {
      const fs = [...e.target.files]; let pos = trackLagu(id).length;
      for (const fl of fs) {
        if (fl.size > 50 * 1048576) { toast(fl.name + ' lebih dari 50 MB. Kompres dulu ke MP3/M4A.', 'bad'); continue; }
        S.pesan('Membuka ' + fl.name + '…');
        try { const ab = await fl.arrayBuffer(), buf = await decode(E.ctx, ab.slice(0)), hash = await sha256(ab); await Berkas.simpan(hash, new Blob([ab], { type: fl.type })); await DB.simpan('song_tracks', { id: uuid(), team_id: Sesi.tim, song_id: id, name: (fs.length === 1 && !pos ? 'Lagu' : namaBersih(fl.name)).slice(0, 40), color: warnaTrack(fl.name), file_hash: hash, file_ext: extDari(fl.name), file_size: fl.size, mime: fl.type, duration: +buf.duration.toFixed(2), vol: 0.85, output: 'PA', position: pos++, uploaded: false }); if (!S.lagu().duration) await DB.simpan('songs', { id, duration: +buf.duration.toFixed(2) }); }
        catch (er) { toast('Gagal membuka ' + fl.name + ': ' + (er.message || 'format tidak didukung'), 'bad'); }
      }
      S.pesan(''); S.catatSig(); await S.muatUlang(); S.kepala(); S.gambarUlang();
    };
    /* ---------- tampilan track, master, tempo main ---------- */
    let arr = null; const wArr = $('[data-arr]', isi);
    if (wArr) arr = pasangArranger(wArr, S, { saatMix: () => { gambarTrack(); simpanMix(); }, bukaEq: eqTrack });
    S.saatPeta = () => arr && arr.ulang();
    const ms = $('[data-master]', isi);
    if (ms) {
      ms.oninput = () => { simpanSetelan({ master: +ms.value }); $('[data-masterout]', isi).textContent = ms.value; Pemain.terapkanSetelan(); };
      $('[data-limiter]', isi).onclick = e => { const on = Setelan.limiter === false; simpanSetelan({ limiter: on }); Pemain.terapkanSetelan(); e.currentTarget.setAttribute('aria-pressed', on); };
    }
    const tt = $('[data-tempotim]', isi);
    function gambarTempo() {
      if (!tt) return; const tim = tempoLagu(S.lagu()), kini = Pemain.tempo(), bpm = +S.lagu().bpm || 0, teks = p => p + '%' + (bpm ? ' · ' + (bpm * p / 100).toFixed(1).replace('.0', '') + ' BPM' : '');
      const c = $('[data-tempochip]', isi); c.textContent = 'Tim: ' + teks(tim); c.className = 'chip' + (tim !== 100 ? ' ok' : '');
      tt.hidden = kini === tim; tt.textContent = kini === 100 ? 'Kembalikan tempo tim ke asli' : 'Pakai ' + kini + '% untuk tim';
      $('[data-tempoinfo]', isi).textContent = kini === tim ? 'Atur dengan tombol Tempo − + di bilah bawah. Nada tidak berubah, dan hanya berlaku di perangkat ini sampai disimpan.' : 'Sekarang dimainkan di ' + teks(kini) + ' hanya di perangkat ini.';
    }
    if (tt) tt.onclick = async () => { const kini = Pemain.tempo(), mix = Object.assign({}, S.lagu().mix || {}); if (kini !== 100) mix.tempo = kini; else delete mix.tempo; await DB.simpan('songs', { id, mix }); S.catatSig(); gambarTempo(); toast(kini === 100 ? 'Tempo tim kembali ke asli.' : 'Tim memainkan lagu ini di ' + kini + '%.', 'ok'); };
    gambarTempo(); const lepasTempo = bus.on('tempo', gambarTempo);
    const elRedam = $('[data-redam]', isi); let redam = 1;
    S.frame = i => {
      if (arr) arr.frame(i);
      if (elRedam) { redam = Math.min(E.redam, redam + (1 - redam) * 0.05); const db = 20 * Math.log10(redam), t = db < -0.3 ? '−' + (-db).toFixed(1) + ' dB' : ''; if (elRedam.textContent !== t) elRedam.textContent = t; }
    };
    S.saatData = () => { gambarTrack(); gambarTempo(); if (arr) arr.segarkan(); if ($('[data-nadaok]', isi).hidden) nadaBaru = nadaLagu(S.lagu()); gambarNada(); return 'tahan'; };
    return () => { lepasTempo(); if (arr) arr.lepas(); };
  }
};

/** Jendela "atur ketukan 1 di gelombang": gelombang diperbesar, garis ketukan & bar, penanda kuning "1" yang bisa digeser. */
function aturDiGelombang(S, state, simpan) {
  const E = S.E, tracks = E.tracks; if (!tracks.length) return;
  const d = dialog({ judul: 'Atur ketukan 1 di gelombang', lebar: 980, isi: `<p class="mut kecil" style="margin-top:0">Geser penanda kuning <b>1</b> ke awal ketukan pertama lagu (biasanya pukulan drum atau chord pertama). Garis tipis = ketukan, garis tebal = awal bar.</p>
    <div class="b1-wadah"><canvas class="b1-cv" data-cv aria-label="Gelombang awal lagu dengan garis ketukan"></canvas></div>
    <div class="b1-alat"><span class="num" data-info></span><span class="spasi"></span>
      <button class="btn kecil" data-z="1.5">${ic('zoom-out', 'sm')}</button><button class="btn kecil" data-z="0.67">${ic('zoom-in', 'sm')}</button>
      <button class="btn kecil" data-g="-0.01">−10 ms</button><button class="btn kecil" data-g="0.01">+10 ms</button><button class="btn kecil" data-g="beat-">−1 ketukan</button><button class="btn kecil" data-g="beat+">+1 ketukan</button></div>`,
    kaki: '<button class="btn" data-tutup>Batal</button><button class="btn" data-dengar>' + ic('play', 'sm') + ' Terapkan & dengar</button><button class="btn utama" data-ok>Terapkan</button>' });
  const cv = d.el.querySelector('[data-cv]'); let b1 = state.beat1, span = 8, v0 = Math.max(0, b1 - 2), seret = false;
  const beatDur = () => 60 / state.bpm, bt = beatsDari(state.meter), sr = tracks[0].buffer.sampleRate, len = Math.max(...tracks.map(t => t.buffer.length));
  function gambar() {
    const dpr = Math.min(2, devicePixelRatio || 1), w = cv.clientWidth || 800, h = cv.clientHeight || 260; cv.width = w * dpr; cv.height = h * dpr;
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = '#16191E'; g.fillRect(0, 0, w, h);
    const x = t => (t - v0) / span * w, mid = h / 2 + 10;
    g.fillStyle = '#E3B341';
    for (let px = 0; px < w; px++) { const a = Math.floor((v0 + px / w * span) * sr), b = Math.min(len, Math.floor((v0 + (px + 1) / w * span) * sr)); let mx = 0; for (const t of tracks) { const ch = t.buffer.getChannelData(0); for (let i = Math.max(0, a); i < Math.min(ch.length, b); i += 2) { const v = Math.abs(ch[i]); if (v > mx) mx = v; } } const hh = Math.min(1, mx) * (h / 2 - 26); g.fillRect(px, mid - hh, 1, Math.max(1, hh * 2)); }
    const bd = beatDur(); g.font = '600 11px "Barlow Condensed", sans-serif';
    for (let k = Math.floor((v0 - b1) / bd) - 1; b1 + k * bd <= v0 + span; k++) { const t = b1 + k * bd, xx = x(t); if (xx < 0) continue; const awalBar = ((k % bt) + bt) % bt === 0; g.fillStyle = awalBar ? 'rgba(230,233,238,.75)' : 'rgba(230,233,238,.22)'; g.fillRect(Math.round(xx), 20, awalBar ? 2 : 1, h - 20); g.fillStyle = '#A8B0BC'; g.fillText(String((((k % bt) + bt) % bt) + 1), xx + 3, 14); }
    const xb = x(b1); g.fillStyle = '#E3B341'; g.fillRect(Math.round(xb) - 1, 0, 3, h); g.beginPath(); g.roundRect ? g.roundRect(xb - 11, 0, 22, 20, 4) : g.rect(xb - 11, 0, 22, 20); g.fill(); g.fillStyle = '#16191E'; g.font = '700 14px "Barlow Condensed", sans-serif'; g.fillText('1', xb - 3, 15);
    d.el.querySelector('[data-info]').textContent = 'Ketukan 1 di ' + fmtPresisi(b1) + ' · ' + state.bpm + ' BPM · ' + state.meter;
  }
  const tDi = e => { const r = cv.getBoundingClientRect(); return v0 + (e.clientX - r.left) / r.width * span; };
  cv.addEventListener('pointerdown', e => { const t = tDi(e), r = cv.getBoundingClientRect(); if (Math.abs((t - b1) / span * r.width) < 16 || e.clientY - r.top < 24) { seret = true; cv.setPointerCapture(e.pointerId); } });
  cv.addEventListener('pointermove', e => { if (seret) { b1 = Math.max(0, tDi(e)); gambar(); } else { const r = cv.getBoundingClientRect(); cv.style.cursor = Math.abs((tDi(e) - b1) / span * r.width) < 16 ? 'ew-resize' : 'default'; } });
  cv.addEventListener('pointerup', () => { seret = false; });
  cv.addEventListener('wheel', e => { e.preventDefault(); v0 = Math.max(0, v0 + (e.deltaX || e.deltaY) / 800 * span); gambar(); }, { passive: false });
  d.el.addEventListener('click', async e => {
    const z = e.target.closest('[data-z]'); if (z) { const c = v0 + span / 2; span = Math.max(1, Math.min(30, span * +z.dataset.z)); v0 = Math.max(0, c - span / 2); gambar(); }
    const gg = e.target.closest('[data-g]'); if (gg) { const v = gg.dataset.g; b1 = Math.max(0, b1 + (v === 'beat-' ? -beatDur() : v === 'beat+' ? beatDur() : +v)); if (b1 < v0 || b1 > v0 + span) v0 = Math.max(0, b1 - span / 4); gambar(); }
    if (e.target.closest('[data-ok]') || e.target.closest('[data-dengar]')) { const dengar = !!e.target.closest('[data-dengar]'); state.beat1 = b1; d.tutup(); await simpan('Ketukan 1 di ' + fmtPresisi(b1) + '.'); S.gambarUlang(); if (dengar) { E.jumpTo(0); Pemain.main(); } }
  });
  requestAnimationFrame(gambar); new ResizeObserver(() => cv.isConnected && gambar()).observe(cv);
}
