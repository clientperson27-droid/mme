/* Setelan per perangkat (tidak disinkronkan): output, click, aba-aba, pedal, tampilan. */
import { lokal, bus } from './util.js';

export const AKSI_PEDAL = [
  ['main', 'Main / berhenti'], ['loop', 'Loop section (L)'], ['vamp', 'Keluar vamp (V)'],
  ['berikut', 'Section berikutnya'], ['sebelum', 'Section sebelumnya'], ['laguBerikut', 'Lagu berikutnya'], ['tandai', 'Tandai section (M)']
];
const BAWAAN = {
  mode: 'split', swap: false, master: 85, limiter: true, klik: 80, aba: 90,
  countIn: 1, acap: 0, sub: true, cues: true, hitungSuara: true, gayaAba: 'katahitung', versi: 2, panKlik: 0, panAba: 0, klikOn: true, lampuChord: true, bahasa: 'en', suaraAba: 'bawaan', suaraKlik: 'bawaan', hemat: 'auto',
  fs: window.innerWidth < 600 ? 20 : 24, autoscroll: true, tampil: 'semua',
  pedal: { main: [' '], loop: ['l'], vamp: ['v'], berikut: ['arrowright', 'pagedown'], sebelum: ['arrowleft', 'pageup'], laguBerikut: ['n'], tandai: ['m'] }
};
export const Setelan = Object.assign({}, BAWAAN, lokal.get('mme-set-v1', {}));
if ((lokal.get('mme-set-v1', {}).versi || 1) < 2) { Setelan.gayaAba = 'katahitung'; Setelan.versi = 2; }      // v1.2.2: aba-aba tiap bagian = nama + hitungan penuh
Setelan.pedal = Object.assign({}, BAWAAN.pedal, Setelan.pedal || {});
export function simpanSetelan(ubah) {
  Object.assign(Setelan, ubah || {});
  lokal.set('mme-set-v1', Setelan);
  bus.emit('setelan', Setelan);
}
export function setelanBawaanPedal() { Setelan.pedal = JSON.parse(JSON.stringify(BAWAAN.pedal)); simpanSetelan(); }
/** Hemat memori: audio diubah ke mono di perangkat RAM ≤ 4 GB (atau sesuai pilihan). */
export function pakaiMono() { return Setelan.hemat === 'on' || (Setelan.hemat === 'auto' && (navigator.deviceMemory || 8) <= 4); }
