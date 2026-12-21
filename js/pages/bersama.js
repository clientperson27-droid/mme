/* Bantuan bersama antarhalaman: lagu, acara, pemilih lagu, status offline. */
import { DB } from '../core/db.js';
import { Berkas } from '../core/berkas.js';
import { Sesi } from '../core/sesi.js';
import { esc, fmt, uuid, nowIso, keInputWaktu, dariInputWaktu, WARNA_LAGU } from '../core/util.js';
import { ic } from '../core/ikon.js';
import { dialog, toast } from '../core/ui.js';

export const lagu = id => DB.get('songs', id);
export const laguSemua = () => DB.semua('songs').sort((a, b) => String(a.title).localeCompare(String(b.title), 'id'));
export const trackLagu = id => DB.semua('song_tracks').filter(t => t.song_id === id).sort((a, b) => (a.position || 0) - (b.position || 0));
export const setlist = evId => DB.semua('setlist_items').filter(x => x.event_id === evId).sort((a, b) => (a.position || 0) - (b.position || 0) || String(a.created_at).localeCompare(String(b.created_at)));
export const pref = songId => DB.semua('user_song_prefs').find(p => p.song_id === songId) || null;
export function durasiLagu(s) {
  const bm = s.beat_map; if (bm && bm.barT && bm.barT.length > 1) return bm.barT[bm.barT.length - 1] - bm.barT[0];
  if (+s.duration) return +s.duration;
  const bars = (s.sections || []).reduce((a, x) => a + (+x.bars || 0), 0), m = String(s.meter || '4/4').match(/^(\d+)\/(\d+)/), beats = m ? (+m[2] === 8 && +m[1] % 3 === 0 ? +m[1] / 3 : +m[1]) : 4;
  return bars && +s.bpm ? bars * beats * 60 / +s.bpm : 0;
}
export const teksDurasi = s => { const d = durasiLagu(s); return d ? fmt(d) : '–'; };
/** Status audio lagu di perangkat: 'siap' (semua ada), 'sebagian', 'awan' (belum diunduh), 'tanpa' (tanpa audio) */
export function statusAudio(id) {
  const t = trackLagu(id).filter(x => x.file_hash); if (!t.length) return { s: 'tanpa', n: 0, ada: 0, ukuran: 0, kurang: 0 };
  const ada = t.filter(x => Berkas.ada(x.file_hash)), ukuran = t.reduce((a, x) => a + (+x.file_size || 0), 0), kurang = t.filter(x => !Berkas.ada(x.file_hash)).reduce((a, x) => a + (+x.file_size || 0), 0);
  return { s: ada.length === t.length ? 'siap' : ada.length ? 'sebagian' : 'awan', n: t.length, ada: ada.length, ukuran, kurang };
}
export function chipAudio(id) {
  const st = statusAudio(id);
  if (st.s === 'tanpa') return '<span class="chip" title="Belum ada audio; click & chart tetap jalan">Tanpa audio</span>';
  if (st.s === 'siap') return '<span class="chip ok">' + ic('hard-drive', 'sm') + ' Di perangkat</span>';
  return '<span class="chip warn">' + ic('cloud', 'sm') + (st.s === 'sebagian' ? ' ' + st.ada + '/' + st.n : ' Belum diunduh') + '</span>';
}
/** Kunci untuk ditampilkan: s.song_key digeser tp semitone, mis. "F → C". */
export function kunciTampil(s, tp) { const k = s.song_key || ''; if (!k) return '–'; if (!tp) return k; return k + ' → ' + (window.mmeTpKey ? window.mmeTpKey(k, tp) : k); }
export const acaraSemua = () => DB.semua('events').filter(e => !e.is_template).sort((a, b) => String(a.starts_at || '9').localeCompare(String(b.starts_at || '9')));
export const templateSemua = () => DB.semua('events').filter(e => e.is_template).sort((a, b) => String(a.title).localeCompare(String(b.title), 'id'));
export function acaraBerikut() { const kini = Date.now() - 6 * 3600e3; return acaraSemua().find(e => e.starts_at && Date.parse(e.starts_at) >= kini) || null; }

/** Pemilih lagu (banyak). Kembali Promise<array id> */
export function pilihLagu(judul, sudah = []) {
  return new Promise(res => {
    let pilih = new Set(), hasil = [];
    const d = dialog({ judul: judul || 'Tambah lagu', lebar: 560, isi: `<input class="in" type="search" placeholder="Cari judul, artis, atau tag…" data-cari autofocus><div class="daftar" data-list style="margin-top:10px;max-height:52dvh;overflow:auto"></div>`,
      kaki: `<span class="mut kecil" data-n style="margin-right:auto;align-self:center"></span><button class="btn" data-tutup>Batal</button><button class="btn utama" data-ok>Tambahkan</button>`, saatTutup: () => res(hasil) });
    const list = d.el.querySelector('[data-list]'), cari = d.el.querySelector('[data-cari]'), n = d.el.querySelector('[data-n]');
    const gambar = () => {
      const q = cari.value.toLowerCase().trim(), L = laguSemua().filter(s => !q || (s.title + ' ' + s.artist + ' ' + s.tags).toLowerCase().includes(q));
      list.innerHTML = L.length ? L.map(s => `<label class="item" style="cursor:pointer"><input type="checkbox" value="${s.id}" ${pilih.has(s.id) ? 'checked' : ''} style="width:20px;height:20px;accent-color:var(--play)"><span class="warna" style="background:${esc(s.color || '#7D8693')}"></span><span class="utama-teks"><b>${esc(s.title)}</b><small>${esc(s.artist || '–')} · ${esc(s.song_key || '–')} · ${s.bpm ? Math.round(s.bpm) + ' BPM' : ''}${sudah.includes(s.id) ? ' · sudah di setlist' : ''}</small></span></label>`).join('') : '<div class="kosong">Tidak ada lagu yang cocok.</div>';
      n.textContent = pilih.size ? pilih.size + ' dipilih' : '';
    };
    cari.oninput = gambar; list.onchange = e => { if (e.target.checked) pilih.add(e.target.value); else pilih.delete(e.target.value); n.textContent = pilih.size ? pilih.size + ' dipilih' : ''; };
    d.el.querySelector('[data-ok]').onclick = () => { hasil = [...pilih]; d.tutup(); };
    gambar();
  });
}

