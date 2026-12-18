/**
 * Stok saat menjual (Fitur 2 §2.2 "jumlah melebihi stok ditolak"): Dialog Stok Tidak Cukup (T-04) dan pengecekan ulang
 * isi keranjang saat transaksi disimpan. Stok tidak boleh minus karena Harga Modal rata-rata rusak bila stok negatif.
 * Satu produk = satu baris keranjang (§2.1), jadi jumlah paling banyak yang bisa dijual = stok produk itu.
 */
import { formatQty } from './keranjang';
import type { Product } from './produk';
import { shortDate, type PendingPurchase } from './sesuaikan-stok';

export interface StockShortage {
  /** Jumlah paling banyak yang bisa dijual (= stok). */
  max: number;
  /** Kalimat utama dialog. */
  message: string;
  /** Kalimat saran: spesifik bila ada belanja yang belum dimasukkan ke stok, selain itu kalimat umum. */
  hint: string;
  /** Label tombol "Pakai sisa stok" ([Pakai 5 pcs]); kosong bila stok 0 (tombol tidak tampil). */
  useRestLabel: string | null;
}

/** null = jumlah masih cukup. */
export function stockShortage(product: Pick<Product, 'name' | 'unit' | 'stock'>, qty: number, pending: readonly PendingPurchase[] = []): StockShortage | null {
  if (qty <= product.stock) return null;
  const max = Math.max(0, product.stock);
  const rest = formatQty(product, max);
  // Stok 0: kalimat yang sama dengan kartu Habis di Catat Transaksi (Log Q-82 b)
  const message =
    max > 0 ? `Stok ${product.name} tersisa ${rest}. Jumlah maksimal yang bisa dijual adalah ${rest}.` : `${product.name} habis, jadi belum bisa dijual.`;
  let hint = 'Ada barang masuk yang belum dicatat, atau stok fisik lebih banyak? Perbarui lewat Sesuaikan Stok.';
  if (pending.length === 1) {
    hint = `Ada ${formatQty(product, pending[0].qty)} dari belanja ${shortDate(pending[0].date)} yang belum dimasukkan ke stok.`;
  } else if (pending.length > 1) {
    // Lebih dari satu belanja: jumlahnya dijumlahkan supaya kalimatnya tetap pendek (teks usulan, dicatat saat T-04 dibuat)
    const total = pending.reduce((total, purchase) => total + purchase.qty, 0);
    hint = `Ada ${formatQty(product, total)} dari ${pending.length} belanja yang belum dimasukkan ke stok.`;
  }
  return { max, message, hint, useRestLabel: max > 0 ? `Pakai ${rest}` : null };
}
