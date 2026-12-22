/* Klien REST Apps Script (pola gas-scale-turbo2): POST text/plain tanpa preflight.
   Ulang otomatis untuk BACA, SERVER_BUSY, dan gangguan sesaat Apps Script → Supabase ("Alamat tidak tersedia"). */
import { CFG, DEMO } from './sesi.js';
import { sleep, uuid, bus } from './util.js';

const BACA = new Set(['ping', 'saya', 'ai.list', 'ai.katalog', 'ai.status', 'batch']);
/** Gangguan sesaat di sisi server (bukan kesalahan data): biasanya hilang dalam beberapa detik. */
const SEMENTARA = /alamat tidak tersedia|address (is )?(unavailable|not available)|dns error|time(d )?out|waktu (tunggu )?habis|koneksi (terputus|ditutup)|connection (was )?(reset|closed|refused)|unexpected error|kesalahan (yang )?tidak (terduga|diharapkan)|^Database \((429|50[234]|52\d|54\d)\)/i;
/** Gagal saat memeriksa token = belum ada data yang diproses, jadi aman diulang untuk aksi apa pun. */
const SEBELUM_PROSES = /\/auth\/v1\/user/;
const JEDA = [800, 1800, 3500];
const jeda = k => sleep(JEDA[k] + Math.random() * 300);
let ambilToken = async () => '';
export function setPenyediaToken(fn) { ambilToken = fn; }
export const statusApi = { lastMs: 0, versi: '', putus: false };

/** Kembali selalu berbentuk { ok, success, data, message, error } — tidak melempar. */
export async function gas(action, data, op = {}) {
  if (DEMO) return gagal('DEMO', 'Mode Demo: fitur ini butuh server. Isi js/config.js untuk menyambungkan Supabase dan Apps Script.');
  if (!CFG.gas) return gagal('CONFIG', 'GAS_URL belum diisi di js/config.js.');
  const req = { action, token: await ambilToken(), reqId: op.reqId || (BACA.has(action) ? '' : uuid()), data: data || {} };
  for (let coba = 0; ; coba++) {
    let res;
    try {
      const ctrl = new AbortController(), batas = setTimeout(() => ctrl.abort(), op.batasMs || 45000);
      const r = await fetch(CFG.gas, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(req), redirect: 'follow', signal: ctrl.signal });
      clearTimeout(batas);
      const t = await r.text();
      try { res = JSON.parse(t); } catch (e) { if (BACA.has(action) && coba < 2) { kabarUlang(action, coba); await jeda(coba); continue; } return gagal('SERVER', 'Apps Script membalas HTTP ' + r.status + ' (bukan JSON). Cek URL /exec dan akses "Anyone".'); }
    } catch (e) {
      statusApi.putus = true;
      // TULIS tidak diulang saat jaringan putus: antrean lokal akan mengirim ulang dengan reqId baru nanti.
      if ((BACA.has(action) || op.bolehUlang) && coba < 2) { kabarUlang(action, coba); await jeda(coba); continue; }
      return gagal('JARINGAN', e.name === 'AbortError' ? 'Server tidak merespons (batas waktu).' : 'Tidak dapat terhubung ke server.');
    }
    statusApi.putus = false; statusApi.lastMs = res.ms || 0; statusApi.versi = res.v || '';
    if (!res.ok && res.error && res.error.code === 'SERVER_BUSY' && coba < 2) { kabarUlang(action, coba); await jeda(coba); continue; }
    const pesan = String((res.error && res.error.message) || res.message || '');
    if (!res.ok && SEMENTARA.test(pesan) && (!/^ai\./.test(action) || SEBELUM_PROSES.test(pesan))) {
      if ((BACA.has(action) || op.bolehUlang || SEBELUM_PROSES.test(pesan)) && coba < JEDA.length) { kabarUlang(action, coba); await jeda(coba); continue; }
      return Object.assign(gagal('SERVER_BUSY', 'Server sedang tersendat. Coba lagi sebentar lagi.'), { rinci: pesan });
    }
    if (!('success' in res)) res.success = !!res.ok;
    if (!res.ok && !res.message) res.message = (res.error && res.error.message) || 'Gagal.';
    return res;
  }
}
function kabarUlang(action, coba) { bus.emit('api-ulang', { action, coba: coba + 2 }); }
function gagal(code, message) { return { ok: false, success: false, data: null, message, error: { code, message } }; }
