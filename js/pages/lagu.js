/* Halaman Bank lagu & Impor + analisis lagu */
import { Sesi, DEMO } from '../core/sesi.js';
import { DB } from '../core/db.js';
import { Berkas } from '../core/berkas.js';
import { Pemain } from '../core/pemain.js';
import { makeSong, decode, mixdown, runAnalysis, ringkasAnalisis, puncak } from '../core/engine.js';
import { esc, ukuran, uuid, sha256, extDari, namaBersih, warnaTrack, lokal, fmt, $, $$ } from '../core/util.js';
import { ic } from '../core/ikon.js';
import { toast, sibuk, konfirmasi } from '../core/ui.js';
import { pergi } from '../core/router.js';
import { laguSemua, chipAudio, teksDurasi, warnaAcak } from './bersama.js';
import { hapusLagu } from './hapus.js';
import { editorPeta, alatGrid, gambarGelombang, infoAnalisis } from './komponen.js';

export const BankLagu = {
  id: 'lagu', nav: 'lagu',
  render(ctx) {
    const st = lokal.get('mme-bank', { q: '', tag: '', urut: 'judul' });
    const bisa = Sesi.boleh('konten'), pilih = new Set();
    ctx.el.innerHTML = `<div class="kepala"><h1>Bank lagu<span class="hitung" data-n></span></h1><div class="aksi">${Sesi.boleh('konten') ? `<a class="btn utama" href="#/impor">${ic('upload')} Impor lagu</a><button class="btn" data-baru>${ic('plus')} Lagu tanpa audio</button>` : ''}</div></div>
      <div class="panel"><div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:12px">
        <input class="in" type="search" data-q placeholder="Cari judul, artis, tag…" value="${esc(st.q)}" style="flex:2;min-width:200px" data-bebas="1" aria-label="Cari lagu">
        <select class="in" data-tag style="flex:1;min-width:140px" aria-label="Filter tag"></select>
        <select class="in" data-urut style="flex:1;min-width:140px" aria-label="Urutkan"><option value="judul">Urut judul</option><option value="baru">Terbaru</option><option value="bpm">BPM</option><option value="kunci">Kunci</option></select></div>
      ${bisa ? `<div class="pilih-bar"><button class="btn bahaya" data-hapuspilih hidden></button></div>` : ''}<div data-list></div></div>`;
    const q = $('[data-q]', ctx.el), tag = $('[data-tag]', ctx.el), urut = $('[data-urut]', ctx.el); urut.value = st.urut;
    const barPilih = () => { const b = $('[data-hapuspilih]', ctx.el); if (!b) return; b.hidden = !pilih.size; b.innerHTML = ic('trash-2') + ' Hapus ' + pilih.size + ' lagu'; const sa = $('[data-semua]', ctx.el); if (sa) sa.checked = !!pilih.size && pilih.size === $$('[data-pilih]', ctx.el).length; };
    const gambar = () => {
      const tags = [...new Set(laguSemua().flatMap(s => String(s.tags || '').split(',').map(x => x.trim()).filter(Boolean)))].sort();
      tag.innerHTML = '<option value="">Semua tag</option>' + tags.map(t => `<option ${t === st.tag ? 'selected' : ''}>${esc(t)}</option>`).join('');
      const kata = st.q.toLowerCase().trim();
      let L = laguSemua().filter(s => (!kata || (s.title + ' ' + s.artist + ' ' + s.tags).toLowerCase().includes(kata)) && (!st.tag || String(s.tags || '').split(',').map(x => x.trim()).includes(st.tag)));
      if (st.urut === 'baru') L.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
      if (st.urut === 'bpm') L.sort((a, b) => (+a.bpm || 0) - (+b.bpm || 0));
      if (st.urut === 'kunci') L.sort((a, b) => String(a.song_key).localeCompare(String(b.song_key)));
      $('[data-n]', ctx.el).textContent = laguSemua().length + ' lagu';
      $('[data-list]', ctx.el).innerHTML = !L.length ? `<div class="kosong"><b>${laguSemua().length ? 'Tidak ada lagu yang cocok' : 'Bank lagu masih kosong'}</b>${laguSemua().length ? 'Ubah kata kunci atau filter.' : Sesi.boleh('konten') ? 'Impor audio lagu (satu file utuh atau beberapa stem) atau buat lagu tanpa audio untuk chart & click saja.' : 'MD atau Admin tim akan menambahkan lagu.'}</div>`
        : `<table class="tabel sembunyi-hp"><thead><tr>${bisa ? `<th style="width:34px"><input type="checkbox" data-semua aria-label="Pilih semua lagu"></th>` : ''}<th style="width:18px"></th><th>Judul & artis</th><th>Kunci</th><th>BPM</th><th>Birama</th><th>Durasi</th><th>Audio</th>${bisa ? '<th style="width:48px"></th>' : ''}</tr></thead><tbody>${L.map(s => `<tr class="klik" data-id="${s.id}" tabindex="0">${bisa ? `<td><input type="checkbox" data-pilih="${s.id}" ${pilih.has(s.id) ? 'checked' : ''} aria-label="Pilih ${esc(s.title)}"></td>` : ''}<td><span class="warna" style="background:${esc(s.color || '#7D8693')};height:22px"></span></td><td><b>${esc(s.title)}</b><div class="mut kecil">${esc(s.artist || '–')}${s.tags ? ' · ' + esc(s.tags) : ''}</div></td><td class="num">${esc(s.song_key || '–')}</td><td class="num">${s.bpm ? Math.round(s.bpm) : '–'}</td><td class="num">${esc(s.meter || '4/4')}</td><td class="num">${teksDurasi(s)}</td><td>${chipAudio(s.id)}</td>${bisa ? `<td><button class="btn hantu kotak" data-hapus1="${s.id}" aria-label="Hapus ${esc(s.title)}" title="Hapus lagu">${ic('trash-2', 'sm')}</button></td>` : ''}</tr>`).join('')}</tbody></table>
          <div class="daftar sembunyi-pc">${L.map(s => `<div class="item"><a class="item-link" href="#/lagu/${s.id}"><span class="warna" style="background:${esc(s.color || '#7D8693')}"></span><span class="utama-teks"><b>${esc(s.title)}</b><small>${esc(s.artist || '–')} · ${esc(s.song_key || '–')} · ${s.bpm ? Math.round(s.bpm) + ' BPM' : '–'} · ${teksDurasi(s)}</small></span>${chipAudio(s.id)}</a>${bisa ? `<button class="btn hantu kotak" data-hapus1="${s.id}" aria-label="Hapus ${esc(s.title)}">${ic('trash-2', 'sm')}</button>` : ''}</div>`).join('')}</div>`;
      barPilih();
    };
    const simpanSt = () => lokal.set('mme-bank', st);
    q.oninput = () => { st.q = q.value; simpanSt(); gambar(); };
    tag.onchange = () => { st.tag = tag.value; simpanSt(); gambar(); };
    urut.onchange = () => { st.urut = urut.value; simpanSt(); gambar(); };
    ctx.el.onchange = e => {
      const c = e.target.closest('[data-pilih]'); if (c) { c.checked ? pilih.add(c.dataset.pilih) : pilih.delete(c.dataset.pilih); barPilih(); return; }
      if (e.target.matches('[data-semua]')) { $$('[data-pilih]', ctx.el).forEach(x => { x.checked = e.target.checked; e.target.checked ? pilih.add(x.dataset.pilih) : pilih.delete(x.dataset.pilih); }); barPilih(); }
    };
    ctx.el.onclick = async e => {
      if (e.target.closest('[data-pilih],[data-semua]')) return;
      const h1 = e.target.closest('[data-hapus1]'); if (h1) { e.preventDefault(); if (await hapusLagu([h1.dataset.hapus1])) { pilih.delete(h1.dataset.hapus1); gambar(); } return; }
      if (e.target.closest('[data-hapuspilih]')) { if (await hapusLagu([...pilih])) { pilih.clear(); gambar(); } return; }
      const tr = e.target.closest('tr[data-id]'); if (tr) pergi('/lagu/' + tr.dataset.id);
      if (e.target.closest('[data-baru]')) { const id = uuid(); await DB.simpan('songs', { id, team_id: Sesi.tim, title: 'Lagu baru', artist: '', song_key: '', bpm: 80, meter: '4/4', tags: '', color: warnaAcak(), notes: '', sections: [{ name: 'Intro', bars: 4, note: '' }, { name: 'Verse 1', bars: 8, note: '' }, { name: 'Chorus', bars: 8, note: '' }, { name: 'Outro', bars: 4, note: '' }], chart: '', beat_map: null, analysis: null, mix: null, duration: null }); pergi('/lagu/' + id + '/track'); }
    };
    ctx.el.onkeydown = e => { const tr = e.target.closest('tr[data-id]'); if (tr && e.key === 'Enter') pergi('/lagu/' + tr.dataset.id); };
    gambar(); ctx.onData(gambar, 300);
  }
};

