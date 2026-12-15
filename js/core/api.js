/* Klien REST Apps Script (pola gas-scale-turbo2): POST text/plain tanpa preflight, ulang otomatis hanya untuk BACA & SERVER_BUSY. */
import { CFG, DEMO } from './sesi.js';
import { sleep, uuid } from './util.js';

const BACA = new Set(['ping', 'saya', 'ai.list', 'ai.katalog', 'ai.status', 'batch']);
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
      try { res = JSON.parse(t); } catch (e) { return gagal('SERVER', 'Apps Script membalas HTTP ' + r.status + ' (bukan JSON). Cek URL /exec dan akses "Anyone".'); }
    } catch (e) {
      statusApi.putus = true;
      // TULIS tidak diulang saat jaringan putus: antrean lokal akan mengirim ulang dengan reqId baru nanti.
      if ((BACA.has(action) || op.bolehUlang) && coba < 2) { await sleep(600 * (coba + 1)); continue; }
      return gagal('JARINGAN', e.name === 'AbortError' ? 'Server tidak merespons (batas waktu).' : 'Tidak dapat terhubung ke server.');
    }
    statusApi.putus = false; statusApi.lastMs = res.ms || 0; statusApi.versi = res.v || '';
    if (!res.ok && res.error && res.error.code === 'SERVER_BUSY' && coba < 2) { await sleep(700 * (coba + 1)); continue; }
    if (!('success' in res)) res.success = !!res.ok;
    if (!res.ok && !res.message) res.message = (res.error && res.error.message) || 'Gagal.';
    return res;
  }
}
function gagal(code, message) { return { ok: false, success: false, data: null, message, error: { code, message } }; }
