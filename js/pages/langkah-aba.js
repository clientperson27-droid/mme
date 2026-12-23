/* Langkah 4 — Klik & Aba-aba: setelan click/aba-aba perangkat ini + pilihan aba-aba dan click per bagian lagu ini. */
import { DB } from '../core/db.js';
import { Pemain } from '../core/pemain.js';
import { setSections, cueKey } from '../core/engine.js';
import { Setelan, simpanSetelan } from '../core/setelan.js';
import { PILIHAN_ABA, bersihBagian, warnaBagian, nomorBar } from '../core/peta.js';
import { esc, bus, $, $$ } from '../core/util.js';
import { ic } from '../core/ikon.js';
import { toast } from '../core/ui.js';
import { paketKini } from '../core/suara.js';
import { POLA, polaCocok } from '../core/pola.js';

const NAMA_ABA = Object.fromEntries(PILIHAN_ABA);

export const LangkahAba = {
  render(S) {
    const { id, isi, E, bisa } = S, so = S.song;
    if (!so) { isi.innerHTML = `<div class="info warn">${ic('cloud-off')}<div>${esc(S.galat || 'Lagu belum termuat.')}</div></div>`; return; }
    isi.innerHTML = `<div class="st-grid aba">
      <section class="panel"><h3>Perangkat ini</h3><p class="mut kecil">Berlaku untuk semua lagu di perangkat ini. Sama dengan tombol Click & Aba-aba di bilah bawah.</p>
        <div class="form" style="margin-top:8px">
          <div class="baris-set"><button class="btn tg-btn" data-tg="klikOn" aria-pressed="${Setelan.klikOn !== false}">Click</button><input type="range" min="0" max="100" value="${Setelan.klik}" data-vol="klik" aria-label="Volume click"><output class="num" data-o="klik">${Setelan.klik}</output></div>
          <div class="baris-set"><button class="btn tg-btn" data-tg="cues" aria-pressed="${!!Setelan.cues}">Aba-aba</button><input type="range" min="0" max="100" value="${Setelan.aba}" data-vol="aba" aria-label="Volume aba-aba"><output class="num" data-o="aba">${Setelan.aba}</output></div>
          <div class="form-2"><label class="f"><span>Suara aba-aba</span><select class="in" data-bahasa>${paketKini() && Object.keys(paketKini().aba).length ? `<option value="paket" ${Setelan.suaraAba === 'paket' ? 'selected' : ''}>Paket saya</option>` : ''}<option value="en" ${Setelan.suaraAba !== 'paket' && Setelan.bahasa !== 'id' ? 'selected' : ''}>Inggris (bawaan)</option><option value="id" ${Setelan.suaraAba !== 'paket' && Setelan.bahasa === 'id' ? 'selected' : ''}>Indonesia (bawaan)</option></select></label>
            <label class="f"><span>Suara click</span><select class="in" data-klikset><option value="bawaan">Bawaan</option>${Object.keys((paketKini() || { klik: {} }).klik).map(j => `<option value="${esc(j)}" ${Setelan.suaraKlik === j ? 'selected' : ''}>${esc(j)}</option>`).join('')}</select></label></div>
          <div class="form-2">
            <label class="f"><span>Count-in sebelum lagu</span><select class="in" data-ci>${[0, 1, 2].map(n => `<option value="${n}" ${+Setelan.countIn === n ? 'selected' : ''}>${n ? n + ' bar' : 'Tanpa'}</option>`).join('')}</select></label></div>
          <div class="form-2"><label class="f"><span>Gaya aba-aba</span><select class="in" data-gaya><option value="kata" ${Setelan.gayaAba !== 'katahitung' ? 'selected' : ''}>Nama saja ("Chorus")</option><option value="katahitung" ${Setelan.gayaAba === 'katahitung' ? 'selected' : ''}>Nama + hitungan penuh ("Chorus… 1, 2, 3, 4")</option></select></label>
            <label class="f"><span>Suara hitungan count-in</span><select class="in" data-hs><option value="true" ${Setelan.hitungSuara !== false ? 'selected' : ''}>Click + suara 1-2-3-4</option><option value="false" ${Setelan.hitungSuara === false ? 'selected' : ''}>Click saja</option></select></label></div>
          <label class="tg-baris"><input type="checkbox" data-sub ${Setelan.sub ? 'checked' : ''}> Bunyikan ketukan kecil (1/8 atau triol) bila lagu memakainya</label>
          <p class="mut kecil" style="margin:0">${paketKini() ? 'Paket suara: ' + esc(paketKini().nama) + '. ' : ''}<a href="#/pengaturan?b=click">${paketKini() ? 'Ganti paket suara' : 'Pasang rekaman suara & click sendiri'}</a> di Pengaturan.</p>
          <p class="mut kecil" style="margin:0">Click & aba-aba keluar di ${Setelan.mode === 'split' ? 'telinga ' + (Setelan.swap ? 'kanan' : 'kiri') + ' (mode Split)' : 'kedua telinga (mode Stereo)'}. Ubah di <a href="#/pengaturan">Pengaturan → Output</a>.</p></div></section>
      <section class="panel"><div class="panel-kepala"><h3>Per bagian · lagu ini</h3>
          ${bisa ? `<div class="aksi"><button class="btn kecil" data-semua="auto">Aba-aba otomatis semua</button><button class="btn kecil" data-semua="none">Tanpa aba-aba</button><button class="btn kecil" data-semua="klik">Click nyala semua</button></div>` : ''}</div>
        <p class="mut kecil">Dengan <b>Nama + hitungan penuh</b>, nama bagian disebut satu bar lebih awal, lalu 1-2-3-4 dihitung penuh tepat sebelum bagian dimulai. Nomor di nama bagian ikut diucapkan (Verse 1–4, Pre-Chorus 1–3, Chorus 1–4, Bridge 2, Instrumental 2). <b>Hitungan 1-2-3-4</b> menghitung di bar itu. Matikan click di bagian yang tidak butuh (mis. intro bebas tempo). <b>Pola click</b> lagu dipilih di langkah 1; di sini bisa dibuat beda untuk satu bagian.</p>
        <div class="tabel-gulir"><table class="tabel tabel-aba"><thead><tr><th>Bagian</th><th>Aba-aba sebelum bagian</th><th style="width:60px">Coba</th><th style="width:90px">Click</th>${polaCocok(E.song.beats) ? '<th>Pola click</th>' : ''}</tr></thead><tbody data-rows></tbody></table></div></section></div>`;
    function gambar() {
      $('[data-rows]', isi).innerHTML = E.song.sections.map((x, k) => { const auto = E.cueFor({ name: x.name }), v = x.cue || 'auto'; return `<tr><td><span class="titik-bag" style="--c:${warnaBagian(x.name)}"></span><b>${esc(x.name)}</b> <small class="mut">bar ${nomorBar(x.start, E.song.pre)} · ${x.bars} bar</small></td>
        <td><select class="in" data-cue="${k}" ${bisa ? '' : 'disabled'} aria-label="Aba-aba sebelum ${esc(x.name)}">${PILIHAN_ABA.filter(([kk]) => (kk !== 'solo' && kk !== 'break') || kk === v || E.cueBufs[kk]).map(([kk, t]) => `<option value="${kk}" ${kk === v ? 'selected' : ''}>${kk === 'auto' ? 'Otomatis' + (auto ? ': ' + NAMA_ABA[auto] : ' (tidak ada untuk nama ini)') : esc(t)}</option>`).join('')}</select></td>
        <td><button class="btn hantu kotak" data-coba="${k}" aria-label="Dengar aba-aba ${esc(x.name)}">${ic('volume-2', 'sm')}</button></td>
        <td><button class="btn kecil tg-btn" data-klik="${k}" aria-pressed="${x.klik !== false}" ${bisa ? '' : 'disabled'}>${x.klik !== false ? 'Nyala' : 'Mati'}</button></td>
        ${polaCocok(E.song.beats) ? `<td><select class="in" data-pola="${k}" ${bisa && x.klik !== false ? '' : 'disabled'} aria-label="Pola click ${esc(x.name)}"><option value="">Ikut lagu${E.song.pola ? '' : ' (biasa)'}</option><option value="biasa" ${x.pola === 'biasa' ? 'selected' : ''}>Biasa (1-2-3-4)</option>${Object.keys(POLA).map(p => `<option value="${p}" ${x.pola === p ? 'selected' : ''}>${esc(POLA[p].nama)}</option>`).join('')}</select></td>` : ''}</tr>`; }).join('');
    }
    async function simpan(L, pesan) { setSections(E.song, L); await DB.simpan('songs', { id, sections: E.song.sections.map(bersihBagian) }); S.catatSig(); bus.emit('peta', id); gambar(); if (pesan) toast(pesan, 'ok'); }
    S.saatData = () => 'tahan';
    isi.addEventListener('change', e => {
      const t = e.target;
      if (t.dataset.cue != null) { const L = E.song.sections.map(bersihBagian), k = +t.dataset.cue; if (t.value === 'auto') delete L[k].cue; else L[k].cue = t.value; simpan(L); const kk = E.cueFor(E.song.sections[k] && Object.assign({}, L[k])); if (kk) E.coba(kk); return; }
      if (t.dataset.pola != null) { const L = E.song.sections.map(bersihBagian), k = +t.dataset.pola; if (t.value) L[k].pola = t.value; else delete L[k].pola; simpan(L); if (!E.playing) E.cobaKlik(t.value === 'biasa' ? '' : t.value || E.song.pola, +E.song.bpm); return; }
      if (t.matches('[data-bahasa]')) { simpanSetelan(t.value === 'paket' ? { suaraAba: 'paket' } : { suaraAba: 'bawaan', bahasa: t.value }); Pemain.muatAba().then(() => { E.coba('chorus'); gambar(); }); return; }
      if (t.matches('[data-klikset]')) { simpanSetelan({ suaraKlik: t.value }); Pemain.muatAba().then(() => E.cobaKlik()); return; }
      if (t.matches('[data-ci]')) { simpanSetelan({ countIn: +t.value }); Pemain.terapkanSetelan(); return; }
      if (t.matches('[data-gaya]')) { simpanSetelan({ gayaAba: t.value }); Pemain.terapkanSetelan(); E.coba('chorus'); return; }
      if (t.matches('[data-hs]')) { simpanSetelan({ hitungSuara: t.value === 'true' }); Pemain.terapkanSetelan(); return; }
      if (t.matches('[data-sub]')) { simpanSetelan({ sub: t.checked }); Pemain.terapkanSetelan(); return; }
    });
    isi.addEventListener('input', e => { const k = e.target.dataset.vol; if (k) { simpanSetelan({ [k]: +e.target.value }); $(`[data-o="${k}"]`, isi).textContent = e.target.value; Pemain.terapkanSetelan(); } });
    isi.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.tg) { const on = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', on); simpanSetelan({ [b.dataset.tg]: on }); Pemain.terapkanSetelan(); return; }
      if (b.dataset.coba != null) { const x = E.song.sections[+b.dataset.coba], k = E.cueFor(x); if (k) E.coba(k); else toast('Bagian ini tanpa aba-aba.'); return; }
      if (b.dataset.klik != null) { const L = E.song.sections.map(bersihBagian), k = +b.dataset.klik; if (L[k].klik === false) delete L[k].klik; else L[k].klik = false; return simpan(L); }
      if (b.dataset.semua) { const L = E.song.sections.map(bersihBagian), m = b.dataset.semua; L.forEach(x => { if (m === 'auto') delete x.cue; else if (m === 'none') x.cue = 'none'; else delete x.klik; }); return simpan(L, m === 'klik' ? 'Click nyala di semua bagian.' : m === 'none' ? 'Aba-aba dimatikan di semua bagian.' : 'Aba-aba otomatis di semua bagian.'); }
    });
    gambar();
  }
};
