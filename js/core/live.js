/* Sinkron tampilan live (E4): operator menyiarkan posisi; perangkat anggota menghitung posisinya sendiri.
   Online: Supabase Realtime (kanal per acara). Mode Demo / satu perangkat: BroadcastChannel antartab. Posisi tidak disimpan. */
import { Cloud } from './cloud.js';
import { DEMO, Sesi } from './sesi.js';

export class Live {
  constructor(eventId, peran) {
    this.id = eventId; this.peran = peran; this.onpos = () => { }; this.onjumlah = () => { }; this.terakhir = null; this.jumlah = 0;
    this.kunci = Math.random().toString(36).slice(2);
    const sb = Cloud.klien();
    if (!DEMO && sb) {
      this.ch = sb.channel('mme-live-' + eventId, { config: { broadcast: { self: false, ack: false }, presence: { key: this.kunci } } });
      this.ch.on('broadcast', { event: 'pos' }, ({ payload }) => this.terima(payload));
      this.ch.on('presence', { event: 'sync' }, () => { const st = this.ch.presenceState(); this.jumlah = Object.values(st).flat().filter(x => x.peran === 'ikut').length; this.onjumlah(this.jumlah); });
      this.ch.subscribe(s => { if (s === 'SUBSCRIBED') this.ch.track({ peran, email: Sesi.email }); });
    }
    try {
      this.bc = new BroadcastChannel('mme-live-' + eventId);
      this.bc.onmessage = e => { const m = e.data; if (m.k === 'pos') this.terima(m); else if (m.k === 'halo' && this.peran === 'operator') this.hitungLokal(m.dari); };
    } catch (e) { this.bc = null; }
    this.lokal = new Map();
    if (peran === 'ikut' && this.bc) { this.halo = setInterval(() => this.bc.postMessage({ k: 'halo', dari: this.kunci }), 4000); this.bc.postMessage({ k: 'halo', dari: this.kunci }); }
  }
  hitungLokal(dari) { this.lokal.set(dari, Date.now()); for (const [k, t] of this.lokal) if (Date.now() - t > 10000) this.lokal.delete(k); if (DEMO) { this.jumlah = this.lokal.size; this.onjumlah(this.jumlah); } }
  terima(m) { m.tiba = performance.now(); this.terakhir = m; this.onpos(m); }
  /** Operator: kirim posisi (tiap awal bar dan saat ada lompat/loop/stop) */
  kirim(m) {
    m.k = 'pos'; m.kirim = Date.now();
    if (this.ch) this.ch.send({ type: 'broadcast', event: 'pos', payload: m });
    if (this.bc) this.bc.postMessage(m);
  }
  tutup() {
    clearInterval(this.halo);
    try { this.ch && Cloud.klien().removeChannel(this.ch); } catch (e) { }
    try { this.bc && this.bc.close(); } catch (e) { }
  }
}
