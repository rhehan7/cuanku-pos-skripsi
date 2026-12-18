/**
 * Versi web (pratinjau di browser saja) dari produk.ts, kategori.ts, dan stok.ts: expo-sqlite di web butuh pengaturan wasm
 * + header khusus, jadi data disimpan di prefs (localStorage). Fungsi dan aturannya sama dengan versi HP. Tetap satu file
 * karena ketiganya membaca data yang sama; kategori.web.ts dan stok.web.ts meneruskan fungsinya dari sini.
 */
import * as Crypto from 'expo-crypto';

import { getPref, setPref } from '@/db/prefs';
import type { Product } from '@/domain/produk';
import { barcodeOwner, cleanName, DEFAULT_CATEGORIES, freeProductName, initialStockValues, nameKey, newCategoryError, validateNewProduct, type NewProductDraft, type TakenValues } from '@/domain/produk-baru';
import { unitLocked, validateEditProduct, type EditProductDraft, type StoredProduct } from '@/domain/produk-edit';
import { deleteBlockers, type ShoppingPlace } from '@/domain/produk-hapus';
import { renameCategoryError } from '@/domain/kategori';
import { stockValueRows, type StockValueRow } from '@/domain/nilai-stok';
import type { PricePackage } from '@/domain/harga-paket';
import { shoppingItemPending, shoppingPlacesFor } from './belanja-stok';
import { adjustErrors, applyAdjustment, type AdjustDraft } from '@/domain/sesuaikan-stok';
import type { AddCategoryResult, ArchiveCategoryResult, Category, CategoryUsage, RenameCategoryResult } from './kategori';
import type { AddProductResult, ArchiveProductResult, UpdateProductResult } from './produk';
import type { AdjustOrigin, AdjustStockResult } from './stok';

export type { AddProductResult, ArchiveProductResult, UpdateProductResult } from './produk';

interface Row extends Product {
  categoryId: string;
  inventoryValue: number;
  lastPurchasePrice: number | null;
  createdAt: string;
  updatedAt?: string;
  /** Diisi saat Hapus Produk (arsip, §1.7); produk yang diarsip tidak tampil dan namanya boleh dipakai lagi. */
  archivedAt?: string;
  /** Harga paket aktif (P-05), urut dari ukuran terkecil. */
  packages?: PricePackage[];
}

