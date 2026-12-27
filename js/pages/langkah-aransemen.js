/* Langkah 5 — Aransemen: iringan otomatis dari chart (instrumen virtual), susun ulang bagian jadi lagu baru, rekam track, unduh hasil. */
import { DB } from '../core/db.js';
import { Pemain } from '../core/pemain.js';
import { esc, uuid, lokal, debounce, $, $$ } from '../core/util.js';
import { ic } from '../core/ikon.js';
import { toast, konfirmasi, tanya } from '../core/ui.js';
import { pergi } from '../core/router.js';
import { warnaBagian } from '../core/peta.js';
import { trackLagu } from './bersama.js';
import { GAYA, TRACK, VARIAN, varianOtomatis, barDariLagu, buatIringan, celahVokal, keMidi } from '../core/iringan.js';
import { renderTrack } from '../core/instrumen.js';
import { simpanSusunan, simpanAudio, renderMix, keWav, namaUrut } from '../core/susun.js';
import { bukaPerekam, daftarMasukan, jedaOtomatis } from '../core/rekam.js';

const F = { cari: (c, n) => window.mmeFindBlock(c, n), linimasa: (b, n) => window.mmeLinimasa(b, n) };
const unduh = (blob, nama) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nama.replace(/[^\p{L}\p{N}\s._-]/gu, '').trim() || 'lagu'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000); };

