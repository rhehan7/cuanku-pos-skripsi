/**
 * Diskon tambahan di Keranjang (Fitur 2 §2.5) dan pemeriksaan angka tidak wajar sebelum lanjut bayar (pengaman vital,
 * pemilik setuju 05/11/2026, Log Q-101 e). Murni tanpa UI.
 */
import { takeOut } from './nilai-persediaan';
import { formatRupiah } from './rupiah';

/**
 * Diskon tambahan harus kurang dari Subtotal (§2.5; sama dengan Subtotal ikut ditolak sejak 05/11/2026, Log Q-107):
 * Total Rp0 hampir selalu salah ketik, dan barang yang memang diberikan gratis dicatat lewat Sesuaikan Stok supaya
 * laporan penjualan tidak berisi transaksi Rp0. 0 = tanpa diskon, selalu boleh.
 */
export function isDiscountTooBig(subtotal: number, amount: number): boolean {
  return amount > 0 && amount >= subtotal;
}

/** Pesan saat diskon yang diketik tidak kurang dari Subtotal. */
export function discountOverMessage(subtotal: number): string {
  return `Diskon tambahan harus kurang dari Subtotal ${formatRupiah(subtotal)}.`;
}

/** Persediaan satu baris keranjang untuk menaksir harga modalnya. `value` dalam mili-rupiah (Nilai Persediaan). */
export interface CostLine {
  qty: number;
  stock: number;
  value: number;
}

/**
 * Taksiran harga modal (HPP) semua barang di keranjang, dengan rumus yang sama seperti saat transaksi disimpan (E.4,
 * `takeOut`): bagian Nilai Persediaan yang ikut keluar, dibulatkan ke rupiah. Angka pastinya baru dikunci saat disimpan
 * (persediaan bisa berubah sebelum itu), jadi ini hanya untuk peringatan.
 */
export function estimateHpp(lines: readonly CostLine[]): number {
  return lines.reduce((sum, line) => sum + takeOut(line.value, line.stock, line.qty).rupiah, 0);
}

export interface DiscountCheck {
  title: string;
  /** Kalimat-kalimat isi dialog, urut. */
  lines: string[];
}

/**
 * Pemeriksaan sebelum [Lanjut Bayar] bila ada Diskon tambahan:
 * - diskon lebih dari separuh Subtotal → kemungkinan salah ketik nol (mis. Rp20.000 maksudnya Rp2.000);
 * - Total setelah diskon di bawah taksiran harga modal → transaksi dijual rugi (sejalan dengan aturan C.5).
 * Keduanya bisa terjadi bersamaan untuk satu angka; digabung dalam satu dialog supaya kasir cukup sekali menekan
 * [Tetap lanjut] (pelajaran Log Q-103). null = tidak ada yang perlu ditanyakan.
 */
export function checkDiscount(subtotal: number, extraDiscount: number, total: number, hpp: number): DiscountCheck | null {
  if (extraDiscount <= 0) return null;
  // Lebih dari separuh: bilangan bulat, jadi dibandingkan dua kali lipatnya (tanpa pecahan desimal)
  const big = extraDiscount * 2 > subtotal;
  const loss = total < hpp;
  if (!big && !loss) return null;
  const lines: string[] = [];
  if (big) lines.push(`Diskon tambahan ${formatRupiah(extraDiscount)} lebih dari separuh Subtotal ${formatRupiah(subtotal)}. Mungkin ada angka nol yang kelebihan.`);
  if (loss) lines.push(`Setelah diskon, Total ${formatRupiah(total)} lebih murah dari harga modal semua barang ${formatRupiah(hpp)}. Transaksi ini dijual rugi.`);
  lines.push(
    big && loss
      ? 'Kalau angkanya memang benar dan sengaja dijual rugi, tetap bisa lanjut bayar.'
      : big
        ? 'Kalau angkanya memang benar, tetap bisa lanjut bayar.'
        : 'Kalau memang sengaja dijual rugi, tetap bisa lanjut bayar.',
  );
  return { title: big ? 'Diskon tambahan besar' : 'Transaksi dijual rugi', lines };
}
