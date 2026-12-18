/**
 * Batalkan Pencatatan Barang Masuk (Fitur 3 §3.5, aturan Log Q-94 pilihan B; tombol & dialog disetujui pemilik
 * 10/11/2026, Log Q-197 h). Murni tanpa UI dan database; nilai dalam mili-rupiah seperti di database.
 *
 * Syarat: hanya Barang Masuk **terakhir** produk itu yang masih sah, dan stok sekarang ≥ jumlahnya (selain itu: pakai
 * Koreksi Stok). Dampak:
 * - stok − jumlah; Harga Modal kembali ke sebelum Barang Masuk itu (nilai sesudah = stok sesudah × Harga Modal sebelum
 *   Barang Masuk; stok 0 → nilai 0); Harga Beli Terakhir kembali ke sebelumnya; Uang Keluar-nya hilang dari Laporan;
 * - bila sudah ada penjualan / penyesuaian sesudah Barang Masuk itu, HPP-nya sudah terkunci memakai Harga Modal
 *   rata-rata, jadi ada **selisih** = (nilai sekarang − Total Biaya) − nilai sesudah. Selisih itu dicatat di Penyesuaian
 *   Persediaan (positif = mengurangi laba, negatif = menambah laba). Tanpa kejadian lain sesudahnya, selisihnya 0.
 * Contoh spesifikasi: stok 5 senilai Rp5.000, Barang Masuk 5 pcs Rp25.000 (salah ketik), terjual 5 pcs (HPP Rp15.000),
 * dibatalkan → stok 0, nilai 0, selisih −Rp10.000 (menambah laba).
 */
import { toRupiah } from './nilai-persediaan';

export interface PurchaseCancelInput {
  /** Keadaan produk sekarang. */
  stockNow: number;
  valueNow: number;
  /** Barang Masuk yang akan dibatalkan (dari riwayat stoknya). */
  qty: number;
  /** Total Biaya (rupiah bulat) = Uang Keluar yang dulu dicatat. */
  totalCost: number;
  stockBefore: number;
  valueBefore: number;
  lastPriceBefore: number | null;
  status: 'VALID' | 'DIBATALKAN';
  /** Barang Masuk sah terakhir produk ini. */
  isLatest: boolean;
}

export type PurchaseCancelBlock = 'sudah-batal' | 'bukan-terakhir' | 'stok-kurang';

export type PurchaseCancelPlan =
  | {
      ok: true;
      stockAfter: number;
      valueAfter: number;
      lastPriceAfter: number | null;
      /** Rupiah bulat untuk Penyesuaian Persediaan: positif = mengurangi laba, negatif = menambah laba, 0 = tidak ada. */
      difference: number;
    }
  | { ok: false; block: PurchaseCancelBlock };

export function purchaseCancelPlan(input: PurchaseCancelInput): PurchaseCancelPlan {
  if (input.status !== 'VALID') return { ok: false, block: 'sudah-batal' };
  if (!input.isLatest) return { ok: false, block: 'bukan-terakhir' };
  if (input.stockNow < input.qty) return { ok: false, block: 'stok-kurang' };
  const stockAfter = input.stockNow - input.qty;
  // Harga Modal sebelum Barang Masuk = nilai ÷ stok saat itu. Stok sebelumnya 0 (belum ada Harga Modal) tetapi masih
  // ada stok sesudah dibatalkan (bertambah lewat penyesuaian lain): Harga Modal sekarang dipakai supaya nilai tetap wajar
  const valueAfter =
    stockAfter === 0 ? 0 : input.stockBefore > 0 ? Math.round((input.valueBefore * stockAfter) / input.stockBefore) : Math.round((input.valueNow * stockAfter) / input.stockNow);
  // Angka rupiah "bersambung" (aturan Q-92): nilai sekarang dibulatkan − Total Biaya − nilai sesudah dibulatkan
  const difference = toRupiah(input.valueNow) - input.totalCost - toRupiah(valueAfter);
  return { ok: true, stockAfter, valueAfter, lastPriceAfter: input.lastPriceBefore, difference };
}

/** Penjelasan tombol yang tidak bisa dipakai (jangan pernah diam): apa sebabnya + apa yang bisa dilakukan. */
export function purchaseCancelReason(block: PurchaseCancelBlock, productName: string): string {
  if (block === 'sudah-batal') return 'Barang Masuk ini sudah dibatalkan.';
  // Tidak menyarankan "batalkan dulu yang lebih baru": yang lebih baru biasanya benar, dan bisa jadi juga tidak bisa
  // dibatalkan (stok kurang), jadi saran itu buntu (temuan pemilik 11/11/2026, Log Q-201)
  if (block === 'bukan-terakhir')
    return `Hanya Barang Masuk terakhir ${productName} yang bisa dibatalkan. Untuk memperbaiki Barang Masuk yang lebih lama, pakai Sesuaikan Stok → Koreksi Stok.`;
  return `Stok ${productName} sekarang kurang dari jumlah Barang Masuk ini (sebagian sudah terjual atau dikurangi), jadi tidak bisa dibatalkan. Pakai Sesuaikan Stok → Koreksi Stok.`;
}
