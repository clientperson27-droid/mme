/* Data lokal (local-first): semua dibaca dari memori + IndexedDB, ditulis ke antrean keluar lalu disinkronkan. */
import { bus, nowIso } from './util.js';

export const TABEL = ['teams', 'team_members', 'songs', 'song_tracks', 'events', 'setlist_items', 'user_song_prefs'];
const MEM = {}; TABEL.forEach(t => (MEM[t] = new Map()));
const OUT = new Map();          // 'tabel:id' → { k, t, id, n }
let idb = null, seq = 0;
export const sesiData = { tim: null, email: '' };   // diisi Sesi

function req(r) { return new Promise((ok, gagal) => { r.onsuccess = () => ok(r.result); r.onerror = () => gagal(r.error); }); }
function tx(stores, mode) { return idb.transaction(stores, mode || 'readonly'); }
function selesai(t) { return new Promise((ok, gagal) => { t.oncomplete = ok; t.onerror = () => gagal(t.error); t.onabort = () => gagal(t.error); }); }

export const DB = {
  siap: false,
  async buka() {
    if (idb) return;
    idb = await new Promise((ok, gagal) => {
      const r = indexedDB.open('mme', 1);
      r.onupgradeneeded = () => {
        const d = r.result;
        TABEL.forEach(t => { if (!d.objectStoreNames.contains(t)) d.createObjectStore(t, { keyPath: 'id' }); });
        for (const [s, k] of [['outbox', 'k'], ['meta', 'k'], ['berkas', 'hash'], ['puncak', 'hash']]) if (!d.objectStoreNames.contains(s)) d.createObjectStore(s, { keyPath: k });
      };
      r.onsuccess = () => ok(r.result); r.onerror = () => gagal(r.error);
      r.onblocked = () => gagal(new Error('Database lokal sedang dipakai tab lain. Tutup tab Moelyana Music Editing lain lalu muat ulang.'));
    });
    const t = tx(TABEL.concat('outbox'));
    const hasil = await Promise.all(TABEL.concat('outbox').map(s => req(t.objectStore(s).getAll())));
    TABEL.forEach((s, i) => { for (const row of hasil[i]) MEM[s].set(row.id, row); });
    for (const o of hasil[TABEL.length]) { OUT.set(o.k, o); seq = Math.max(seq, o.n); }
    this.siap = true;
  },
  /** Baris aktif tim sekarang (tanpa yang dihapus). */
  semua(t, op = {}) {
    const out = [];
    for (const r of MEM[t].values()) {
      if (r.deleted_at && !op.termasukHapus) continue;
      if (t === 'teams') { if (op.ids && !op.ids.includes(r.id)) continue; }
      else if (!op.semuaTim && r.team_id !== sesiData.tim) continue;
      if (t === 'user_song_prefs' && r.email !== sesiData.email) continue;
      out.push(r);
    }
    return out;
  },
  get(t, id) { const r = MEM[t].get(id); return r && !r.deleted_at ? r : null; },
  getMentah(t, id) { return MEM[t].get(id) || null; },
  /** Simpan perubahan lokal (baris lengkap) dan antrekan untuk dikirim. */
  async simpan(t, row, op = {}) {
    const lama = MEM[t].get(row.id) || {};
    const baru = Object.assign({}, lama, row);
    if (!baru.created_at) baru.created_at = nowIso();
    baru._lokal = Date.now();
    MEM[t].set(baru.id, baru);
    const k = t + ':' + baru.id, o = { k, t, id: baru.id, n: ++seq };
    if (!op.tanpaKirim) OUT.set(k, o);
    const x = tx(op.tanpaKirim ? [t] : [t, 'outbox'], 'readwrite');
    x.objectStore(t).put(baru); if (!op.tanpaKirim) x.objectStore('outbox').put(o);
    await selesai(x);
    if (!op.diam) bus.emit('data', { t, id: baru.id, lokal: true });
    return baru;
  },
  async simpanBanyak(list, op = {}) {             // list: [[t,row],…] dalam satu transaksi
    const stores = [...new Set(list.map(x => x[0]))].concat('outbox'), x = tx(stores, 'readwrite'), hasil = [];
    for (const [t, row] of list) {
      const baru = Object.assign({}, MEM[t].get(row.id) || {}, row); if (!baru.created_at) baru.created_at = nowIso(); baru._lokal = Date.now();
      MEM[t].set(baru.id, baru); const o = { k: t + ':' + baru.id, t, id: baru.id, n: ++seq }; OUT.set(o.k, o);
      x.objectStore(t).put(baru); x.objectStore('outbox').put(o); hasil.push(baru);
    }
    await selesai(x);
    if (!op.diam) bus.emit('data', { t: list[0] && list[0][0], lokal: true, banyak: true });
    return hasil;
  },
  hapus(t, id) { const r = MEM[t].get(id); if (!r) return; return this.simpan(t, { id, deleted_at: nowIso() }); },
  /** Terima baris dari server. Baris yang masih menunggu dikirim tidak ditimpa. */
  async terima(t, rows, op = {}) {
    if (!rows.length) return 0;
    const x = tx([t], 'readwrite'), s = x.objectStore(t); let n = 0;
    for (const r of rows) {
      if (!op.paksa && OUT.has(t + ':' + r.id)) continue;
      const lama = MEM[t].get(r.id);
      if (lama && lama.updated_at === r.updated_at && !lama._lokal) continue;
      const baru = Object.assign({}, r); MEM[t].set(r.id, baru); s.put(baru); n++;
    }
    await selesai(x);
    if (n && !op.diam) bus.emit('data', { t, server: true });
    return n;
  },
  /** Ganti id lokal (mis. preferensi yang ternyata sudah dibuat di perangkat lain). */
  async gantiId(t, dari, ke) {
    const r = MEM[t].get(dari); if (!r) return;
    MEM[t].delete(dari); const baru = Object.assign({}, r, { id: ke }); MEM[t].set(ke, baru);
    const x = tx([t, 'outbox'], 'readwrite'); x.objectStore(t).delete(dari); x.objectStore(t).put(baru); x.objectStore('outbox').delete(t + ':' + dari); OUT.delete(t + ':' + dari);
    await selesai(x);
  },
  antrean() { return [...OUT.values()].sort((a, b) => a.n - b.n); },
  jumlahAntre() { return OUT.size; },
  menunggu(t, id) { return OUT.has(t + ':' + id); },
  /** Setelah dikirim: lepas dari antrean bila belum diubah lagi; tandai updated_at dari server. */
  async lepas(entri, waktuServer) {
    const stores = [...new Set(entri.map(e => e.t))].concat('outbox'), x = tx(stores, 'readwrite');
    for (const e of entri) {
      const cur = OUT.get(e.k), w = waktuServer[e.k], row = MEM[e.t].get(e.id);
      if (row && w) { row.updated_at = w; if (!cur || cur.n === e.n) delete row._lokal; x.objectStore(e.t).put(row); }
      if (cur && cur.n === e.n) { OUT.delete(e.k); x.objectStore('outbox').delete(e.k); }
    }
    await selesai(x);
  },
  async meta(k, v) {
    if (v === undefined) { const r = await req(tx(['meta']).objectStore('meta').get(k)); return r ? r.v : undefined; }
    const x = tx(['meta'], 'readwrite'); x.objectStore('meta').put({ k, v }); await selesai(x);
  },
  /** Penyimpanan biner kecil (cadangan bila OPFS tidak ada) & cache gelombang */
  async blob(store, hash, nilai) {
    if (nilai === undefined) { const r = await req(tx([store]).objectStore(store).get(hash)); return r ? r.v : null; }
    const x = tx([store], 'readwrite'); if (nilai === null) x.objectStore(store).delete(hash); else x.objectStore(store).put({ hash, v: nilai }); await selesai(x);
  },
  async kunciBlob(store) { return req(tx([store]).objectStore(store).getAllKeys()); },
  /** Hapus semua data tim di perangkat (saat keluar). Audio tetap, karena dinamai dengan hash isinya. */
  async kosongkan() {
    const x = tx(TABEL.concat('outbox', 'meta'), 'readwrite');
    TABEL.concat('outbox', 'meta').forEach(s => x.objectStore(s).clear());
    await selesai(x);
    TABEL.forEach(t => MEM[t].clear()); OUT.clear();
  }
};
