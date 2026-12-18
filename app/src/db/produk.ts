/**
 * Penyimpanan produk dan harga paketnya di HP (SQLite, tabel `products` dan `price_packages`). Versi pratinjau web:
 * produk.web.ts (fungsi sama). Kategori ada di kategori.ts, perubahan stok di stok.ts. Aturan isian ada di
 * domain/produk-baru.ts dan domain/produk-edit.ts; di sini hanya membaca/menulis, setiap simpan dalam satu transaksi.
 */
import * as Crypto from 'expo-crypto';

import type { PricePackage } from '@/domain/harga-paket';
import type { Product } from '@/domain/produk';
import { barcodeOwner, cleanName, freeProductName, initialStockValues, nameKey, validateNewProduct, type DraftErrors, type NewProductDraft, type TakenValues } from '@/domain/produk-baru';
import { unitLocked, validateEditProduct, type EditProductDraft, type StoredProduct } from '@/domain/produk-edit';
import { deleteBlockers, type DeleteBlocker, type ShoppingPlace } from '@/domain/produk-hapus';
import { shoppingPlacesFor } from './belanja-stok';
import { getDb, stamp, unitFromDb, unitToDb, type Db } from './database';
import { isCategoryActive, liveCategoryId } from './kategori';

export type AddProductResult = { ok: true; product: Product } | { ok: false; errors: DraftErrors };
/** Gagal simpan: kolom yang belum benar, atau produk sudah tidak ada (mis. dihapus di halaman lain). */
export type UpdateProductResult = { ok: true; name: string } | { ok: false; errors: DraftErrors } | { ok: false; missing: true };
/** Hapus Produk: berhasil diarsip, produk sudah tidak ada, atau belum memenuhi syarat (alasan untuk dialog §1.7). */
export type ArchiveProductResult = { ok: true; name: string } | { ok: false; missing: true } | { ok: false; blockers: DeleteBlocker[] };

/** Daftar produk aktif (Kelola Produk, Catat Transaksi), beserta nama kategorinya. */
export function listProducts(): Product[] {
  const rows = getDb().getAllSync<{
    id: string;
    name: string;
    category: string;
    unit_type: string;
    base_price: number;
    stock_qty: number;
    min_stock_qty: number;
    barcode: string | null;
    photo_uri: string | null;
  }>(
    `SELECT p.id, p.name, c.name AS category, p.unit_type, p.base_price, p.stock_qty, p.min_stock_qty, p.barcode, p.photo_uri
       FROM products p JOIN categories c ON c.id = p.category_id
      WHERE p.archived_at IS NULL`,
  );
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    category: row.category,
    unit: unitFromDb(row.unit_type),
    price: row.base_price,
    stock: row.stock_qty,
    minStock: row.min_stock_qty,
    barcode: row.barcode ?? undefined,
    photo: row.photo_uri ?? undefined,
  }));
}

/** Nama dan barcode produk aktif; `exceptId`: produk yang sedang diedit tidak dihitung (namanya sendiri boleh). */
export function takenValues(exceptId?: string): TakenValues {
  const rows = getDb().getAllSync<{ name: string; name_key: string; barcode: string | null }>(
    'SELECT name, name_key, barcode FROM products WHERE archived_at IS NULL AND id IS NOT ?',
    [exceptId ?? null],
  );
  return {
    nameKeys: new Set(rows.map((row) => row.name_key)),
    barcodes: new Map(rows.filter((row) => row.barcode).map((row) => [row.barcode as string, row.name])),
  };
}

/** Harga paket aktif satu produk (P-05), urut dari ukuran terkecil. */
export function listPackages(productId: string): PricePackage[] {
  return getDb()
    .getAllSync<{ size_qty: number; price: number }>('SELECT size_qty, price FROM price_packages WHERE product_id = ? AND archived_at IS NULL ORDER BY size_qty', [productId])
    .map((row) => ({ size: row.size_qty, price: row.price }));
}

/**
 * Samakan harga paket tersimpan dengan daftar baru, dipanggil di dalam transaksi simpan produk. Paket dikenali dari
 * ukurannya: ukuran baru → ditambah; ukuran sama dengan harga berbeda → harganya diubah; ukuran yang tidak ada lagi →
 * diarsip (bukan dihapus, siap sinkronisasi). Transaksi lama tidak terpengaruh karena transaksi menyimpan harganya sendiri.
 */
function syncPackages(db: Db, productId: string, packages: readonly PricePackage[], now: string, deviceId: string) {
  const savedPrices = new Map(listPackages(productId).map((pricePackage) => [pricePackage.size, pricePackage.price]));
  const nextPrices = new Map(packages.map((pricePackage) => [pricePackage.size, pricePackage.price]));
  for (const [size, price] of nextPrices) {
    if (!savedPrices.has(size)) {
      db.runSync('INSERT INTO price_packages (id, product_id, size_qty, price, created_at, updated_at, device_id) VALUES (?, ?, ?, ?, ?, ?, ?)', [
        Crypto.randomUUID(),
        productId,
        size,
        price,
        now,
        now,
        deviceId,
      ]);
    } else if (savedPrices.get(size) !== price) {
      db.runSync('UPDATE price_packages SET price = ?, updated_at = ? WHERE product_id = ? AND size_qty = ? AND archived_at IS NULL', [price, now, productId, size]);
    }
  }
  for (const size of savedPrices.keys()) {
    if (!nextPrices.has(size)) db.runSync('UPDATE price_packages SET archived_at = ?, updated_at = ? WHERE product_id = ? AND size_qty = ? AND archived_at IS NULL', [now, now, productId, size]);
  }
}

