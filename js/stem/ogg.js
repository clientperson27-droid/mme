/* Pembungkus Ogg untuk paket Opus dari WebCodecs AudioEncoder (RFC 7845).
   Hasilnya file .ogg yang bisa dibuka decodeAudioData di Chrome, Edge, Firefox, dan Android. */
const CRC = (() => { const t = new Uint32Array(256); for (let i = 0; i < 256; i++) { let r = i << 24; for (let j = 0; j < 8; j++) r = r & 0x80000000 ? (r << 1) ^ 0x04c11db7 : r << 1; t[i] = r >>> 0; } return t; })();
function crc32(b) { let c = 0; for (let i = 0; i < b.length; i++) c = ((c << 8) ^ CRC[((c >>> 24) ^ b[i]) & 255]) >>> 0; return c; }

export class OggOpus {
  constructor(channels, preSkip, inputRate) {
    this.serial = (Math.random() * 0xffffffff) >>> 0; this.seq = 0; this.pages = []; this.granule = 0; this.antre = []; this.preSkip = preSkip || 312;
    const head = new Uint8Array(19), v = new DataView(head.buffer);
    head.set([79, 112, 117, 115, 72, 101, 97, 100]); head[8] = 1; head[9] = channels; v.setUint16(10, this.preSkip, true); v.setUint32(12, inputRate || 48000, true); v.setInt16(16, 0, true); head[18] = 0;
    this.halaman([head], 0, 2);
    const vendor = new TextEncoder().encode('Moelyana Music Editing'), tags = new Uint8Array(8 + 4 + vendor.length + 4), tv = new DataView(tags.buffer);
    tags.set([79, 112, 117, 115, 84, 97, 103, 115]); tv.setUint32(8, vendor.length, true); tags.set(vendor, 12); tv.setUint32(12 + vendor.length, 0, true);
    this.halaman([tags], 0, 0);
  }
  /** OpusHead dari encoder (decoderConfig.description) — ambil pre-skip aslinya. */
  static preSkipDari(desc) { try { const u = desc instanceof ArrayBuffer ? new Uint8Array(desc) : new Uint8Array(desc.buffer || desc, desc.byteOffset || 0, desc.byteLength); if (u.length >= 12 && u[0] === 79 && u[4] === 72) return u[10] | (u[11] << 8); } catch (e) { } return 312; }
  halaman(packets, granule, flags) {
    const seg = []; let size = 0;
    for (const p of packets) { let n = p.length; while (n >= 255) { seg.push(255); n -= 255; } seg.push(n); size += p.length; }
    const h = new Uint8Array(27 + seg.length + size), v = new DataView(h.buffer);
    h.set([79, 103, 103, 83]); h[4] = 0; h[5] = flags;
    v.setUint32(6, granule % 0x100000000, true); v.setUint32(10, Math.floor(granule / 0x100000000), true);
    v.setUint32(14, this.serial, true); v.setUint32(18, this.seq++, true); v.setUint32(22, 0, true); h[26] = seg.length; h.set(seg, 27);
    let o = 27 + seg.length; for (const p of packets) { h.set(p, o); o += p.length; }
    v.setUint32(22, crc32(h), true); this.pages.push(h);
  }
  /** paket = Uint8Array, durasi dalam sampel 48 kHz (biasanya 960 = 20 ms) */
  tambah(paket, durasi48) {
    this.antre.push(paket); this.granule += durasi48;
    let seg = 0; for (const p of this.antre) seg += Math.floor(p.length / 255) + 1;
    if (this.antre.length >= 50 || seg > 240) { this.halaman(this.antre, this.preSkip + this.granule, 0); this.antre = []; }
  }
  /** Tutup aliran. total48 = jumlah sampel asli (48 kHz) agar sisa bantalan di akhir dipotong. */
  selesai(total48) {
    const g = this.preSkip + (total48 != null ? Math.min(total48, this.granule) : this.granule);
    this.halaman(this.antre, g, 4); this.antre = [];
    return new Blob(this.pages, { type: 'audio/ogg' });
  }
}

/** WAV 16-bit (cadangan bila browser tidak punya AudioEncoder). */
export function wav16(L, R, sr) {
  const n = L.length, buf = new ArrayBuffer(44 + n * 4), v = new DataView(buf), tulis = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  tulis(0, 'RIFF'); v.setUint32(4, 36 + n * 4, true); tulis(8, 'WAVE'); tulis(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true);
  v.setUint32(24, sr, true); v.setUint32(28, sr * 4, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true); tulis(36, 'data'); v.setUint32(40, n * 4, true);
  let o = 44; for (let i = 0; i < n; i++) { for (const x of [L[i], R[i]]) { const c = Math.max(-1, Math.min(1, x)); v.setInt16(o, c < 0 ? c * 32768 : c * 32767, true); o += 2; } }
  return new Blob([buf], { type: 'audio/wav' });
}