/* ============================ IMPOR & ANALISIS (A2, A3, A4) ============================ */
const EXT_OK = ['mp3', 'wav', 'm4a', 'aac', 'ogg', 'oga', 'opus', 'flac', 'webm'];
export const Impor = {
  id: 'impor', nav: 'lagu',
  render(ctx) {
    if (!Sesi.boleh('konten')) { ctx.el.innerHTML = '<div class="kepala"><h1>Impor lagu</h1></div><div class="info warn">' + ic('lock') + '<div>Hanya Admin dan MD yang bisa mengimpor lagu.</div></div>'; return; }
    let files = [], bufs = [], A = null, mono = null, grid = null, song = null, secs = null, meta = { title: '', artist: '', song_key: '', tags: '', color: warnaAcak() }, peaks = null, sibukAna = false;
    ctx.el.innerHTML = `<div class="kepala"><a class="btn hantu kotak" href="#/lagu" aria-label="Kembali ke bank lagu">${ic('arrow-left')}</a><h1>Impor & analisis lagu</h1></div>
      <div class="tumpuk">
      <div class="jatuh" data-drop><div style="font-size:0">${ic('file-audio', 'lg')}</div><b style="font:700 20px var(--f-h)">Seret file audio ke sini</b>
        <p class="mut" style="margin:0">Satu lagu utuh atau beberapa stem multitrack (MP3, WAV, M4A, OGG, FLAC). Maks 50 MB per file.</p>
        <label class="btn utama">${ic('folder-open')} Pilih file<input type="file" accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.flac,.opus" multiple hidden data-file></label>
        <p class="mut kecil" style="margin:0">Punya satu file lagu utuh? Setelah disimpan, buka lagunya → <b>Pisahkan instrumen (AI)</b> untuk memecahnya jadi Vokal, Drum, Bass, Gitar, Keys, Lainnya.</p></div>
      <div data-hasil></div></div>`;
    const hasil = $('[data-hasil]', ctx.el), drop = $('[data-drop]', ctx.el);
    $('[data-file]', ctx.el).onchange = e => terima([...e.target.files]);
    drop.ondragover = e => { e.preventDefault(); drop.classList.add('aktif'); };
    drop.ondragleave = () => drop.classList.remove('aktif');
    drop.ondrop = e => { e.preventDefault(); drop.classList.remove('aktif'); terima([...e.dataTransfer.files]); };
    ctx.saatLepas(() => { if (Pemain.E && Pemain.laguId === '__impor') Pemain.stop(); cancelAnimationFrame(raf); });

    async function terima(list) {
      const salah = list.filter(f => !EXT_OK.includes(extDari(f.name)));
      list = list.filter(f => EXT_OK.includes(extDari(f.name)));
      if (salah.length) toast(salah.length + ' file dilewati: format tidak didukung.', 'bad');
      const besar = list.filter(f => f.size > 50 * 1048576); if (besar.length) { toast('File lebih dari 50 MB: ' + besar.map(f => f.name).join(', ') + '. Kompres dulu ke MP3/M4A.', 'bad'); list = list.filter(f => f.size <= 50 * 1048576); }
      if (!list.length) return;
      files = list.map((f, i) => ({ f, name: list.length === 1 ? 'Lagu' : namaBersih(f.name) || 'Track ' + (i + 1), color: list.length === 1 ? '#539BF5' : warnaTrack(f.name), output: /click|klik|guide|panduan|cue/i.test(f.name) ? 'In-ear' : 'PA' }));
      meta.title = list.length === 1 ? namaBersih(list[0].name) : judulBersama(list.map(f => namaBersih(f.name)));
      await analisis();
    }
    function judulBersama(n) { let p = n[0] || ''; for (const x of n) while (p && !x.startsWith(p)) p = p.slice(0, -1); p = p.replace(/[\s\-–_(]+$/, '').trim(); return p.length >= 3 ? p : 'Lagu baru'; }
    async function analisis(opt) {
      if (sibukAna) return; sibukAna = true;
      hasil.innerHTML = `<div class="panel"><p><span class="muat"></span> <span data-st>Membuka file…</span></p><div class="bilah"><i data-bar style="width:5%"></i></div></div>`;
      const st = $('[data-st]', hasil), bar = $('[data-bar]', hasil), t0 = performance.now();
      try {
        await Pemain.siapkan();
        if (!opt) { bufs = []; for (let i = 0; i < files.length; i++) { st.textContent = 'Membuka ' + (i + 1) + '/' + files.length + ' · ' + files[i].f.name; bar.style.width = (5 + 40 * i / files.length) + '%'; bufs.push(await decode(Pemain.ctx, await files[i].f.arrayBuffer())); } }
        st.textContent = 'Menganalisis tempo dan ketukan…'; bar.style.width = '55%';
        if (!opt) mono = await mixdown(bufs);
        const t1 = performance.now();
        A = await runAnalysis(mono, opt || {});
        const dt = ((performance.now() - t1) / 1000).toFixed(1);
        grid = { beats: 4, down: A.down, shift: 0, sub: A.compound ? 3 : 1 };   // 12/8 = 4 ketukan bertriol
        bangun(true);
        peaks = puncak({ getChannelData: () => mono.data }, 1400);
        tampilHasil(dt, ((performance.now() - t0) / 1000).toFixed(1));
      } catch (e) { hasil.innerHTML = `<div class="info bad">${ic('triangle-alert')}<div>Gagal memproses file: ${esc(e.message || 'format audio tidak didukung browser ini')}.</div></div>`; }
      sibukAna = false;
    }
    function bangun(petaBaru) {
      const bars = window.mmeBars(A, grid.beats, grid.down, grid.shift); if (!bars) throw new Error('ketukan lagu tidak terdeteksi');
      if (petaBaru || !secs) secs = window.mmeSections(A, bars, grid.beats);
      song = makeSong({ id: '__impor', name: meta.title, bpm: +A.pulseBpm.toFixed(2), beats: grid.beats, ketuk: bars.ketuk, sub: grid.sub, barT: bars.barT, sections: secs, tracks: files.map((x, i) => ({ name: x.name, buffer: bufs[i], vol: 0.85, output: x.output })) });
      secs = song.sections.map(x => ({ name: x.name, bars: x.bars, note: x.note || '' }));
    }
    function tampilHasil(dtAna, dtTotal) {
      const durasi = song.barT[song.total] - song.barT[0];
      hasil.innerHTML = `<div class="tumpuk">
        <div class="ringkas"><div><span class="label">Tempo</span><b>${A.steady ? '' : '±'}${+A.pulseBpm.toFixed(A.steady ? 2 : 1)} BPM</b></div><div><span class="label">Birama</span><b data-meter>${grid.beats}/${grid.sub === 3 ? '8 triol' : '4'}</b></div><div><span class="label">Durasi</span><b>${fmt(durasi)}</b></div><div><span class="label">Bar</span><b data-total>${song.total}</b></div><div><span class="label">Waktu analisis</span><b>${dtAna} dtk</b></div></div>
        <div class="info">${ic('audio-waveform')}<div data-info>${infoAnalisis(A, grid, song.total)}</div></div>
        <div class="panel"><div class="panel-kepala"><h3>Beat map & peta lagu</h3><button class="btn kecil utama" data-dengar>${ic('play', 'sm')} Dengar dengan click</button></div>
          <canvas class="gelombang" data-cv style="height:150px" aria-label="Gelombang lagu dengan blok section"></canvas>
          <p class="pesan" data-pesan style="margin-top:8px">Dengarkan beberapa bar: click harus pas di ketukan drum. Bila tidak, pakai alat di bawah.</p>
          <div data-grid></div></div>
        <div class="panel"><h3>Peta lagu</h3><p class="mut kecil">Ubah nama dan panjang section. Bisa juga ditandai sambil lagu jalan (tombol M) setelah disimpan.</p><div data-peta></div></div>
        <div class="panel"><h3>Data lagu & track</h3><div class="form">
          <div class="form-2"><label class="f"><span>Judul</span><input class="in" data-m="title" value="${esc(meta.title)}" maxlength="120"></label><label class="f"><span>Artis</span><input class="in" data-m="artist" value="${esc(meta.artist)}" maxlength="120"></label></div>
          <div class="form-3"><label class="f"><span>Kunci asli</span><input class="in" data-m="song_key" value="${esc(meta.song_key)}" maxlength="6" placeholder="mis. G"></label><label class="f"><span>Tag</span><input class="in" data-m="tags" value="${esc(meta.tags)}" maxlength="80" placeholder="mis. pujian, cepat"></label><label class="f"><span>Warna</span><input class="in" type="color" data-m="color" value="${meta.color}" style="padding:4px"></label></div>
          <div class="daftar">${files.map((x, i) => `<div class="item"><span class="warna" style="background:${x.color}"></span><input class="in" data-tn="${i}" value="${esc(x.name)}" maxlength="40" style="flex:1" aria-label="Nama track ${i + 1}"><select class="in" data-to="${i}" style="width:120px" aria-label="Output track ${i + 1}"><option ${x.output === 'PA' ? 'selected' : ''}>PA</option><option ${x.output === 'In-ear' ? 'selected' : ''}>In-ear</option></select><span class="mut kecil" style="width:70px;text-align:right">${ukuran(x.f.size)}</span></div>`).join('')}</div>
          ${DEMO ? '' : `<label style="display:flex;gap:10px;align-items:flex-start;font-size:14.5px"><input type="checkbox" data-hak style="width:20px;height:20px;accent-color:var(--play);margin-top:2px"><span>Saya menyatakan audio ini milik tim sendiri atau berlisensi untuk dipakai tim. Audio hanya dibagikan ke anggota tim ini.</span></label>`}
          <div style="display:flex;justify-content:flex-end;gap:8px"><button class="btn utama" data-simpan>${ic('save')} Simpan ke bank lagu</button></div></div></div></div>`;
      const cv = $('[data-cv]', hasil);
      const redraw = () => gambarGelombang(cv, peaks, { sections: song.sections, barT: song.barT, dur: song.barT[song.total] - song.barT[0], panjang: mono.data.length / mono.sr, warna: '#539BF5' });
      redraw(); new ResizeObserver(() => { if (cv.isConnected) redraw(); }).observe(cv);
      alatGrid($('[data-grid]', hasil), grid, ubahGrid);
      editorPeta($('[data-peta]', hasil), { sections: secs, total: song.total, bisa: true, onSimpan: L => { secs = L; bangun(false); redraw(); toast('Peta lagu diterapkan.'); } });
      hasil.oninput = e => { const m = e.target.dataset.m; if (m) meta[m] = e.target.value; const tn = e.target.dataset.tn; if (tn != null) files[+tn].name = e.target.value; };
      hasil.onchange = e => { const to = e.target.dataset.to; if (to != null) files[+to].output = e.target.value; };
      $('[data-dengar]', hasil).onclick = dengar;
      $('[data-simpan]', hasil).onclick = e => sibuk(e.currentTarget, simpan, 'Menyimpan…');
      cv.onclick = e => { const r = cv.getBoundingClientRect(), t = song.barT[0] + (e.clientX - r.left) / r.width * (song.barT[song.total] - song.barT[0]); let b = 0; while (b < song.total - 1 && song.barT[b + 1] <= t) b++; if (Pemain.laguId === '__impor') { Pemain.E.jumpTo(b); } };
    }
    async function ubahGrid(a, v) {
      const was = Pemain.laguId === '__impor' && Pemain.E.playing; if (was) Pemain.stop();
      if (a === 'downL') grid.down--; else if (a === 'downR') grid.down++;
      else if (a === 'shL') grid.shift = +(grid.shift - 0.01).toFixed(3); else if (a === 'shR') grid.shift = +(grid.shift + 0.01).toFixed(3);
      else if (a === 'beats') { grid.beats = v; grid.down = 0; } else if (a === 'sub') grid.sub = v;
      else if (a === 'half' || a === 'double') { const p = A.pulseBpm * (a === 'half' ? 0.5 : 2); if (p < 30 || p > 260) { toast('Tempo di luar jangkauan.', 'bad'); return; } return analisis({ pulseBpm: p }); }
      const tetap = a === 'shL' || a === 'shR' || a === 'sub';
      try { bangun(!tetap); } catch (e) { toast(e.message, 'bad'); return; }
      tampilHasil('–', '–');
      $('[data-pesan]', hasil).textContent = tetap ? 'Click digeser. Peta lagu tetap.' : 'Ketukan dihitung ulang. Peta lagu memakai usulan otomatis baru.';
      if (was) dengar();
    }
    let raf = 0;
    async function dengar() {
      const b = $('[data-dengar]', hasil);
      if (Pemain.laguId === '__impor' && Pemain.E.playing) { Pemain.stop(); if (b) b.innerHTML = ic('play', 'sm') + ' Dengar dengan click'; return; }
      Pemain.E.setSong(song); Pemain.laguId = '__impor'; Pemain.row = null;
      await Pemain.E.play(); if (b) b.innerHTML = ic('square', 'sm') + ' Berhenti';
      const p = $('[data-pesan]', hasil);
      const loop = () => { if (ctx.basi() || Pemain.laguId !== '__impor') return; const i = Pemain.E.info(); if (p && i) p.textContent = i.playing ? (i.cur ? i.cur.name + ' · bar ' + (i.bar + 1) + ' · ketukan ' + (i.beat + 1) : i.lbl) : 'Berhenti.'; if (i && !i.playing && b) b.innerHTML = ic('play', 'sm') + ' Dengar dengan click'; else raf = requestAnimationFrame(loop); };
      raf = requestAnimationFrame(loop);
    }
    async function simpan() {
      if (!DEMO && !$('[data-hak]', hasil).checked) { toast('Centang pernyataan hak pakai audio dulu.', 'bad'); return; }
      if (!meta.title.trim()) { toast('Judul lagu wajib diisi.', 'bad'); return; }
      if (Pemain.laguId === '__impor') Pemain.stop();
      const id = uuid(), L = [], ukuranTotal = files.reduce((a, x) => a + x.f.size, 0);
      for (let i = 0; i < files.length; i++) {
        const x = files[i], ab = await x.f.arrayBuffer(), hash = await sha256(ab);
        if (!Berkas.ada(hash)) await Berkas.simpan(hash, new Blob([ab], { type: x.f.type || 'audio/mpeg' }));
        L.push(['song_tracks', { id: uuid(), team_id: Sesi.tim, song_id: id, name: x.name.trim() || 'Track ' + (i + 1), color: x.color, file_hash: hash, file_ext: extDari(x.f.name), file_size: x.f.size, mime: x.f.type || '', duration: +bufs[i].duration.toFixed(2), vol: 0.85, output: x.output, position: i, uploaded: false }]);
      }
      const meter = grid.sub === 3 ? (grid.beats * 3) + '/8' : grid.beats + '/4';
      L.unshift(['songs', { id, team_id: Sesi.tim, title: meta.title.trim(), artist: meta.artist.trim(), song_key: meta.song_key.trim(), bpm: +A.pulseBpm.toFixed(2), meter, duration: +(song.barT[song.total] - song.barT[0]).toFixed(2), tags: meta.tags.trim(), color: meta.color, notes: '',
        beat_map: { v: 2, barT: song.barT.map(v => +v.toFixed(4)), beats: grid.beats, ketuk: song.ketuk && Object.keys(song.ketuk).length ? song.ketuk : undefined, sub: grid.sub, grid: { down: grid.down, shift: grid.shift } }, sections: secs, chart: '', analysis: ringkasAnalisis(A), mix: null }]);
      await DB.simpanBanyak(L);
      await Berkas.mintaPermanen();
      toast('Lagu disimpan (' + ukuran(ukuranTotal) + ').' + (DEMO ? '' : ' Audio diunggah ke tim di latar.'), 'ok');
      pergi('/lagu/' + id);
    }
  }
};
