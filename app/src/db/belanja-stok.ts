/**
 * SATU SUMBER KEBENARAN alur belanja ↔ stok (pemilik 12/11/2026, Log Q-219). Dipakai `belanja.ts` (Riwayat Belanja,
 * [Masukkan semua ke stok], Sesuaikan Stok mode Riwayat) dan `produk.ts` / `stok.ts` (syarat Hapus Produk, cegah Barang Masuk ganda),
 * dipisah supaya keduanya tidak saling mengimpor.
 *
 * Item Riwayat Belanja "belum masuk stok" = belanjanya Selesai, tidak ditandai [Tidak dapat], dan belum ada Barang Masuk
 * yang masih Valid merujuk item itu. Barang Masuk yang dibatalkan dari Laporan otomatis membuat item tertunda lagi.
 */
import type { ShoppingPlace } from '@/domain/produk-hapus';
import { getDb } from './database';

/** Kondisi SQL item tertunda; alias tabel: `i` = shopping_items, `s` = shopping_sessions. */
export const PENDING_SQL = `s.status = 'SELESAI' AND i.not_obtained = 0
  AND NOT EXISTS (SELECT 1 FROM stock_adjustments a WHERE a.shopping_item_id = i.id AND a.status = 'VALID')`;

/** Tempat produk dipakai di alur belanja (syarat Hapus Produk §1.7, Log Q-47 b); dibaca di dalam transaksi pemanggil. */
export function shoppingPlacesFor(productId: string): ShoppingPlace[] {
  const db = getDb();
  const out: ShoppingPlace[] = [];
  if (db.getFirstSync('SELECT 1 FROM shopping_plan_items WHERE product_id = ? AND archived_at IS NULL', [productId])) out.push('rencana');
  if (db.getFirstSync("SELECT 1 FROM shopping_items i JOIN shopping_sessions s ON s.id = i.session_id WHERE i.product_id = ? AND s.status = 'SEDANG'", [productId])) out.push('sedang');
  if (db.getFirstSync(`SELECT 1 FROM shopping_items i JOIN shopping_sessions s ON s.id = i.session_id WHERE i.product_id = ? AND ${PENDING_SQL}`, [productId])) out.push('riwayat');
  return out;
}

/**
 * Tempat SEMUA produk di alur belanja sekaligus (tanda di Stok Menipis & Tambah Rencana, Log Q-305): tiga kueri untuk semua
 * produk, bukan tiga per produk. Produk yang tidak ada di alur belanja tidak punya kunci.
 */
export function shoppingPlaceMap(): Record<string, ShoppingPlace[]> {
  const db = getDb();
  const out: Record<string, ShoppingPlace[]> = {};
  const add = (productId: string, place: ShoppingPlace) => {
    const list = (out[productId] ??= []);
    if (!list.includes(place)) list.push(place);
  };
  for (const row of db.getAllSync<{ product_id: string }>('SELECT DISTINCT product_id FROM shopping_plan_items WHERE archived_at IS NULL')) add(row.product_id, 'rencana');
  for (const row of db.getAllSync<{ product_id: string }>("SELECT DISTINCT i.product_id FROM shopping_items i JOIN shopping_sessions s ON s.id = i.session_id WHERE s.status = 'SEDANG'"))
    add(row.product_id, 'sedang');
  for (const row of db.getAllSync<{ product_id: string }>(`SELECT DISTINCT i.product_id FROM shopping_items i JOIN shopping_sessions s ON s.id = i.session_id WHERE ${PENDING_SQL}`))
    add(row.product_id, 'riwayat');
  return out;
}

/**
 * Nama belanja tempat satu produk sedang dibelanjakan / sudah dibeli tetapi belum masuk stok (dialog konfirmasi [Tambah]
 * Rencana, Log Q-312): tempat belanja yang diisi, atau null bila tidak diisi (pemanggil menulis "Toko belum ditulis").
 */
export function shoppingGroupsFor(productId: string): { sedang: (string | null)[]; riwayat: (string | null)[] } {
  const db = getDb();
  const sedang = db
    .getAllSync<{ place: string | null }>("SELECT DISTINCT s.place FROM shopping_items i JOIN shopping_sessions s ON s.id = i.session_id WHERE i.product_id = ? AND s.status = 'SEDANG'", [productId])
    .map((row) => row.place);
  const riwayat = db
    .getAllSync<{ place: string | null }>(`SELECT DISTINCT s.place FROM shopping_items i JOIN shopping_sessions s ON s.id = i.session_id WHERE i.product_id = ? AND ${PENDING_SQL}`, [productId])
    .map((row) => row.place);
  return { sedang, riwayat };
}

/**
 * Item belanja ini boleh dimasukkan ke stok sekarang? false bila sudah punya Barang Masuk Valid (mis. dimasukkan lewat
 * halaman lain), belanjanya belum/batal selesai, ditandai [Tidak dapat], atau tidak ada.
 */
export function shoppingItemPending(itemId: string): boolean {
  return !!getDb().getFirstSync(`SELECT 1 FROM shopping_items i JOIN shopping_sessions s ON s.id = i.session_id WHERE i.id = ? AND ${PENDING_SQL}`, [itemId]);
}
