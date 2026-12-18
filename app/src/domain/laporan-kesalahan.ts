/**
 * Laporan kesalahan ke tim Cuanku (Log Q-288 e, Q-366): kiriman otomatis ke CMS dan pesan WhatsApp manual dari
 * catatan kesalahan di HP (`db/catatan-kesalahan.ts`). Murni tanpa penyimpanan / jaringan, supaya teruji.
 *
 * Isinya hanya waktu, jenis, halaman, pesan, dan jejak teknis kesalahan aplikasi: tanpa data penjualan atau pelanggan.
 */
import { waNumber } from './pelanggan';
import { twoDigits as two } from './tanggal';

/** Satu catatan kesalahan di HP (bentuk tersimpan, `db/catatan-kesalahan.ts`). */
export interface ErrorEntry {
  /** ID catatan (sejak 22/11/2026); catatan lama tanpa ID memakai waktunya, lihat `reportId`. */
  id?: string;
  /** Waktu (ISO). */
  at: string;
  /** Asal: halaman yang gagal digambar, kesalahan lain di luar tampilan, atau kesalahan yang menutup aplikasi. */
  kind: 'halaman' | 'lainnya' | 'fatal';
  /** Nama halaman (rute) bila ada. */
  where?: string;
  message: string;
  stack?: string;
}

/** ID yang dikirim ke CMS: catatan yang terkirim dua kali disimpan sekali di server (UNIQUE per HP). */
export const reportId = (entry: ErrorEntry): string => entry.id ?? `lama-${entry.at}`;

/** Catatan yang belum pernah berhasil terkirim ke CMS (terbaru dulu, seperti urutan catatan). */
export function unsentReports(log: ErrorEntry[], sentIds: string[]): ErrorEntry[] {
  const sent = new Set(sentIds);
  return log.filter((entry) => !sent.has(reportId(entry)));
}

/**
 * Daftar ID terkirim yang baru setelah `sentNow` berhasil terkirim: hanya ID yang masih ada di catatan (catatan paling
 * banyak 20, yang lama terbuang), supaya daftar ini tidak membesar terus.
 */
export function nextSentIds(log: ErrorEntry[], sentIds: string[], sentNow: ErrorEntry[]): string[] {
  const all = new Set([...sentIds, ...sentNow.map(reportId)]);
  return log.map(reportId).filter((id) => all.has(id));
}

const KIND_LABEL: Record<ErrorEntry['kind'], string> = {
  halaman: 'Halaman gagal tampil',
  lainnya: 'Kesalahan lain',
  fatal: 'Aplikasi tertutup',
};

/** "22/11/2026 14.05" menurut jam HP (tanpa pustaka tanggal). */
function shortTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return `${two(date.getDate())}/${two(date.getMonth() + 1)}/${date.getFullYear()} ${two(date.getHours())}.${two(date.getMinutes())}`;
}

/**
 * Batas panjang pesan WhatsApp. Tautan wa.me membawa teks di alamatnya; alamat yang terlalu panjang bisa gagal dibuka
 * di sebagian HP/browser, jadi pesan dibatasi ±1.500 huruf (± 5–8 kesalahan terbaru). Jejak teknis tidak ikut (terlalu
 * panjang; lengkapnya ada di CMS dan di file backup).
 */
export const MAX_MESSAGE_LENGTH = 1500;

export interface ReportInfo {
  storeName: string | null;
  appVersion: string | null;
  deviceModel: string;
}

/** Isi pesan WhatsApp [Kirim laporan kesalahan]: identitas toko/HP lalu kesalahan terbaru dulu, sebanyak yang muat. */
export function errorReportMessage(log: ErrorEntry[], info: ReportInfo): string {
  const head = [
    'Laporan kesalahan Cuanku PoS',
    `Toko: ${info.storeName ?? 'belum diaktifkan'}`,
    `HP: ${info.deviceModel}${info.appVersion ? ` · versi ${info.appVersion}` : ''}`,
    `Jumlah kesalahan tercatat: ${log.length}`,
  ].join('\n');
  let text = head;
  let shown = 0;
  for (const entry of log) {
    const block = `\n\n${shortTime(entry.at)} · ${KIND_LABEL[entry.kind]}${entry.where ? ` · halaman ${entry.where}` : ''}\n${entry.message}`;
    if (text.length + block.length > MAX_MESSAGE_LENGTH) break;
    text += block;
    shown += 1;
  }
  if (shown < log.length) text += `\n\n(${log.length - shown} kesalahan lebih lama tidak ditulis di sini.)`;
  return text;
}

/** Tautan WhatsApp ke nomor dukungan (+62… atau 08…) berisi pesan laporan. */
export const supportWhatsappUrl = (phone: string, message: string) => `https://wa.me/${waNumber(phone)}?text=${encodeURIComponent(message)}`;
