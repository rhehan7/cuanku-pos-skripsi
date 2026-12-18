/**
 * Keypad kode untuk kolom Barcode (pemilik 11/12/2026, Log Q-532): hanya angka, ditulis apa adanya. Berbeda dengan Keypad
 * Jumlah/Rupiah: tanpa titik ribuan dan angka 0 di depan tetap ada (barcode "0123…" ≠ angka 123…). Murni tanpa UI.
 */
import { emptyEntry, type DigitKey, type JumlahEntry } from './jumlah';

export type KodeKey = DigitKey | 'hapus' | 'kosongkan';
export type KodeEntry = JumlahEntry;

/**
 * Batas panjang yang diketik: barcode kemasan paling panjang 14 angka (ITF-14), diberi kelonggaran untuk kode toko sendiri.
 * Hasil scan kamera tidak melewati keypad, jadi tidak ikut dibatasi.
 */
export const KODE_MAX_DIGITS = 20;

export type KodeReject = 'terlaluPanjang';

export interface KodeKeyResult {
  entry: KodeEntry;
  rejected?: KodeReject;
}

/** Proses satu tekanan tombol. Isian tersorot (`replace`, kolom yang sudah berisi dibuka lagi) diganti oleh ketikan pertama. */
export function applyKodeKey(entry: KodeEntry, key: KodeKey): KodeKeyResult {
  if (key === 'kosongkan') return { entry: emptyEntry };
  if (entry.replace) {
    if (key === 'hapus') return { entry: emptyEntry };
    return applyKodeKey(emptyEntry, key);
  }
  // Array.from: tetap per karakter walau barcode lama (dari data sebelum keypad ini) berisi karakter di luar ASCII
  if (key === 'hapus') return { entry: { text: Array.from(entry.text).slice(0, -1).join(''), replace: false } };
  if (entry.text.length >= KODE_MAX_DIGITS) return { entry, rejected: 'terlaluPanjang' };
  return { entry: { text: entry.text + key, replace: false } };
}

/** Pesan tombol ditolak (Q-06). */
export function kodeRejectMessage(reason: KodeReject): string {
  switch (reason) {
    case 'terlaluPanjang':
      return `Barcode paling panjang ${KODE_MAX_DIGITS} angka. Periksa lagi angkanya, atau tekan Scan barcode.`;
  }
}