/** Kategori yang dipilih sudah dihapus (mis. lewat Kelola Kategori saat form masih terbuka) → error kolom Kategori. */
const CATEGORY_GONE = 'Kategori ini sudah dihapus. Pilih kategori lain.';

/** Tambah Produk (§1.4): diperiksa ulang terhadap isi database, lalu disimpan dalam satu transaksi. */
export function addProduct(draft: NewProductDraft): AddProductResult {
  const errors = validateNewProduct(draft, takenValues());
  if (draft.categoryId && !errors.category && !isCategoryActive(draft.categoryId)) errors.category = CATEGORY_GONE;
  if (Object.keys(errors).length) return { ok: false, errors };
  const db = getDb();
  const { now, deviceId } = stamp();
  const id = Crypto.randomUUID();
  const name = cleanName(draft.name);
  const barcode = draft.barcode.trim() || null;
  const initialStock = initialStockValues(draft.unit, draft.stock, draft.cost);
  db.withTransactionSync(() => {
    db.runSync(
      `INSERT INTO products (id, name, name_key, category_id, unit_type, base_price, min_stock_qty, barcode, stock_qty,
                             inventory_value, last_purchase_price, created_at, updated_at, device_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        name,
        nameKey(name),
        draft.categoryId,
        unitToDb(draft.unit),
        draft.price,
        draft.minStock ?? 0,
        barcode,
        initialStock.stockQty,
        initialStock.inventoryValue,
        initialStock.lastPurchasePrice,
        now,
        now,
        deviceId,
      ],
    );
    // Harga paket ikut tersimpan dalam transaksi yang sama: produk dan paketnya tersimpan semua atau tidak sama sekali
    syncPackages(db, id, draft.packages ?? [], now, deviceId);
    // Stok Saat Ini > 0 → catatan "Stok awal" di riwayat stok (Log Q-71 (g)), supaya stok = jumlah riwayatnya; bukan Uang Keluar
    if (initialStock.stockQty > 0) {
      db.runSync(
        `INSERT INTO stock_adjustments (id, product_id, direction, reason, qty, unit_cost, value_delta, stock_before, stock_after,
                                        value_before, value_after, last_price_before, last_price_after, source, created_at, updated_at, device_id)
         VALUES (?, ?, 'ADD', 'STOK_AWAL', ?, ?, ?, 0, ?, 0, ?, NULL, ?, 'PRODUK_BARU', ?, ?, ?)`,
        [
          Crypto.randomUUID(),
          id,
          initialStock.stockQty,
          initialStock.lastPurchasePrice,
          initialStock.inventoryValue,
          initialStock.stockQty,
          initialStock.inventoryValue,
          initialStock.lastPurchasePrice,
          now,
          now,
          deviceId,
        ],
      );
    }
  });
  const category = db.getFirstSync<{ name: string }>('SELECT name FROM categories WHERE id = ?', [draft.categoryId])?.name ?? '';
  return {
    ok: true,
    product: { id, name, category, unit: draft.unit, price: draft.price, stock: initialStock.stockQty, minStock: draft.minStock ?? 0, barcode: barcode ?? undefined },
  };
}

/** Edit Produk (§1.6): satu produk aktif seperti tersimpan; null bila tidak ada / sudah diarsip. */
export function getProduct(id: string): StoredProduct | null {
  const row = getDb().getFirstSync<{
    id: string;
    name: string;
    category_id: string;
    unit_type: string;
    base_price: number;
    min_stock_qty: number;
    barcode: string | null;
    stock_qty: number;
    inventory_value: number;
    last_purchase_price: number | null;
    has_history: number;
    photo_uri: string | null;
  }>(
    // has_history: sudah ada catatan stok untuk produk ini (mengunci Satuan, unitLocked)
    `SELECT id, name, category_id, unit_type, base_price, min_stock_qty, barcode, stock_qty, inventory_value, last_purchase_price, photo_uri,
            EXISTS (SELECT 1 FROM stock_adjustments a WHERE a.product_id = products.id) AS has_history
       FROM products WHERE id = ? AND archived_at IS NULL`,
    [id],
  );
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    categoryId: row.category_id,
    unit: unitFromDb(row.unit_type),
    price: row.base_price,
    minStock: row.min_stock_qty,
    barcode: row.barcode,
    stock: row.stock_qty,
    inventoryValue: row.inventory_value,
    lastPurchasePrice: row.last_purchase_price,
    packages: listPackages(row.id),
    hasStockHistory: row.has_history === 1,
    photo: row.photo_uri,
  };
}

/**
 * Pasang / ganti / buang foto produk (Log Q-104): hanya alamat filenya di database. false = produk sudah tidak ada (mis.
 * baru dihapus di layar lain). File foto lama dihapus pemanggil setelah berhasil, supaya foto tidak hilang bila gagal.
 */
export function setProductPhoto(id: string, photo: string | null): boolean {
  const update = getDb().runSync('UPDATE products SET photo_uri = ?, updated_at = ? WHERE id = ? AND archived_at IS NULL', [photo, new Date().toISOString(), id]);
  return update.changes > 0;
}

/**
 * Simpan Edit Produk: diperiksa ulang terhadap isi database (nama/barcode produk lain, satuan terkunci), lalu
 * disimpan dalam satu transaksi. Stok, Nilai Persediaan, dan Harga Beli Terakhir tidak diubah di sini
 * (hanya lewat Sesuaikan Stok). Harga jual baru hanya berlaku untuk transaksi baru (§1.6).
 */
export function updateProduct(id: string, draft: EditProductDraft): UpdateProductResult {
  const current = getProduct(id);
  if (!current) return { ok: false, missing: true };
  const errors = validateEditProduct(draft, takenValues(id));
  if (draft.categoryId && !errors.category && !isCategoryActive(draft.categoryId)) errors.category = CATEGORY_GONE;
  if (Object.keys(errors).length) return { ok: false, errors };
  // Alur belanja dibaca di sini saja (bukan di setiap getProduct, yang dipakai juga per baris keranjang): ikut mengunci Satuan
  const unit = unitLocked({ ...current, shopping: shoppingPlacesFor(id) }) ? current.unit : draft.unit;
  const name = cleanName(draft.name);
  const db = getDb();
  const { now, deviceId } = stamp();
  db.withTransactionSync(() => {
    db.runSync(
      `UPDATE products SET name = ?, name_key = ?, category_id = ?, unit_type = ?, base_price = ?, min_stock_qty = ?,
              barcode = ?, updated_at = ?
        WHERE id = ? AND archived_at IS NULL`,
      [name, nameKey(name), draft.categoryId, unitToDb(unit), draft.price, draft.minStock ?? 0, draft.barcode.trim() || null, now, id],
    );
    syncPackages(db, id, draft.packages ?? [], now, deviceId);
  });
  return { ok: true, name };
}

/**
 * Hapus Produk (§1.7): arsip, bukan dihapus dari database (siap sinkronisasi): `archived_at` diisi, produk hilang dari
 * daftar, riwayat tetap merujuk ID-nya, nama/barcode boleh dipakai lagi (indeks unik hanya untuk produk aktif). Syarat
 * diperiksa ulang di dalam transaksi yang sama dengan penulisannya. Tempat produk di alur belanja dibaca dari tabelnya
 * (Fitur 4, `belanja-stok`); `shopping` hanya tambahan contoh dari layar Pratinjau.
 */
export function archiveProduct(id: string, shopping: readonly ShoppingPlace[] = []): ArchiveProductResult {
  const db = getDb();
  let result: ArchiveProductResult = { ok: false, missing: true };
  db.withTransactionSync(() => {
    const product = getProduct(id);
    if (!product) return;
    const blockers = deleteBlockers({ unit: product.unit, stock: product.stock, shopping: [...new Set([...shoppingPlacesFor(id), ...shopping])] });
    if (blockers.length) {
      result = { ok: false, blockers };
      return;
    }
    const { now } = stamp();
    db.runSync('UPDATE products SET archived_at = ?, updated_at = ? WHERE id = ? AND archived_at IS NULL', [now, now, id]);
    result = { ok: true, name: product.name };
  });
  return result;
}

/**
 * Produk yang sudah dihapus tetapi stoknya kembali (transaksi lamanya dibatalkan / diedit) dimunculkan lagi, supaya barang dan
 * nilainya tidak hilang dari Kelola Produk dan Laporan (audit 07/12/2026, B2). Nama yang sementara itu dipakai produk lain diberi
 * "(2)"; barcode yang dipakai produk lain dikosongkan. Dipanggil di dalam transaksi database pemanggil. Hasil: nama-namanya.
 */
export function reviveProducts(productIds: Iterable<string>): string[] {
  const db = getDb();
  const revivedNames: string[] = [];
  for (const id of productIds) {
    const product = db.getFirstSync<{ name: string; barcode: string | null; category_id: string }>(
      'SELECT name, barcode, category_id FROM products WHERE id = ? AND archived_at IS NOT NULL AND stock_qty > 0',
      [id],
    );
    if (!product) continue;
    const taken = takenValues();
    const name = freeProductName(product.name, taken.nameKeys);
    const barcode = product.barcode && barcodeOwner(taken, product.barcode) !== undefined ? null : product.barcode;
    db.runSync('UPDATE products SET archived_at = NULL, name = ?, name_key = ?, barcode = ?, category_id = ?, updated_at = ? WHERE id = ?', [
      name,
      nameKey(name),
      barcode,
      liveCategoryId(product.category_id),
      stamp().now,
      id,
    ]);
    revivedNames.push(name);
  }
  return revivedNames;
}