/** Form acara (baru / ubah). Kembali Promise<row|null> */
export function formAcara(ev, op = {}) {
  return new Promise(res => {
    const baru = !ev; ev = ev || { kind: 'Ibadah', is_template: !!op.template };
    let hasil = null;
    const d = dialog({ judul: baru ? (ev.is_template ? 'Template baru' : 'Acara baru') : 'Ubah acara', lebar: 560, isi: `<form class="form" data-f>
      <label class="f"><span>Nama ${ev.is_template ? 'template' : 'acara'}</span><input class="in" name="title" required maxlength="120" value="${esc(ev.title || '')}" placeholder="mis. Ibadah Minggu Pagi" autofocus></label>
      <div class="form-2"><label class="f"><span>Jenis</span><select class="in" name="kind">${['Ibadah', 'Latihan', 'Gig'].map(k => `<option ${ev.kind === k ? 'selected' : ''}>${k}</option>`).join('')}</select></label>
      ${ev.is_template ? '' : `<label class="f"><span>Tanggal & jam</span><input class="in" type="datetime-local" name="starts_at" value="${keInputWaktu(ev.starts_at)}"></label>`}</div>
      ${ev.is_template ? '' : `<label class="f"><span>Lokasi</span><input class="in" name="location" maxlength="120" value="${esc(ev.location || '')}" placeholder="mis. Ruang utama"></label>`}
      <label class="f"><span>Catatan</span><textarea class="in" name="notes" maxlength="2000" style="min-height:80px;font-family:var(--f-b)">${esc(ev.notes || '')}</textarea></label>
      ${baru && !ev.is_template && templateSemua().length ? `<label class="f"><span>Mulai dari template (opsional)</span><select class="in" name="tpl"><option value="">Setlist kosong</option>${templateSemua().map(t => `<option value="${t.id}">${esc(t.title)} · ${setlist(t.id).length} lagu</option>`).join('')}</select></label>` : ''}
      </form>`, kaki: `<button class="btn" data-tutup>Batal</button><button class="btn utama" data-ok>${baru ? 'Buat' : 'Simpan'}</button>`, saatTutup: () => res(hasil) });
    const f = d.el.querySelector('[data-f]');
    const kirim = async () => {
      if (!f.title.value.trim()) { f.title.focus(); toast('Nama acara wajib diisi.', 'bad'); return; }
      const row = { id: ev.id || uuid(), team_id: Sesi.tim, title: f.title.value.trim(), kind: f.kind.value, notes: f.notes.value, is_template: !!ev.is_template,
        starts_at: f.starts_at ? dariInputWaktu(f.starts_at.value) : null, location: f.location ? f.location.value.trim() : '' };
      hasil = await DB.simpan('events', row);
      if (f.tpl && f.tpl.value) await salinSetlist(f.tpl.value, row.id);
      d.tutup(hasil);
    };
    d.el.querySelector('[data-ok]').onclick = kirim; f.onsubmit = e => { e.preventDefault(); kirim(); };
  });
}
export async function salinSetlist(dari, ke) {
  const L = setlist(dari).map((x, i) => ['setlist_items', { id: uuid(), team_id: Sesi.tim, event_id: ke, song_id: x.song_id, position: i, transpose: x.transpose || 0, tempo: x.tempo || 100, transition: x.transition || 'stop', gap_sec: x.gap_sec || 0, notes: x.notes || '', mix: x.mix || null }]);
  if (L.length) await DB.simpanBanyak(L);
}
export async function duplikatAcara(ev, sebagaiTemplate) {
  const id = uuid();
  await DB.simpan('events', { id, team_id: Sesi.tim, title: (sebagaiTemplate ? 'Template · ' : '') + ev.title + (sebagaiTemplate ? '' : ' (salinan)'), kind: ev.kind, starts_at: sebagaiTemplate ? null : ev.starts_at, location: sebagaiTemplate ? '' : ev.location, notes: ev.notes, is_template: !!sebagaiTemplate });
  await salinSetlist(ev.id, id);
  return id;
}
export const warnaAcak = () => WARNA_LAGU[Math.floor(Math.random() * WARNA_LAGU.length)];
export { nowIso };
