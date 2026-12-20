/* Hapus lagu (satu atau banyak): data lagu, track, butir setlist, audio di perangkat, dan audio di penyimpanan tim. */
import { DEMO, Sesi } from '../core/sesi.js';
import { DB } from '../core/db.js';
import { Berkas } from '../core/berkas.js';
import { Pemain } from '../core/pemain.js';
import { Sinkron } from '../core/cloud.js';
import { gas } from '../core/api.js';
import { esc, lokal, bus } from '../core/util.js';
import { toast, konfirmasi } from '../core/ui.js';
import { lagu, trackLagu } from './bersama.js';

const KUNCI = 'mme-hapus-awan';

export async function hapusLagu(ids) {
  const L = ids.map(lagu).filter(Boolean); if (!L.length) return false;
  const judul = L.length === 1 ? '<b>' + esc(L[0].title) + '</b>' : '<b>' + L.length + ' lagu</b>';
  const nTrack = L.reduce((a, s) => a + trackLagu(s.id).length, 0);
  if (!(await konfirmasi('Hapus ' + judul + '? Lagu juga hilang dari setlist acara' + (nTrack ? ', dan ' + nTrack + ' file audionya dihapus dari perangkat ini' + (DEMO ? '' : ' serta penyimpanan tim') : '') + '. Ini tidak bisa dibatalkan.', { bahaya: true, ok: L.length === 1 ? 'Hapus lagu' : 'Hapus ' + L.length + ' lagu' }))) return false;
  Pemain.stop(); if (ids.includes(Pemain.laguId)) Pemain.laguId = null;
  const hash = new Set();
  for (const s of L) {
    for (const t of trackLagu(s.id)) { if (t.file_hash) hash.add(t.file_hash); await DB.hapus('song_tracks', t.id); }
    for (const x of DB.semua('setlist_items').filter(x => x.song_id === s.id)) await DB.hapus('setlist_items', x.id);
    await DB.hapus('songs', s.id);
  }
  const masih = new Set(DB.semua('song_tracks').map(t => t.file_hash).filter(Boolean)), buang = [...hash].filter(h => !masih.has(h));
  for (const h of buang) await Berkas.hapus(h);
  if (!DEMO && buang.length) { const q = lokal.get(KUNCI, []); q.push({ team_id: Sesi.tim, hashes: buang }); lokal.set(KUNCI, q); prosesHapusAwan(); }
  toast(L.length === 1 ? 'Lagu dihapus.' : L.length + ' lagu dihapus.', 'ok');
  return true;
}

let jalan = false;
/** Hapus audio di penyimpanan tim setelah penghapusan lagu tersinkron (diulang otomatis bila offline). */
export async function prosesHapusAwan() {
  if (DEMO || jalan || !navigator.onLine) return;
  const q = lokal.get(KUNCI, []); if (!q.length) return;
  jalan = true;
  try {
    await Sinkron.kirim();
    const sisa = [];
    for (const it of q) { try { const r = await gas('berkas.hapus', it); if (!r.ok && r.error && r.error.code !== 'FORBIDDEN' && r.error.code !== 'VALIDATION') sisa.push(it); } catch (e) { sisa.push(it); } }
    lokal.set(KUNCI, sisa);
  } finally { jalan = false; }
}
bus.on('sync', s => { if (s && s.online && !s.antre && !s.galat) prosesHapusAwan(); });
