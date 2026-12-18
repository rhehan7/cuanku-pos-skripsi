/**
 * Pesan penjelasan Keypad Rupiah (K-04), pola sama dengan Keypad Jumlah (K-02 v3, Q-06):
 * apa yang terjadi + apa yang bisa dilakukan, dengan contoh nominal. Dibuat singkat (Q-20a).
 */
import { MAX_RUPIAH_DIGITS, formatRupiah, rupiahValue, type RupiahEntry, type RupiahKey, type RupiahReject } from './rupiah';

const MAX_TEXT = formatRupiah(Number('9'.repeat(MAX_RUPIAH_DIGITS)));

/** Pesan untuk tombol `key` yang ditolak saat isian `entry`. */
export function rupiahRejectMessage(reason: RupiahReject, entry: RupiahEntry, key: RupiahKey): string {
  switch (reason) {
    case 'nolDiDepan':
      return 'Angka pertama tidak bisa 0. Contoh: 5 lalu 000 = Rp5.000.';
    case 'ribuanTanpaAngka':
      return 'Ketik angka dulu sebelum 000. Contoh: 5 lalu 000 = Rp5.000.';
    case 'maksDigit': {
      if (key === '000' && entry.text.length < MAX_RUPIAH_DIGITS) {
        const withZeros = formatRupiah(rupiahValue(entry.text) * 1000);
        return `Dengan 000 jadi ${withZeros}, melebihi batas ${MAX_TEXT}.`;
      }
      return `Paling besar ${MAX_TEXT}. Tekan Hapus untuk menghapus angka terakhir.`;
    }
  }
}
