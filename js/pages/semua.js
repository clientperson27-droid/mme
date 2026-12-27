/* Daftar rute halaman */
import { Masuk, Beranda, Latihan } from './dasar.js';
import { BankLagu, Impor } from './lagu.js';
import { EditLagu } from './edit.js';
import { DaftarAcara, DetailAcara } from './acara.js';
import { Panggung } from './panggung.js';
import { Ikut } from './ikut.js';
import { Tim } from './tim.js';
import { Pengaturan } from './pengaturan.js';

export default [
  [/^\/?$/, Beranda], [/^\/masuk$/, Masuk], [/^\/lagu$/, BankLagu], [/^\/impor$/, Impor], [/^\/lagu\/([^/]+)(?:\/(track|chart|penanda|aba|aransemen|arrange|mixer|info))?$/, EditLagu],
  [/^\/acara$/, DaftarAcara], [/^\/acara\/([^/]+)$/, DetailAcara], [/^\/panggung\/([^/]+)$/, Panggung], [/^\/ikut\/([^/]+)$/, Ikut],
  [/^\/latihan$/, Latihan], [/^\/tim$/, Tim], [/^\/pengaturan$/, Pengaturan]
];
