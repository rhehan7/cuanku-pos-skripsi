/**
 * Edit Produk (Fitur 1 §1.6): data produk tersimpan, Harga Modal (Rata-rata), kunci satuan, aturan isian.
 * Murni tanpa UI dan database. Stok pcs = jumlah bulat, stok berat = gram; harga = Rupiah bulat per pcs / per kg;
 * nilai persediaan dalam mili-rupiah (E.1).
 */
import { samePackages, type PricePackage } from './harga-paket';
import type { ProductUnit } from './produk';
import type { ShoppingPlace } from './produk-hapus';
import { cleanName, validateNewProduct, type DraftErrors, type TakenValues } from './produk-baru';

/** Produk seperti tersimpan di database HP (yang dibutuhkan Edit Produk). */
export interface StoredProduct {
  id: string;
  name: string;
  categoryId: string;
  unit: ProductUnit;
  /** Harga Jual per pcs / per kg (Rupiah). */
  price: number;
  /** Stok Minimum: pcs, atau gram. */
  minStock: number;
  barcode: string | null;
  /** Stok Saat Ini: pcs, atau gram. */
  stock: number;
  /** Nilai Persediaan (mili-rupiah). */
  inventoryValue: number;
  /** Harga Beli Terakhir per pcs / per kg; null bila belum pernah ada stok masuk. */
  lastPurchasePrice: number | null;
  /** Harga paket aktif (P-05), urut dari ukuran terkecil. */
  packages?: PricePackage[];
  /** Sudah ada riwayat stok (Stok Awal, Sesuaikan Stok, penjualan), walau stoknya sekarang 0. */
  hasStockHistory?: boolean;
  /** Tempat produk di alur belanja (Rencana, Sedang Belanja, sudah dibeli belum masuk stok); kosong / tidak ada = tidak ada. */
  shopping?: readonly ShoppingPlace[];
  /** Foto produk (Log Q-104); null / tidak ada = belum ada foto. */
  photo?: string | null;
}

/** Isian form Edit Produk (Stok Saat Ini, Harga Beli Terakhir, dan Harga Modal tidak bisa diubah di sini). */
export interface EditProductDraft {
  name: string;
  categoryId: string | null;
  unit: ProductUnit;
  price: number;
  /** null = dikosongkan (wajib, boleh 0). */
  minStock: number | null;
  barcode: string;
  packages?: PricePackage[];
}

export const toDraft = (storedProduct: StoredProduct): EditProductDraft => ({
  name: storedProduct.name,
  categoryId: storedProduct.categoryId,
  unit: storedProduct.unit,
  price: storedProduct.price,
  minStock: storedProduct.minStock,
  barcode: storedProduct.barcode ?? '',
  packages: storedProduct.packages ?? [],
});

/**
 * Harga Modal (Rata-rata) per pcs / per kg, dibulatkan ke Rupiah = Nilai Persediaan ÷ Stok (E.1). Produk berat:
 * nilai mili-rupiah ÷ gram = Rupiah per kg. null bila stok 0 (belum ada modal untuk dirata-rata).
 */
export function averageCost(product: Pick<StoredProduct, 'unit' | 'stock' | 'inventoryValue'>): number | null {
  if (product.stock <= 0) return null;
  return Math.round(product.unit === 'kg' ? product.inventoryValue / product.stock : product.inventoryValue / product.stock / 1000);
}

/**
 * Satuan tidak bisa diubah setelah produk punya stok atau pernah ada stok masuk (§1.4 Satuan [A]): angka stok, nilai,
 * dan harga yang sudah tercatat tidak bisa dipindah antara pcs dan berat. Nanti juga bila sudah ada transaksi.
 */
export function unitLocked(product: Pick<StoredProduct, 'stock' | 'lastPurchasePrice' | 'hasStockHistory' | 'shopping'>): boolean {
  // Riwayat stok ikut mengunci (audit 04/11/2026): produk yang hanya pernah menerima Pemberian Sampel (Harga Beli Terakhir
  // tetap kosong) lalu habis tetap punya jumlah tercatat dalam satuan lama. Alur belanja juga (audit menyeluruh 10/12/2026):
  // Target dan jumlah beli tersimpan dalam satuan lama, jadi "10 pcs" di Rencana terbaca 10 kg setelah satuan diganti
  return product.stock > 0 || product.lastPurchasePrice !== null || !!product.hasStockHistory || (product.shopping?.length ?? 0) > 0;
}

/** Alasan di bawah kolom Satuan yang terkunci, sesuai keadaannya (jangan pernah diam, alasan yang tepat). */
export function unitLockReason(product: Pick<StoredProduct, 'stock' | 'lastPurchasePrice' | 'hasStockHistory' | 'shopping'>): string {
  if (product.stock > 0) return 'Tidak bisa diubah karena produk ini sudah punya stok.';
  if (product.lastPurchasePrice === null && !product.hasStockHistory) {
    if (product.shopping?.includes('rencana')) return 'Tidak bisa diubah karena produk ini ada di Rencana Belanja. Keluarkan dulu dari Rencana Belanja.';
    if (product.shopping?.includes('sedang')) return 'Tidak bisa diubah karena produk ini sedang dibelanjakan. Selesaikan belanjanya dulu.';
    if (product.shopping?.includes('riwayat')) return 'Tidak bisa diubah karena produk ini sudah dibeli tetapi belum masuk stok. Masukkan ke stok dulu.';
  }
  return 'Tidak bisa diubah karena produk ini sudah pernah punya stok. Jumlah yang tercatat memakai satuan ini.';
}

/**
 * Aturan isian sama dengan Tambah Produk (nama & barcode unik, kategori, harga jual, stok minimum), tanpa Stok Saat Ini.
 * `taken` = nama/barcode produk LAIN (produk ini sendiri tidak dihitung bentrok dengan namanya sendiri).
 */
export function validateEditProduct(draft: EditProductDraft, taken: TakenValues): DraftErrors {
  return validateNewProduct({ ...draft, stock: 0, cost: 0 }, taken);
}

/** Ada isian yang berbeda dari yang tersimpan (untuk konfirmasi keluar tanpa menyimpan). */
export function editChanged(original: EditProductDraft, edited: EditProductDraft): boolean {
  return (
    cleanName(edited.name) !== cleanName(original.name) ||
    edited.categoryId !== original.categoryId ||
    edited.unit !== original.unit ||
    edited.price !== original.price ||
    edited.minStock !== original.minStock ||
    edited.barcode.trim() !== original.barcode.trim() ||
    !samePackages(original.packages ?? [], edited.packages ?? [])
  );
}
