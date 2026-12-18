/**
 * Penyimpanan kategori produk di HP (SQLite, tabel `categories`). Versi pratinjau web: kategori.web.ts.
 * Aturan nama ada di domain/produk-baru.ts dan domain/kategori.ts; di sini hanya membaca/menulis. Kategori yang dihapus
 * diarsip (`archived_at`), tidak dihapus dari database, karena produk lama tetap merujuknya lewat ID.
 */
import * as Crypto from 'expo-crypto';

import { renameCategoryError } from '@/domain/kategori';
import { cleanName, nameKey, newCategoryError } from '@/domain/produk-baru';
import { getDb, stamp } from './database';

export interface Category {
  id: string;
  name: string;
}

/** Kategori + jumlah produk aktif yang memakainya (Kelola Kategori P-12). */
export interface CategoryUsage extends Category {
  productCount: number;
}
export type AddCategoryResult = { ok: true; category: Category } | { ok: false; error: string };
export type RenameCategoryResult = { ok: true; name: string } | { ok: false; error: string } | { ok: false; missing: true };
/** Hapus kategori: berhasil diarsip, sudah tidak ada, atau masih dipakai produk (untuk dialog §1.4). */
export type ArchiveCategoryResult = { ok: true; name: string } | { ok: false; missing: true } | { ok: false; productCount: number };

/** Kategori aktif (yang dihapus = diarsip, tidak tampil), urut nama. */
export function listCategories(): Category[] {
  return getDb().getAllSync<Category>('SELECT id, name FROM categories WHERE archived_at IS NULL ORDER BY name_key');
}

/** Kunci nama kategori aktif, untuk menolak nama ganda; `exceptId`: kategori yang sedang diubah namanya tidak dihitung. */
const activeCategoryKeys = (exceptId?: string) =>
  new Set(
    getDb()
      .getAllSync<{ name_key: string }>('SELECT name_key FROM categories WHERE archived_at IS NULL AND id IS NOT ?', [exceptId ?? null])
      .map((row) => row.name_key),
  );

/** `where`: asal dialog (pesan nama ganda berbeda, lihat newCategoryError). */
export function addCategory(name: string, where: 'pilih' | 'kelola' = 'pilih'): AddCategoryResult {
  const error = newCategoryError(name, activeCategoryKeys(), where);
  if (error) return { ok: false, error };
  const { now, deviceId } = stamp();
  const category = { id: Crypto.randomUUID(), name: cleanName(name) };
  getDb().runSync('INSERT INTO categories (id, name, name_key, created_at, updated_at, device_id) VALUES (?, ?, ?, ?, ?, ?)', [
    category.id,
    category.name,
    nameKey(name),
    now,
    now,
    deviceId,
  ]);
  return { ok: true, category };
}

/** Kelola Kategori (P-12): kategori aktif + jumlah produk aktif yang memakainya, urut nama. */
export function listCategoryUsage(): CategoryUsage[] {
  return getDb().getAllSync<CategoryUsage>(
    `SELECT c.id, c.name, COUNT(p.id) AS productCount
       FROM categories c LEFT JOIN products p ON p.category_id = c.id AND p.archived_at IS NULL
      WHERE c.archived_at IS NULL
      GROUP BY c.id
      ORDER BY c.name_key`,
  );
}

/** Produk aktif dalam satu kategori (nama urut), untuk dialog "Kategori Belum Bisa Dihapus". */
export function categoryProducts(categoryId: string): { id: string; name: string }[] {
  return getDb().getAllSync('SELECT id, name FROM products WHERE category_id = ? AND archived_at IS NULL ORDER BY name_key', [categoryId]);
}

/** Ubah nama kategori (P-12): semua produk di kategori itu ikut memakai nama baru (merujuk ID, bukan nama). */
export function renameCategory(id: string, name: string): RenameCategoryResult {
  const db = getDb();
  const current = db.getFirstSync<{ name_key: string }>('SELECT name_key FROM categories WHERE id = ? AND archived_at IS NULL', [id]);
  if (!current) return { ok: false, missing: true };
  const error = renameCategoryError(name, current.name_key, activeCategoryKeys(id));
  if (error) return { ok: false, error };
  const cleanedName = cleanName(name);
  db.withTransactionSync(() => {
    db.runSync('UPDATE categories SET name = ?, name_key = ?, updated_at = ? WHERE id = ? AND archived_at IS NULL', [cleanedName, nameKey(cleanedName), stamp().now, id]);
  });
  return { ok: true, name: cleanedName };
}

/**
 * Hapus kategori (P-12, §1.4): arsip, hanya bila tidak dipakai produk aktif mana pun; diperiksa di transaksi yang sama
 * dengan penulisannya. Produk yang sudah dihapus (arsip) tetap merujuk kategori ini lewat ID-nya.
 */
export function archiveCategory(id: string): ArchiveCategoryResult {
  const db = getDb();
  let result: ArchiveCategoryResult = { ok: false, missing: true };
  db.withTransactionSync(() => {
    const category = db.getFirstSync<{ name: string }>('SELECT name FROM categories WHERE id = ? AND archived_at IS NULL', [id]);
    if (!category) return;
    const productCount = db.getFirstSync<{ n: number }>('SELECT COUNT(*) AS n FROM products WHERE category_id = ? AND archived_at IS NULL', [id])?.n ?? 0;
    if (productCount > 0) {
      result = { ok: false, productCount };
      return;
    }
    const { now } = stamp();
    db.runSync('UPDATE categories SET archived_at = ?, updated_at = ? WHERE id = ?', [now, now, id]);
    result = { ok: true, name: category.name };
  });
  return result;
}

/** Kategori masih aktif (belum dihapus)? Untuk memeriksa ulang pilihan kategori saat produk disimpan. */
export const isCategoryActive = (id: string | null) => !!id && !!getDb().getFirstSync('SELECT 1 FROM categories WHERE id = ? AND archived_at IS NULL', [id]);

/**
 * Kategori aktif untuk produk yang dimunculkan lagi (`reviveProducts`): kategorinya sendiri; bila sudah dihapus juga,
 * kategori aktif bernama sama, atau kategori lamanya dihidupkan lagi. Dipanggil di dalam transaksi pemanggil.
 */
export function liveCategoryId(categoryId: string): string {
  const db = getDb();
  const archived = db.getFirstSync<{ name_key: string }>('SELECT name_key FROM categories WHERE id = ? AND archived_at IS NOT NULL', [categoryId]);
  if (!archived) return categoryId;
  const sameName = db.getFirstSync<{ id: string }>('SELECT id FROM categories WHERE name_key = ? AND archived_at IS NULL', [archived.name_key]);
  if (sameName) return sameName.id;
  db.runSync('UPDATE categories SET archived_at = NULL, updated_at = ? WHERE id = ?', [stamp().now, categoryId]);
  return categoryId;
}
