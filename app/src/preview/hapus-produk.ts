/**
 * Alat pratinjau (bukan bagian aplikasi): hapus permanen semua produk di HP ini (kategori tetap), untuk mencoba Tambah Produk
 * dari awal. Satu-satunya tempat penghapusan permanen; aplikasi sendiri hanya mengarsip. Versi web: hapus-produk.web.ts.
 */
import { getDb } from '@/db/database';
import { deletePhoto } from '@/db/foto';

export function deleteAllProducts(): void {
  const db = getDb();
  // File foto produk ikut dibuang (foto QRIS toko tidak tersentuh)
  const photos = db.getAllSync<{ photo_uri: string }>('SELECT photo_uri FROM products WHERE photo_uri IS NOT NULL');
  db.withTransactionSync(() => {
    // Tabel yang merujuk produk dikosongkan dulu (foreign key aktif)
    // Transaksi penjualan ikut dihapus: itemnya merujuk produk (T-09); riwayat editnya merujuk transaksi (migrasi 7)
    // Pesanan merujuk transaksi yang membayarnya (migrasi 15)
    db.runSync('DELETE FROM orders');
    db.runSync('DELETE FROM transaction_edits');
    db.runSync('DELETE FROM debt_payments');
    db.runSync('DELETE FROM transaction_items');
    db.runSync('DELETE FROM transactions');
    // Riwayat Batalkan Pencatatan Barang Masuk merujuk riwayat stok dan produk (migrasi 9)
    db.runSync('DELETE FROM purchase_cancellations');
    // Rencana / Sedang / Riwayat Belanja merujuk produk (migrasi 10)
    db.runSync('DELETE FROM shopping_items');
    db.runSync('DELETE FROM shopping_sessions');
    db.runSync('DELETE FROM shopping_plan_items');
    db.runSync('DELETE FROM stock_adjustments');
    db.runSync('DELETE FROM price_packages');
    db.runSync('DELETE FROM products');
  });
  photos.forEach((row) => deletePhoto(row.photo_uri));
}
