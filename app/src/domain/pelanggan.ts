/**
 * Data Pelanggan (Fitur 2 §2.4; data dasar bersama Loyalitas dan Hutang). Murni tanpa UI/database.
 * Transaksi menyimpan `customer_id`, bukan teks nama; "Pembeli Tanpa Nama" bukan pelanggan di database.
 */
import { cleanName, nameCharError, nameKey } from './produk-baru';
import { searchProducts } from './produk';

export interface Customer {
  id: string;
  name: string;
  /** No. HP untuk pengingat hutang lewat WhatsApp (opsional). */
  phone: string | null;
}

/** Label tetap untuk transaksi tanpa pelanggan (§2.4: dipakai sama di Riwayat, Detail, Loyalitas). */
export const NO_CUSTOMER_LABEL = 'Pembeli Tanpa Nama';

/**
 * Nama distandarkan (§2.4: "budi santoso" disimpan "Budi Santoso"): spasi dirapikan, huruf pertama setiap kata dibuat
 * besar (juga setelah "(", "-", "/"). Huruf lain tidak diubah, supaya singkatan yang sengaja ditulis besar tetap
 * (mis. "Budi (RT 03)").
 */
export function standardName(name: string): string {
  return cleanName(name).replace(/(^|[\s(\-/])([a-z])/g, (_, before: string, letter: string) => before + letter.toUpperCase());
}

/**
 * Nama pelanggan baru: null = boleh. Nama dicetak di nota, jadi karakternya mengikuti aturan nama produk (Log Q-57).
 * Unik tanpa membedakan huruf besar/kecil; dua orang bernama sama dibedakan oleh user (mis. RT), §2.4.
 */
export function customerNameError(name: string, takenKeys: ReadonlySet<string>): string | null {
  if (!cleanName(name)) return 'Isi nama pelanggan.';
  const badChars = nameCharError(name);
  if (badChars) return badChars;
  if (takenKeys.has(nameKey(name))) return 'Pelanggan dengan nama tersebut sudah tersedia. Tambahkan pembeda, misalnya "Budi Santoso (RT 03)".';
  return null;
}

/** Cari pelanggan: sama dengan cari produk (§1.1, §2.4): setiap kata ketikan ada di nama, tidak peka huruf besar/kecil. */
export const searchCustomers = <T extends { name: string }>(list: T[], query: string): T[] => searchProducts(list, query);

/**
 * Jumlah baris yang digambar di Pilih Pelanggan tanpa ketikan. Pelanggan toko bisa ratusan; menggambar semuanya membuat
 * sheet lambat dibuka (aturan kinerja 31/10/2026), jadi sisanya ditemukan lewat kolom cari (Log Q-113 c).
 */
export const CUSTOMER_LIST_MAX = 30;

/** Keterangan di bawah kolom cari bila daftar dipotong; kosong = semua tampil. */
export function customerListHint(shown: number, total: number, query: string): string {
  if (query || shown >= total) return '';
  return `Menampilkan ${shown} dari ${total} pelanggan. Ketik nama untuk mencari yang lain.`;
}

/**
 * No. HP disimpan seragam berawalan 08 (nanti diubah ke 62 saat membuka WhatsApp untuk pengingat hutang, §2.12). Spasi,
 * strip, titik, dan kurung dibuang; awalan +62 / 62 diganti 0. Kosong = tidak diisi (opsional). Hasil null = tidak sah.
 */
export function normalizePhone(input: string): string | null {
  const digits = input.trim().replace(/[\s\-.()]/g, '');
  if (!digits) return '';
  // Awalan negara Indonesia: "+62812…" atau "62812…" → "0812…"
  const local = digits.startsWith('+62') ? `0${digits.slice(3)}` : digits.startsWith('62') ? `0${digits.slice(2)}` : digits;
  // Nomor HP Indonesia: 08 + 8–11 angka (10–13 angka seluruhnya)
  return /^08[0-9]{8,11}$/.test(local) ? local : null;
}

/** Pesan No. HP tidak sah; null = boleh (termasuk kosong). */
export function phoneError(input: string): string | null {
  return normalizePhone(input) === null ? 'No. HP diawali 08 dan berisi 10–13 angka, misalnya 0812 3456 7890.' : null;
}

/** No. HP untuk dibaca: dikelompokkan 4 angka (0812 3456 7890). */
/** Nomor untuk tautan WhatsApp (wa.me): hanya angka, awalan 0 diganti kode negara 62. */
export const waNumber = (phone: string) => phone.replace(/\D/g, '').replace(/^0/, '62');

export function formatPhone(phone: string): string {
  return phone.replace(/(\d{4})(?=\d)/g, '$1 ');
}

/** Kolom cari di Kelola Pelanggan muncul bila pelanggan lebih dari 8 (sama dengan Kelola Kategori, Log Q-51). */
export const showCustomerSearch = (total: number, query: string) => total > 8 || query !== '';

