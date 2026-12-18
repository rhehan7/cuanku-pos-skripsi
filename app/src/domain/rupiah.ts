/**
 * Logika Keypad Rupiah (spesifikasi C.3, Fitur 1 §1.4): semua field uang. Murni tanpa UI.
 * Uang = bilangan bulat Rupiah (tanpa sen, tanpa koma).
 */
import { emptyEntry, formatAngka, type DigitKey, type JumlahEntry } from './jumlah';

export type RupiahKey = DigitKey | '000' | 'hapus' | 'kosongkan';

/**
 * Isi field uang = angka yang diketik tanpa titik ribuan ("30500"); `''` = kosong (nilainya 0).
 * `replace` = angka lama tersorot (mode ubah): ketikan pertama menggantikannya, sama seperti Keypad Jumlah.
 */
export type RupiahEntry = JumlahEntry;
export const emptyRupiah: RupiahEntry = emptyEntry;

/** Paling besar Rp999.999.999 (9 angka): jauh di atas transaksi toko kelontong. */
export const MAX_RUPIAH_DIGITS = 9;

/** Alasan tombol tidak berpengaruh; setiap penolakan dijelaskan ke user (Q-06, "jangan pernah diam"). */
export type RupiahReject =
  | 'nolDiDepan' // 0 saat isian kosong
  | 'ribuanTanpaAngka' // 000 saat isian kosong
  | 'maksDigit'; // lebih dari 9 angka

export interface RupiahKeyResult {
  entry: RupiahEntry;
  /** Ada → tombol ditolak, isi tidak berubah. */
  rejected?: RupiahReject;
}

const ok = (text: string): RupiahKeyResult => ({ entry: { text, replace: false } });

/** Proses satu tekanan tombol Keypad Rupiah. */
export function applyRupiahKey(entry: RupiahEntry, key: RupiahKey): RupiahKeyResult {
  if (key === 'kosongkan') return { entry: emptyRupiah };
  // Angka lama tersorot: Hapus mengosongkan, tombol lain mulai dari kosong
  if (entry.replace) {
    if (key === 'hapus') return { entry: emptyRupiah };
    return applyRupiahKey(emptyRupiah, key);
  }

  const t = entry.text;
  if (key === 'hapus') return ok(t.slice(0, -1));
  if (t === '') {
    if (key === '0') return { entry, rejected: 'nolDiDepan' };
    if (key === '000') return { entry, rejected: 'ribuanTanpaAngka' };
  }
  if (t.length + key.length > MAX_RUPIAH_DIGITS) return { entry, rejected: 'maksDigit' };
  return ok(t + key);
}

/** Isi field → nilai Rupiah (bilangan bulat). Kosong = 0. */
export function rupiahValue(text: string): number {
  return text === '' ? 0 : parseInt(text, 10) || 0;
}

/** Angka di dalam field, dengan titik ribuan saat mengetik (30500 → "30.500", C.3). Kosong → "0". */
export function formatRupiahDigits(text: string): string {
  return formatAngka(rupiahValue(text));
}

/** Nominal untuk ditampilkan: 30500 → "Rp30.500"; negatif → "-Rp7.500". */
export function formatRupiah(amount: number): string {
  return amount < 0 ? `-Rp${formatAngka(-amount)}` : `Rp${formatAngka(amount)}`;
}

/** Pengurangan (diskon, uang keluar): minus tipografi (−), bukan tanda hubung, supaya terbaca jelas. 5000 → "−Rp5.000". */
export const formatMinusRupiah = (amount: number) => `−${formatRupiah(amount)}`;
