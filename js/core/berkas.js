/* Berkas audio di perangkat, dinamai dengan hash isinya (OPFS; cadangan IndexedDB). */
import { DB } from './db.js';

let akar = null, opfs = null;
async function dir() {
  if (opfs === false) return null;
  if (akar) return akar;
  try { const r = await navigator.storage.getDirectory(); akar = await r.getDirectoryHandle('audio', { create: true }); opfs = true; return akar; }
  catch (e) { opfs = false; return null; }
}
const ADA = new Set();          // cache cepat hash yang sudah ada di perangkat

export const Berkas = {
  async siapkan() {
    const d = await dir();
    if (d) { for await (const [nama] of d.entries()) ADA.add(nama); }
    else for (const k of await DB.kunciBlob('berkas')) ADA.add(k);
  },
  jenis() { return opfs ? 'OPFS' : 'IndexedDB'; },
  ada(hash) { return ADA.has(hash); },
  async simpan(hash, blob) {
    const d = await dir();
    if (d) { const fh = await d.getFileHandle(hash, { create: true }), w = await fh.createWritable(); await w.write(blob); await w.close(); }
    else await DB.blob('berkas', hash, blob);
    ADA.add(hash);
  },
  async ambil(hash) {
    if (!ADA.has(hash)) return null;
    const d = await dir();
    try { if (d) return await (await d.getFileHandle(hash)).getFile(); return await DB.blob('berkas', hash); }
    catch (e) { ADA.delete(hash); return null; }
  },
  async hapus(hash) {
    const d = await dir();
    try { if (d) await d.removeEntry(hash); else await DB.blob('berkas', hash, null); } catch (e) { }
    ADA.delete(hash);
  },
  async daftar() {
    const d = await dir(), out = [];
    if (d) { for await (const [nama, h] of d.entries()) { try { out.push({ hash: nama, size: (await h.getFile()).size }); } catch (e) { } } }
    else for (const k of await DB.kunciBlob('berkas')) { const b = await DB.blob('berkas', k); out.push({ hash: k, size: b ? b.size : 0 }); }
    return out;
  },
  async kuota() {
    try { const e = await navigator.storage.estimate(); const p = navigator.storage.persisted ? await navigator.storage.persisted() : false; return { pakai: e.usage || 0, batas: e.quota || 0, permanen: p }; }
    catch (e) { return { pakai: 0, batas: 0, permanen: false }; }
  },
  async mintaPermanen() { try { return navigator.storage.persist ? await navigator.storage.persist() : false; } catch (e) { return false; } }
};