export const LangkahAransemen = {
  render(S) {
    const { id, isi, E, bisa } = S, so = S.song;
    if (!so) { isi.innerHTML = `<div class="info warn">${ic('cloud-off')}<div>${esc(S.galat || 'Lagu belum termuat.')}</div></div>`; return; }
    const s = () => S.lagu(), ir0 = (s().mix || {}).iringan || {}, chart = window.mmeParseChart(s().chart || '');
    const ir = { gaya: GAYA[ir0.gaya] ? ir0.gaya : 'poppunk', pakai: Array.isArray(ir0.pakai) ? ir0.pakai.filter(k => TRACK[k]) : null, varian: Object.assign({}, ir0.varian), id: ir0.id || {} };
    if (!ir.pakai) ir.pakai = GAYA[ir.gaya].track.slice();
    const ke = {}, secs = so.sections.map(x => { const d = String(x.name).toLowerCase().replace(/\s*\d+$/, ''); ke[d] = (ke[d] || 0) + 1; return { x, oto: varianOtomatis(x.name, ke[d]) }; });
    const tanpaChord = so.sections.filter(x => { const b = F.cari(chart, x.name); return !F.linimasa(b, x.bars).length; }).map(x => x.name);
    let urut = so.sections.map((x, k) => ({ k, naik: 0 })), kerja = false, contoh = null, rek = null, lepas = false;

    isi.innerHTML = `<div class="st-grid">
      <section class="panel" aria-labelledby="h-ir"><div class="panel-kepala"><h3 id="h-ir">Iringan otomatis</h3></div>
        <p class="mut kecil">Aplikasi memainkan chord dari langkah 2 dengan instrumen virtual, lalu hasilnya masuk sebagai track biasa.</p>
        ${tanpaChord.length ? `<div class="info warn">${ic('triangle-alert')}<div>${tanpaChord.length === so.sections.length ? 'Lagu ini belum punya chord yang cocok dengan penanda bagian. Isi dulu di langkah <b>Chord & Lirik</b>.' : 'Tanpa chord, jadi hanya drum: <b>' + esc(tanpaChord.join(', ')) + '</b>.'}</div></div>` : ''}
        <label class="f"><span>Gaya</span><select class="in" data-gaya ${bisa ? '' : 'disabled'}>${Object.keys(GAYA).map(k => `<option value="${k}" ${k === ir.gaya ? 'selected' : ''}>${esc(GAYA[k].nama)}</option>`).join('')}</select></label>
        <p class="mut kecil" data-gayaket style="margin:6px 0 10px"></p>
        <div class="ar-pilih" data-alat></div>
        <details class="sub-panel"><summary>Atur iringan per bagian</summary><div class="ar-var" style="margin-top:10px">${secs.map(({ x, oto }, k) => `<label class="f"><span>${esc(x.name)} <small class="mut">${x.bars} bar</small></span><select class="in" data-var="${k}" ${bisa ? '' : 'disabled'}>${Object.keys(VARIAN).map(v => `<option value="${v}" ${(ir.varian[k] || '') === v ? 'selected' : ''}>${v ? esc(VARIAN[v]) : 'Otomatis · ' + esc(VARIAN[oto].replace(/ \(.*/, ''))}</option>`).join('')}</select></label>`).join('')}</div></details>
        <label class="baris-tg" style="display:flex;gap:10px;align-items:center;min-height:44px;margin-top:8px"><input type="checkbox" data-diamkan ${ir0.diamkan === false ? '' : 'checked'}> <span>Diamkan track lain selain Vokal</span></label>
        <div class="alat-chart" style="margin:10px 0 0"><button class="btn utama" data-buat ${bisa ? '' : 'disabled'}>${ic('wand-sparkles')} Buat iringan</button><button class="btn" data-contoh>${ic('volume-2')} Dengar contoh 8 bar</button><button class="btn" data-midi title="Buka di Logic, FL Studio, Cubase, dan lain-lain">${ic('download')} MIDI</button>${Object.keys(ir.id).length ? `<button class="btn hantu" data-hapusir ${bisa ? '' : 'disabled'}>${ic('trash-2')} Hapus iringan</button>` : ''}</div>
        <div class="ar-maju" data-maju hidden role="status"><span class="kecil" data-mt></span><div class="rel"><i data-mb></i></div></div>
      </section>
      <section class="panel" aria-labelledby="h-su"><div class="panel-kepala"><h3 id="h-su">Susun ulang bagian</h3><button class="btn hantu" data-ulang>${ic('rotate-ccw', 'sm')} Urutan asli</button></div>
        <p class="mut kecil">Pindahkan, gandakan, atau buang bagian. Hasilnya disimpan sebagai <b>lagu baru</b>; lagu ini tidak berubah. Chord, lirik, click, dan aba-aba ikut. Nada +1 = naik setengah nada.</p>
        <ol class="ar-daftar" data-urut></ol>
        <div class="alat-chart" style="margin:12px 0 0"><button class="btn utama" data-susun ${bisa ? '' : 'disabled'}>${ic('save')} Simpan sebagai lagu baru</button><span class="mut kecil" data-panjang></span></div>
        <div class="ar-maju" data-maju2 hidden role="status"><span class="kecil" data-mt></span><div class="rel"><i data-mb></i></div></div>
      </section>
      <section class="panel" aria-labelledby="h-re"><div class="panel-kepala"><h3 id="h-re">Rekam track</h3></div>
        <p class="mut kecil">Rekam vokal atau alat musik sambil lagu jalan. Pakai headphone supaya suara lagu tidak ikut terekam.</p>
        <div class="kisi2" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px"><label class="f"><span>Masukan</span><select class="in" data-mic><option value="">Mikrofon bawaan</option></select></label>
          <label class="f"><span>Mulai dari</span><select class="in" data-dari>${so.sections.map((x, k) => `<option value="${k}">${esc(x.name)}</option>`).join('')}</select></label>
          <label class="f"><span>Geser hasil (ms)</span><input class="in num" type="number" step="5" min="-300" max="500" data-geserrek value="${+lokal.get('mme-rekam-geser', 0) || 0}"></label></div>
        <div class="ar-meter" style="margin:12px 0" aria-hidden="true"><i data-lv></i></div>
        <div class="alat-chart" style="margin:0"><button class="btn sorot" data-rekam ${bisa ? '' : 'disabled'}>${ic('mic')} Rekam</button><span class="mut kecil" data-rekinfo role="status">Hasil terdengar terlambat? Isi Geser hasil dengan angka lebih besar, lalu rekam lagi.</span></div>
      </section>
      <section class="panel" aria-labelledby="h-un"><div class="panel-kepala"><h3 id="h-un">Unduh hasil</h3></div>
        <p class="mut kecil">Gabungan semua track yang menyala, dengan volume, pan, EQ, dan otomasi yang sekarang. Click dan aba-aba tidak ikut.</p>
        <button class="btn" data-wav ${E.tracks.length ? '' : 'disabled'}>${ic('download')} Unduh WAV</button>
        <div class="ar-maju" data-maju3 hidden role="status"><span class="kecil" data-mt></span><div class="rel"><i data-mb></i></div></div>
      </section></div>`;

    const maju = (sel, teks, p) => { const k = $(sel, isi); if (!k) return; k.hidden = !teks; $('[data-mt]', k).textContent = teks || ''; $('[data-mb]', k).style.width = Math.round((p || 0) * 100) + '%'; };
    const kunci = on => { kerja = on; $$('button', isi).forEach(b => { if (on) { b.dataset.off = b.disabled ? '1' : ''; b.disabled = true; } else b.disabled = b.dataset.off === '1'; }); };
    const jalankan = async (sel, fn) => { if (kerja) return; kunci(true); try { await fn(); } catch (e) { toast(e.message || 'Gagal.', 'bad'); } finally { if (!lepas) { maju(sel); kunci(false); } } };
    S.saatData = () => (kerja || rek ? 'tahan' : undefined);

    /* ---------- iringan ---------- */
    function gambarAlat() { const G = GAYA[ir.gaya]; $('[data-gayaket]', isi).textContent = G.ket + (so.bpm ? ' Lagu ini ' + Math.round(so.bpm) + ' BPM.' : ''); $('[data-alat]', isi).innerHTML = G.track.concat(G.plus).map(k => `<label><input type="checkbox" data-alat1="${k}" ${ir.pakai.includes(k) ? 'checked' : ''} ${bisa ? '' : 'disabled'}> ${esc(TRACK[k].nama)}</label>`).join(''); }
    gambarAlat();
    $('[data-gaya]', isi).onchange = e => { ir.gaya = e.target.value; ir.pakai = GAYA[ir.gaya].track.slice(); gambarAlat(); };
    const semuaBar = () => barDariLagu(so, chart, F, ir.varian), celah = bars => { const v = E.tracks.find(t => /vok|voc|vox/i.test(t.name) && t.buffer); return v ? celahVokal(v.buffer, bars) : null; };
    const cekPakai = () => { if (!ir.pakai.length) throw new Error('Pilih minimal satu instrumen.'); if (tanpaChord.length === so.sections.length && ir.pakai.every(k => k !== 'drum' && k !== 'marching')) throw new Error('Isi chord dulu di langkah Chord & Lirik.'); };
    const berhentiContoh = () => { if (contoh) { try { contoh.stop(); } catch (e) { } contoh = null; const b = $('[data-contoh]', isi); if (b) b.innerHTML = ic('volume-2') + ' Dengar contoh 8 bar'; } };

    async function buat() {
      cekPakai(); if (E.playing) Pemain.stop(); berhentiContoh();
      const bars = semuaBar(), not = buatIringan(bars, ir.gaya, ir.pakai, { seed: 43, celah: celah(bars) }), L = ir.pakai.filter(k => not[k] && not[k].length), dur = so.barT[so.total] + 2.5, baru = {};
      let i = 0; for (const k of L) {
        maju('[data-maju]', 'Memainkan ' + TRACK[k].nama + ' (' + (i + 1) + ' dari ' + L.length + ')… Jangan tutup halaman ini.', (i + .3) / L.length);
        const b = await renderTrack(k, not[k], dur), a = await simpanAudio(b), lama = ir.id[k] && DB.get('song_tracks', ir.id[k]);
        const r = lama && !lama.deleted_at ? { id: lama.id } : { id: uuid(), team_id: s().team_id, song_id: id, name: TRACK[k].nama, color: TRACK[k].warna, vol: .85, output: 'PA', position: trackLagu(id).length };
        await DB.simpan('song_tracks', Object.assign(r, a)); baru[k] = r.id; i++; maju('[data-maju]', 'Selesai ' + TRACK[k].nama + '.', i / L.length);
      }
      for (const k in ir.id) if (!baru[k] && DB.get('song_tracks', ir.id[k])) await DB.hapus('song_tracks', ir.id[k]);
      const mix = Object.assign({}, s().mix || {}), diamkan = $('[data-diamkan]', isi).checked, punya = new Set(Object.values(baru));
      if (diamkan) for (const t of trackLagu(id)) if (!punya.has(t.id) && !/vok|voc|vox|rekam/i.test(t.name)) mix[t.id] = Object.assign({ vol: t.vol != null ? +t.vol : .85, output: t.output || 'PA' }, mix[t.id], { mute: true });
      mix.iringan = { gaya: ir.gaya, pakai: ir.pakai, varian: ir.varian, id: baru, diamkan }; await DB.simpan('songs', { id, mix });
      maju('[data-maju]', 'Memuat track baru…', 1); S.catatSig(); await S.muatUlang(); toast(L.length + ' track iringan masuk ke lagu.', 'ok'); if (!lepas) S.gambarUlang();
    }
    async function dengar() {
      if (contoh) return berhentiContoh(); cekPakai(); if (E.playing) Pemain.stop();
      const bars = semuaBar(), sec = E.secOf ? E.secOf(E.cursor || 0) : so.sections[0], a = Math.min(sec.start, Math.max(0, bars.length - 8)), P = bars.slice(a, a + 8), t0 = P[0].t, cl = (celah(bars) || []).slice(a, a + 8); P.forEach(b => { b.t -= t0; });
      const not = buatIringan(P, ir.gaya, ir.pakai, { seed: 43, celah: cl.length ? cl : null }), L = ir.pakai.filter(k => not[k].length), dur = P[P.length - 1].t + P[P.length - 1].d + 1.5, B = []; let i = 0;
      for (const k of L) { maju('[data-maju]', 'Menyiapkan contoh dari ' + sec.name + ': ' + TRACK[k].nama + '…', i++ / L.length); B.push(await renderTrack(k, not[k], dur)); }
      if (lepas) return; await E.ctx.resume(); const g = E.ctx.createGain(); g.gain.value = .55; g.connect(E.ctx.destination); const src = B.map(b => { const x = E.ctx.createBufferSource(); x.buffer = b; x.connect(g); return x; }), t = E.ctx.currentTime + .1; src.forEach(x => x.start(t));
      contoh = { stop: () => src.forEach(x => x.stop()) }; src[0].onended = berhentiContoh; setTimeout(() => { const b = $('[data-contoh]', isi); if (b && contoh) b.innerHTML = ic('square') + ' Berhenti'; }, 0);
    }

    /* ---------- susun ---------- */
    const wU = $('[data-urut]', isi);
    function gambarUrut() {
      const nama = namaUrut(urut.map(u => so.sections[u.k].name));
      wU.innerHTML = urut.map((u, j) => { const x = so.sections[u.k]; return `<li style="--w:${warnaBagian(x.name)}"><span class="nm"><b>${esc(nama[j])}</b><small>${x.bars} bar${nama[j] !== x.name ? ' · dari ' + esc(x.name) : ''}</small></span><span class="ak">
        <select class="in" data-naik="${j}" aria-label="Ganti nada ${esc(nama[j])}" title="Naik atau turun nada (1 = setengah nada)">${[-3, -2, -1, 0, 1, 2, 3].map(n => `<option value="${n}" ${n === (u.naik | 0) ? 'selected' : ''}>Nada ${n ? (n > 0 ? '+' : '−') + Math.abs(n) : '0'}</option>`).join('')}</select>
        <button class="btn hantu kotak" data-atas="${j}" ${j ? '' : 'disabled'} aria-label="Naikkan ${esc(nama[j])}">${ic('arrow-up', 'sm')}</button><button class="btn hantu kotak" data-bawah="${j}" ${j < urut.length - 1 ? '' : 'disabled'} aria-label="Turunkan ${esc(nama[j])}">${ic('arrow-down', 'sm')}</button>
        <button class="btn hantu kotak" data-ganda="${j}" aria-label="Gandakan ${esc(nama[j])}">${ic('copy', 'sm')}</button><button class="btn hantu kotak" data-buang="${j}" ${urut.length > 1 ? '' : 'disabled'} aria-label="Buang ${esc(nama[j])}">${ic('x', 'sm')}</button></span></li>`; }).join('');
      const d = urut.reduce((a, u) => a + so.barT[so.sections[u.k].end] - so.barT[so.sections[u.k].start], 0); $('[data-panjang]', isi).textContent = urut.length + ' bagian · ' + Math.floor(d / 60) + ':' + String(Math.round(d % 60)).padStart(2, '0');
    }
    gambarUrut();
    wU.onchange = e => { const n = e.target.dataset.naik; if (n != null) urut[+n].naik = +e.target.value; };
    async function simpanSusun() {
      const asli = urut.length === so.sections.length && urut.every((u, k) => u.k === k && !u.naik); if (asli && !(await konfirmasi('Urutannya masih sama dengan lagu asli. Tetap simpan salinannya?', { ok: 'Simpan salinan' }))) return;
      const judul = await tanya({ judul: 'Simpan sebagai lagu baru', label: 'Judul', nilai: s().title.replace(/ \(Aransemen.*\)$/, '') + ' (Aransemen)' }); if (!judul || !judul.trim()) return;
      if (E.playing) Pemain.stop(); const baru = await simpanSusunan({ E, row: s(), urut, judul: judul.trim(), kabar: ({ i, n, nama }) => maju('[data-maju2]', 'Menyusun ' + nama + ' (' + i + ' dari ' + n + ')…', (i - .5) / n) });
      toast('Lagu "' + judul.trim() + '" tersimpan.', 'ok'); pergi('/lagu/' + baru + '/aransemen');
    }

    /* ---------- rekam ---------- */
    const isiMic = async () => { const L = await daftarMasukan(), m = $('[data-mic]', isi), v = lokal.get('mme-mic', ''); if (m && L.some(d => d.label)) m.innerHTML = L.map(d => `<option value="${esc(d.deviceId)}" ${d.deviceId === v ? 'selected' : ''}>${esc(d.label || 'Masukan')}</option>`).join(''); }; isiMic();
    async function rekam() {
      const b = $('[data-rekam]', isi), info = $('[data-rekinfo]', isi);
      if (rek) return selesaiRekam();
      if (Pemain.tempo() !== 100) return toast('Kembalikan tempo ke 100% dulu supaya rekaman pas dengan lagu.', 'bad');
      if (E.playing) Pemain.stop(); berhentiContoh(); await E.ctx.resume(); const P = await bukaPerekam(E.ctx, $('[data-mic]', isi).value); isiMic();
      E.loop = null; E.cursor = so.sections[+$('[data-dari]', isi).value || 0].start; rek = { P, asal: null }; P.mulai(); await Pemain.main();
      b.innerHTML = ic('square') + ' Selesai rekam'; b.classList.add('bahaya'); info.textContent = 'Merekam… tekan Selesai rekam kalau sudah.';
    }
    async function selesaiRekam() {
      const r = rek; if (!r) return; rek = null; r.P.berhenti(); if (E.playing) Pemain.stop(); const b = $('[data-rekam]', isi), info = $('[data-rekinfo]', isi); if (b) { b.innerHTML = ic('mic') + ' Rekam'; b.classList.remove('bahaya'); }
      const geser = jedaOtomatis(E.ctx) + (+$('[data-geserrek]', isi).value || 0) / 1000, h = r.asal == null ? null : r.P.hasil(r.asal, Math.max(so.barT[so.total] + 2, 1), geser); r.P.tutup();
      if (!h || h.puncak < .003) { info.textContent = 'Tidak ada suara yang terekam. Periksa pilihan Masukan.'; return; }
      info.textContent = 'Menyimpan rekaman…'; const n = trackLagu(id).filter(t => /^Rekaman/.test(t.name)).length + 1;
      await DB.simpan('song_tracks', Object.assign({ id: uuid(), team_id: s().team_id, song_id: id, name: 'Rekaman ' + n, color: '#539BF5', vol: .85, output: 'PA', position: trackLagu(id).length }, await simpanAudio(h.buf)));
      S.catatSig(); await S.muatUlang(); toast('Rekaman ' + n + ' masuk sebagai track' + (h.puncak > .98 ? '. Suaranya pecah, kecilkan gain mic.' : '.'), h.puncak > .98 ? 'bad' : 'ok'); if (!lepas) S.gambarUlang();
    }
    S.frame = () => {
      if (!rek) return; const lv = $('[data-lv]', isi); if (lv) { lv.style.width = Math.min(100, Math.pow(rek.P.level, .5) * 100) + '%'; lv.className = rek.P.level > .95 ? 'merah' : ''; }
      const p = E.pos(); if (rek.asal == null && p && p.kind === 'song') rek.asal = p.t0 - so.barT[p.bar]; if (rek.asal != null && !E.playing) selesaiRekam().catch(e => toast(e.message, 'bad'));
    };
    const simpanGeser = debounce(v => lokal.set('mme-rekam-geser', v), 400);
    $('[data-geserrek]', isi).oninput = e => simpanGeser(+e.target.value || 0); $('[data-mic]', isi).onchange = e => lokal.set('mme-mic', e.target.value);

    isi.addEventListener('change', e => { const t = e.target; if (t.dataset.alat1) { ir.pakai = ir.pakai.filter(k => k !== t.dataset.alat1); if (t.checked) ir.pakai.push(t.dataset.alat1); } if (t.dataset.var != null) { if (t.value) ir.varian[t.dataset.var] = t.value; else delete ir.varian[t.dataset.var]; } });
    isi.addEventListener('click', async e => {
      const b = e.target.closest('button'); if (!b) return; const D = b.dataset;
      if (b.matches('[data-buat]')) return jalankan('[data-maju]', buat);
      if (b.matches('[data-contoh]')) return contoh ? berhentiContoh() : jalankan('[data-maju]', dengar);
      if (b.matches('[data-midi]')) { try { cekPakai(); const bars = semuaBar(); unduh(new Blob([keMidi(buatIringan(bars, ir.gaya, ir.pakai, { seed: 43, celah: celah(bars) }), bars)], { type: 'audio/midi' }), s().title + ' - iringan.mid'); } catch (er) { toast(er.message, 'bad'); } return; }
      if (b.matches('[data-hapusir]')) { if (!(await konfirmasi('Hapus semua track iringan otomatis dari lagu ini?', { bahaya: true, ok: 'Hapus iringan' }))) return; for (const k in ir.id) if (DB.get('song_tracks', ir.id[k])) await DB.hapus('song_tracks', ir.id[k]); const mix = Object.assign({}, s().mix || {}); delete mix.iringan; if (ir0.diamkan !== false) for (const t of trackLagu(id)) if (mix[t.id] && mix[t.id].mute) mix[t.id] = Object.assign({}, mix[t.id], { mute: false }); await DB.simpan('songs', { id, mix }); S.catatSig(); await S.muatUlang(); S.gambarUlang(); return; }
      if (b.matches('[data-susun]')) return jalankan('[data-maju2]', simpanSusun);
      if (b.matches('[data-ulang]')) { urut = so.sections.map((x, k) => ({ k, naik: 0 })); return gambarUrut(); }
      if (b.matches('[data-rekam]')) { try { await rekam(); } catch (er) { rek = null; toast(er.message, 'bad'); } return; }
      if (b.matches('[data-wav]')) return jalankan('[data-maju3]', async () => { maju('[data-maju3]', 'Menggabungkan track…', .4); const m = await renderMix(E); maju('[data-maju3]', 'Menulis berkas…', .9); unduh(keWav(m), s().title + '.wav'); });
      const pindah = (a, z) => { const [u] = urut.splice(a, 1); urut.splice(z, 0, u); gambarUrut(); const f = $(`[data-${a < z ? 'bawah' : 'atas'}="${z}"]`, wU); if (f) f.focus(); };
      if (D.atas != null) return pindah(+D.atas, +D.atas - 1); if (D.bawah != null) return pindah(+D.bawah, +D.bawah + 1);
      if (D.ganda != null) { urut.splice(+D.ganda + 1, 0, Object.assign({}, urut[+D.ganda])); return gambarUrut(); }
      if (D.buang != null) { urut.splice(+D.buang, 1); return gambarUrut(); }
    });
    return () => { lepas = true; berhentiContoh(); if (rek) { rek.P.tutup(); rek = null; } };
  }
};
