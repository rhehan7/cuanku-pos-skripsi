/**
 * Penyimpanan perubahan stok di HP (SQLite): Sesuaikan Stok (§1.8) mengubah stok, Nilai Persediaan, dan Harga Beli Terakhir
 * produk bersama satu catatan riwayat di tabel `stock_adjustments` (hanya ditambah, tidak pernah diubah). Versi pratinjau web:
 * stok.web.ts. Aturan dan rumusnya ada di domain/sesuaikan-stok.ts; di sini hanya membaca/menulis.
 */
import * as Crypto from 'expo-crypto';

import type { StoredProduct } from '@/domain/produk-edit';
import { stockValueRows, type StockValueRow } from '@/domain/nilai-stok';
import { adjustErrors, applyAdjustment, type AdjustDraft, type AdjustErrors } from '@/domain/sesuaikan-stok';
import { shoppingItemPending } from './belanja-stok';
import { getDb, stamp, unitFromDb, type Db } from './database';
import { getProduct } from './produk';

/** Sumber penyesuaian: input manual, atau belanja di Riwayat Belanja (mode Riwayat; tanggal Uang Keluar = tanggal belanja). */
export interface AdjustOrigin {
  source: 'MANUAL' | 'RIWAYAT_BELANJA';
  shoppingItemId?: string;
  /** ISO; kosong = sekarang (mode Manual: tanggal input). */
  purchaseDate?: string;
  /**
   * Akun Uang Keluar Barang Masuk mode Manual (Log Q-319); kosong = Kas Tunai. Dari Riwayat Belanja akunnya selalu diambil
   * dari belanjanya ([Selesaikan Belanja] → "Dibayar dari"), bukan dari sini, supaya semua pintu masuk sama hasilnya.
   */
  cashAccount?: 'TUNAI' | 'QRIS';
}
/** `stocked`: belanja ini sudah masuk stok lewat halaman lain (dicek ulang saat simpan, mencegah Barang Masuk ganda). */
export type AdjustStockResult = { ok: true; product: StoredProduct } | { ok: false; errors: AdjustErrors } | { ok: false; missing: true } | { ok: false; stocked: true };

/** Arah penyesuaian di kode (Tambah/Kurang) → nilai kolom `direction`. */
const DB_DIRECTION = { tambah: 'ADD', kurang: 'SUB' } as const;

/**
 * Nilai stok barang saat ini per produk aktif + totalnya (Laporan: kartu Stok Barang dan rinciannya; pemilik 20/11/2026,
 * Log Q-329, Q-333). Total = jumlah baris yang dibulatkan (`stockValueRows`), sama di kartu dan di halaman rincian.
 */
export function stockValueList(): { rows: StockValueRow[]; total: number } {
  const rows = getDb().getAllSync<{ id: string; name: string; unit_type: string; stock_qty: number; inventory_value: number }>(
    'SELECT id, name, unit_type, stock_qty, inventory_value FROM products WHERE archived_at IS NULL AND stock_qty > 0',
  );
  return stockValueRows(rows.map((row) => ({ id: row.id, name: row.name, unit: unitFromDb(row.unit_type), stock: row.stock_qty, inventoryValue: row.inventory_value })));
}

/**
 * Sesuaikan Stok (§1.8): isian diperiksa ulang terhadap stok di database, lalu stok, Nilai Persediaan, dan Harga Beli
 * Terakhir produk diubah bersama satu catatan riwayat dalam **satu transaksi** (keduanya tersimpan atau tidak sama
 * sekali). Nilai sebelum/sesudah ikut dicatat untuk Laporan dan pembatalan nanti.
 */
export function adjustStock(productId: string, draft: AdjustDraft, origin: AdjustOrigin = { source: 'MANUAL' }): AdjustStockResult {
  const db = getDb();
  let result: AdjustStockResult = { ok: false, missing: true };
  db.withTransactionSync(() => {
    result = writeAdjustment(db, productId, draft, origin);
  });
  return result;
}

/**
 * Isi Sesuaikan Stok tanpa membuka transaksi sendiri: dipanggil `adjustStock` (satu produk) dan [Masukkan semua ke stok]
 * (`belanja.ts`, banyak produk dalam SATU transaksi), supaya keduanya memakai aturan dan catatan yang persis sama
 * (Log Q-219: tanpa jalur simpan kedua). Wajib dipanggil di dalam `withTransactionSync`.
 */
export function writeAdjustment(db: Db, productId: string, draft: AdjustDraft, origin: AdjustOrigin): AdjustStockResult {
  const product = getProduct(productId);
  if (!product) return { ok: false, missing: true };
  // Belanja dari Riwayat hanya boleh masuk stok sekali (bisa saja sudah dimasukkan di halaman lain sejak halaman ini dibuka)
  if (origin.source === 'RIWAYAT_BELANJA' && origin.shoppingItemId && !shoppingItemPending(origin.shoppingItemId)) return { ok: false, stocked: true };
  const errors = adjustErrors(product, draft);
  if (Object.keys(errors).length || !draft.reason) return { ok: false, errors };
  const after = applyAdjustment(product, draft);
  const { now, deviceId } = stamp();
  db.runSync('UPDATE products SET stock_qty = ?, inventory_value = ?, last_purchase_price = ?, updated_at = ? WHERE id = ? AND archived_at IS NULL', [
    after.stockAfter,
    after.valueAfter,
    after.lastPriceAfter,
    now,
    productId,
  ]);
  const isGoodsIn = draft.reason === 'BARANG_MASUK' && draft.direction === 'tambah';
  // Akun Uang Keluar (Log Q-319): dari belanjanya bila Barang Masuk dari Riwayat Belanja, selain itu pilihan mode Manual
  const shoppingAccount = origin.shoppingItemId
    ? db.getFirstSync<{ paid_from: 'TUNAI' | 'QRIS' }>('SELECT s.paid_from FROM shopping_items i JOIN shopping_sessions s ON s.id = i.session_id WHERE i.id = ?', [origin.shoppingItemId])?.paid_from
    : undefined;
  const cashAccount = shoppingAccount ?? origin.cashAccount ?? 'TUNAI';
  db.runSync(
    `INSERT INTO stock_adjustments (id, product_id, direction, reason, qty, total_cost, unit_cost, value_delta, stock_before, stock_after,
                                    value_before, value_after, last_price_before, last_price_after, note, source, shopping_item_id,
                                    cash_out_date, cash_account, created_at, updated_at, device_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      Crypto.randomUUID(),
      productId,
      DB_DIRECTION[draft.direction],
      draft.reason,
      draft.qty,
      isGoodsIn ? draft.totalCost : null,
      isGoodsIn ? after.lastPriceAfter : null,
      after.valueDelta,
      product.stock,
      after.stockAfter,
      product.inventoryValue,
      after.valueAfter,
      product.lastPurchasePrice,
      after.lastPriceAfter,
      draft.note.trim() || null,
      origin.source,
      origin.shoppingItemId ?? null,
      // Tanggal Uang Keluar (khusus Barang Masuk): mode Riwayat = tanggal belanja, mode Manual = tanggal input
      isGoodsIn ? (origin.purchaseDate ?? now) : null,
      cashAccount,
      now,
      now,
      deviceId,
    ],
  );
  return { ok: true, product: { ...product, stock: after.stockAfter, inventoryValue: after.valueAfter, lastPurchasePrice: after.lastPriceAfter } };
}
