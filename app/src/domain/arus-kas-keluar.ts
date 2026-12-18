/**
 * Uang Keluar Arus Kas: kategori Pembelian Barang (Fitur 3 §3.5). Murni tanpa UI dan database; dibaca dari riwayat
 * Sesuaikan Stok (`stock_adjustments`) yang sudah tersimpan, belum dipakai layar (Laporan L-01/L-06 menyusul).
 *
 * Aturan §3.5: Pembelian Barang = Barang Masuk yang sah (otomatis, tanpa input ulang), sebesar Total Biaya, pada tanggal
 * Uang Keluar-nya (mode Riwayat Belanja = tanggal belanja, mode Manual = tanggal input; kolom `cash_out_date`). Stok Awal
 * produk baru bukan Uang Keluar (saldo pembuka); Barang Masuk yang dibatalkan keluar dari Laporan (§3.0).
 * Belum di sini karena masih [?] di spesifikasi: akun (Kas Tunai / Saldo QRIS) pembelian, Beban & Pengeluaran Lain (Catat
 * Pengeluaran belum dibuat), dan bentuk tombol Batalkan Pencatatan Barang Masuk.
 */

/** Satu baris riwayat Sesuaikan Stok yang dibaca Arus Kas. */
export interface PurchaseRow {
  productName: string;
  reason: string;
  source: 'PRODUK_BARU' | 'MANUAL' | 'RIWAYAT_BELANJA';
  status: 'VALID' | 'DIBATALKAN';
  /** Total Biaya (rupiah bulat); hanya Barang Masuk yang punya. */
  totalCost: number | null;
  /** Tanggal Uang Keluar; hanya Barang Masuk yang punya. */
  cashOutAt: Date | null;
  /** Akun Uang Keluar: Kas Tunai / Saldo QRIS (Log Q-319; catatan lama = Kas Tunai). */
  account: 'TUNAI' | 'QRIS';
}

/** Barang Masuk sah yang uangnya keluar di periode [from, to). */
const inPeriod = (purchase: PurchaseRow, from: Date, to: Date) =>
  purchase.status === 'VALID' && purchase.reason === 'BARANG_MASUK' && purchase.totalCost !== null && purchase.cashOutAt !== null && purchase.cashOutAt >= from && purchase.cashOutAt < to;

/**
 * Pembelian Barang periode = Σ Total Biaya (rupiah bulat, jadi total = jumlah barisnya persis). `account`: hanya yang
 * dibayar dari akun itu (kartu Kas Tunai / Saldo QRIS, Log Q-319); tanpa akun = semua (Rincian Pembelian).
 */
export function purchaseOut(rows: readonly PurchaseRow[], from: Date, to: Date, account?: PurchaseRow['account']): number {
  return rows.filter((row) => inPeriod(row, from, to) && (account === undefined || row.account === account)).reduce((sum, row) => sum + (row.totalCost ?? 0), 0);
}