const read = <T>(key: string, fallback: T): T => {
  try {
    const raw = getPref(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
};

/** Kategori tersimpan; `archivedAt` diisi saat dihapus lewat Kelola Kategori (arsip, P-12). */
interface CategoryRow extends Category {
  archivedAt?: string;
  updatedAt?: string;
}

/** Semua kategori termasuk yang diarsip (produk yang diarsip tetap merujuknya). */
function allCategories(): CategoryRow[] {
  const saved = read<CategoryRow[] | null>('db.categories', null);
  if (saved) return saved;
  const seeded = DEFAULT_CATEGORIES.map((name) => ({ id: Crypto.randomUUID(), name }));
  setPref('db.categories', JSON.stringify(seeded));
  return seeded;
}
const saveCategories = (rows: CategoryRow[]) => setPref('db.categories', JSON.stringify(rows));
const categories = (): Category[] => allCategories().filter((category) => !category.archivedAt).map(({ id, name }) => ({ id, name }));
const products = () => read<Row[]>('db.products', []);
const active = () => products().filter((product) => !product.archivedAt);
const saveProducts = (rows: Row[]) => setPref('db.products', JSON.stringify(rows));

/** Riwayat stok (versi web dari tabel `stock_adjustments`): hanya ditambah. */
interface AdjustmentRow {
  id: string;
  productId: string;
  direction: 'ADD' | 'SUB';
  reason: string;
  qty: number;
  totalCost: number | null;
  valueDelta: number;
  stockAfter: number;
  lastPriceAfter: number | null;
  note: string | null;
  source: 'PRODUK_BARU' | AdjustOrigin['source'];
  shoppingItemId: string | null;
  cashOutDate: string | null;
  /** Akun Uang Keluar Barang Masuk (Log Q-319); catatan lama tanpa kolom ini = Kas Tunai. */
  cashAccount?: 'TUNAI' | 'QRIS';
  createdAt: string;
  /** Keadaan sebelum (untuk Batalkan Pencatatan Barang Masuk); baris lama tanpa ini memakai Harga Modal sekarang. */
  stockBefore?: number;
  valueBefore?: number;
  lastPriceBefore?: number | null;
  status?: 'VALID' | 'DIBATALKAN';
}
const adjustments = () => read<AdjustmentRow[]>('db.stockAdjustments', []);
const addAdjustment = (row: AdjustmentRow) => setPref('db.stockAdjustments', JSON.stringify([...adjustments(), row]));

export function listCategories(): Category[] {
  return [...categories()].sort((a, b) => (nameKey(a.name) < nameKey(b.name) ? -1 : 1));
}

export function addCategory(name: string, where: 'pilih' | 'kelola' = 'pilih'): AddCategoryResult {
  const error = newCategoryError(name, new Set(categories().map((category) => nameKey(category.name))), where);
  if (error) return { ok: false, error };
  const category = { id: Crypto.randomUUID(), name: cleanName(name) };
  saveCategories([...allCategories(), category]);
  return { ok: true, category };
}

export function listCategoryUsage(): CategoryUsage[] {
  const rows = active();
  return listCategories().map((category) => ({ ...category, productCount: rows.filter((row) => row.categoryId === category.id).length }));
}

export function categoryProducts(categoryId: string): { id: string; name: string }[] {
  return active()
    .filter((product) => product.categoryId === categoryId)
    .sort((a, b) => (nameKey(a.name) < nameKey(b.name) ? -1 : 1))
    .map(({ id, name }) => ({ id, name }));
}

export function renameCategory(id: string, name: string): RenameCategoryResult {
  const current = categories().find((category) => category.id === id);
  if (!current) return { ok: false, missing: true };
  const error = renameCategoryError(name, nameKey(current.name), new Set(categories().filter((category) => category.id !== id).map((category) => nameKey(category.name))));
  if (error) return { ok: false, error };
  const clean = cleanName(name);
  saveCategories(allCategories().map((category) => (category.id === id ? { ...category, name: clean, updatedAt: new Date().toISOString() } : category)));
  return { ok: true, name: clean };
}

export function archiveCategory(id: string): ArchiveCategoryResult {
  const current = categories().find((category) => category.id === id);
  if (!current) return { ok: false, missing: true };
  const used = active().filter((product) => product.categoryId === id).length;
  if (used > 0) return { ok: false, productCount: used };
  const now = new Date().toISOString();
  saveCategories(allCategories().map((category) => (category.id === id ? { ...category, archivedAt: now, updatedAt: now } : category)));
  return { ok: true, name: current.name };
}

/** Nilai stok barang saat ini per produk + total (lihat stok.ts). */
export function stockValueList(): { rows: StockValueRow[]; total: number } {
  return stockValueRows(active().map((product) => ({ id: product.id, name: product.name, unit: product.unit, stock: product.stock, inventoryValue: product.inventoryValue })));
}

export function listProducts(): Product[] {
  const names = new Map(categories().map((category) => [category.id, category.name]));
  return active().map(({ id, name, categoryId, unit, price, stock, minStock, barcode, photo }) => ({ id, name, category: names.get(categoryId) ?? '', unit, price, stock, minStock, barcode, photo }));
}

export function takenValues(exceptId?: string): TakenValues {
  const rows = active().filter((product) => product.id !== exceptId);
  return { nameKeys: new Set(rows.map((product) => nameKey(product.name))), barcodes: new Map(rows.filter((product) => product.barcode).map((product) => [product.barcode as string, product.name])) };
}

const CATEGORY_GONE = 'Kategori ini sudah dihapus. Pilih kategori lain.';
const categoryActive = (id: string | null) => !!id && categories().some((category) => category.id === id);

export function addProduct(draft: NewProductDraft): AddProductResult {
  const errors = validateNewProduct(draft, takenValues());
  if (draft.categoryId && !errors.category && !categoryActive(draft.categoryId)) errors.category = CATEGORY_GONE;
  if (Object.keys(errors).length) return { ok: false, errors };
  const init = initialStockValues(draft.unit, draft.stock, draft.cost);
  const category = categories().find((category) => category.id === draft.categoryId)?.name ?? '';
  const row: Row = {
    id: Crypto.randomUUID(),
    name: cleanName(draft.name),
    category,
    categoryId: draft.categoryId as string,
    unit: draft.unit,
    price: draft.price,
    stock: init.stockQty,
    minStock: draft.minStock ?? 0,
    barcode: draft.barcode.trim() || undefined,
    inventoryValue: init.inventoryValue,
    lastPurchasePrice: init.lastPurchasePrice,
    createdAt: new Date().toISOString(),
    packages: sortPackages(draft.packages ?? []),
  };
  saveProducts([...products(), row]);
  // Stok Saat Ini > 0 → catatan "Stok awal" (Log Q-71 (g)), sama dengan versi HP
  if (row.stock > 0) {
    addAdjustment({
      id: Crypto.randomUUID(),
      productId: row.id,
      direction: 'ADD',
      reason: 'STOK_AWAL',
      qty: row.stock,
      totalCost: null,
      valueDelta: row.inventoryValue,
      stockAfter: row.stock,
      lastPriceAfter: row.lastPurchasePrice,
      note: null,
      source: 'PRODUK_BARU',
      shoppingItemId: null,
      cashOutDate: null,
      createdAt: row.createdAt,
    });
  }
  const { id, name, unit, price, stock, minStock, barcode } = row;
  return { ok: true, product: { id, name, category, unit, price, stock, minStock, barcode } };
}

export function getProduct(id: string): StoredProduct | null {
  const found = active().find((saved) => saved.id === id);
  if (!found) return null;
  return {
    id: found.id,
    name: found.name,
    categoryId: found.categoryId,
    unit: found.unit,
    price: found.price,
    minStock: found.minStock,
    barcode: found.barcode ?? null,
    stock: found.stock,
    inventoryValue: found.inventoryValue,
    lastPurchasePrice: found.lastPurchasePrice,
    packages: found.packages ?? [],
    hasStockHistory: adjustments().some((a) => a.productId === found.id),
    photo: found.photo ?? null,
  };
}

/** Foto produk versi web: data URI di baris produk (sama perilakunya dengan versi HP). */
export function setProductPhoto(id: string, photo: string | null): boolean {
  const rows = products();
  const row = rows.find((row) => row.id === id && !row.archivedAt);
  if (!row) return false;
  row.photo = photo ?? undefined;
  row.updatedAt = new Date().toISOString();
  saveProducts(rows);
  return true;
}

export const listPackages = (productId: string): PricePackage[] => getProduct(productId)?.packages ?? [];
const sortPackages = (unsorted: readonly PricePackage[]) => [...unsorted].sort((a, b) => a.size - b.size);

export function updateProduct(id: string, draft: EditProductDraft): UpdateProductResult {
  const rows = products();
  const current = getProduct(id);
  if (!current) return { ok: false, missing: true };
  const errors = validateEditProduct(draft, takenValues(id));
  if (draft.categoryId && !errors.category && !categoryActive(draft.categoryId)) errors.category = CATEGORY_GONE;
  if (Object.keys(errors).length) return { ok: false, errors };
  const name = cleanName(draft.name);
  saveProducts(
    rows.map((row) =>
      row.id === id
        ? {
            ...row,
            name,
            categoryId: draft.categoryId as string,
            category: categories().find((category) => category.id === draft.categoryId)?.name ?? '',
            unit: unitLocked({ ...current, shopping: shoppingPlacesFor(id) }) ? current.unit : draft.unit,
            price: draft.price,
            minStock: draft.minStock ?? 0,
            barcode: draft.barcode.trim() || undefined,
            packages: sortPackages(draft.packages ?? []),
            updatedAt: new Date().toISOString(),
          }
        : row,
    ),
  );
  return { ok: true, name };
}

/** Sesuaikan Stok (§1.8), aturannya sama dengan versi HP (stok.ts). */
export function adjustStock(productId: string, draft: AdjustDraft, origin: AdjustOrigin = { source: 'MANUAL' }): AdjustStockResult {
  const savedProduct = getProduct(productId);
  if (!savedProduct) return { ok: false, missing: true };
  // Belanja dari Riwayat hanya boleh masuk stok sekali (sama dengan versi HP)
  if (origin.source === 'RIWAYAT_BELANJA' && origin.shoppingItemId && !shoppingItemPending(origin.shoppingItemId)) return { ok: false, stocked: true };
  const errors = adjustErrors(savedProduct, draft);
  if (Object.keys(errors).length || !draft.reason) return { ok: false, errors };
  const adjusted = applyAdjustment(savedProduct, draft);
  const now = new Date().toISOString();
  saveProducts(products().map((row) => (row.id === productId ? { ...row, stock: adjusted.stockAfter, inventoryValue: adjusted.valueAfter, lastPurchasePrice: adjusted.lastPriceAfter, updatedAt: now } : row)));
  const masuk = draft.reason === 'BARANG_MASUK' && draft.direction === 'tambah';
  // Akun Uang Keluar (Log Q-319, sama dengan versi HP): dari belanjanya bila dari Riwayat Belanja, selain itu pilihan Manual
  const item = origin.shoppingItemId ? read<{ id: string; sessionId: string }[]>('db.shoppingItems', []).find((i) => i.id === origin.shoppingItemId) : undefined;
  const shopAccount = item ? read<{ id: string; paidFrom?: 'TUNAI' | 'QRIS' }[]>('db.shoppingSessions', []).find((session) => session.id === item.sessionId)?.paidFrom : undefined;
  addAdjustment({
    id: Crypto.randomUUID(),
    productId,
    direction: draft.direction === 'tambah' ? 'ADD' : 'SUB',
    reason: draft.reason,
    qty: draft.qty,
    totalCost: masuk ? draft.totalCost : null,
    valueDelta: adjusted.valueDelta,
    stockAfter: adjusted.stockAfter,
    lastPriceAfter: adjusted.lastPriceAfter,
    note: draft.note.trim() || null,
    source: origin.source,
    shoppingItemId: origin.shoppingItemId ?? null,
    cashOutDate: masuk ? (origin.purchaseDate ?? now) : null,
    cashAccount: shopAccount ?? origin.cashAccount ?? 'TUNAI',
    createdAt: now,
    stockBefore: savedProduct.stock,
    valueBefore: savedProduct.inventoryValue,
    lastPriceBefore: savedProduct.lastPurchasePrice,
    status: 'VALID',
  });
  return { ok: true, product: { ...savedProduct, stock: adjusted.stockAfter, inventoryValue: adjusted.valueAfter, lastPurchasePrice: adjusted.lastPriceAfter } };
}

/** Kategori aktif untuk produk yang dimunculkan lagi (sama dengan versi HP). */
function liveCategoryId(categoryId: string): string {
  const archived = allCategories().find((category) => category.id === categoryId && category.archivedAt);
  if (!archived) return categoryId;
  const sameName = categories().find((category) => nameKey(category.name) === nameKey(archived.name));
  if (sameName) return sameName.id;
  saveCategories(allCategories().map((category) => (category.id === categoryId ? { ...category, archivedAt: undefined } : category)));
  return categoryId;
}

/** Produk terhapus yang stoknya kembali dimunculkan lagi (sama dengan versi HP). */
export function reviveProducts(productIds: Iterable<string>): string[] {
  const revived: string[] = [];
  for (const id of productIds) {
    const product = products().find((row) => row.id === id && row.archivedAt && row.stock > 0);
    if (!product) continue;
    const taken = takenValues();
    const name = freeProductName(product.name, taken.nameKeys);
    const barcode = product.barcode && barcodeOwner(taken, product.barcode) !== undefined ? undefined : product.barcode;
    const categoryId = liveCategoryId(product.categoryId);
    saveProducts(products().map((row) => (row.id === id ? { ...row, name, barcode, categoryId, archivedAt: undefined } : row)));
    revived.push(name);
  }
  return revived;
}

export function archiveProduct(id: string, shopping: readonly ShoppingPlace[] = []): ArchiveProductResult {
  const savedProduct = getProduct(id);
  if (!savedProduct) return { ok: false, missing: true };
  const blockers = deleteBlockers({ unit: savedProduct.unit, stock: savedProduct.stock, shopping: [...new Set([...shoppingPlacesFor(id), ...shopping])] });
  if (blockers.length) return { ok: false, blockers };
  const now = new Date().toISOString();
  saveProducts(products().map((product) => (product.id === id ? { ...product, archivedAt: now, updatedAt: now } : product)));
  return { ok: true, name: savedProduct.name };
}

/** Stok dan Nilai Persediaan produk (termasuk yang diarsip), untuk pembatalan transaksi versi web. */
export function stockStates(ids: readonly string[]): Map<string, { stock: number; value: number }> {
  return new Map(products().filter((product) => ids.includes(product.id)).map((product) => [product.id, { stock: product.stock, value: product.inventoryValue }]));
}

/** Simpan transaksi versi web (transaksi.web.ts): stok dan Nilai Persediaan produk sesudah penjualan. */
export function applySaleStock(after: ReadonlyMap<string, { stock: number; value: number }>, at: string): void {
  saveProducts(products().map((row) => {
    const state = after.get(row.id);
    return state ? { ...row, stock: state.stock, inventoryValue: state.value, updatedAt: at } : row;
  }));
}
