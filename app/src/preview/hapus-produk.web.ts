/** Versi web (pratinjau di browser) dari hapus-produk.ts: data disimpan di prefs (localStorage), kunci sama dengan `db/*.web.ts`. */
import { setPref } from '@/db/prefs';

export function deleteAllProducts(): void {
  // Transaksi penjualan ikut dihapus (sama dengan versi HP: itemnya merujuk produk)
  setPref('db.orders', '[]');
  setPref('db.transactionEdits', '[]');
  setPref('db.transactions', '[]');
  setPref('db.debtPayments', '[]');
  setPref('db.stockAdjustments', '[]');
  setPref('db.purchaseCancellations', '[]');
  // Data belanja merujuk produk (sama dengan versi HP)
  setPref('db.shoppingPlan', '[]');
  setPref('db.shoppingSessions', '[]');
  setPref('db.shoppingItems', '[]');
  setPref('db.products', '[]');
}
