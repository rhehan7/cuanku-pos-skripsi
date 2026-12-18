/**
 * Alat pratinjau (bukan bagian aplikasi): isi produk contoh ke HP ini lewat jalur simpan yang sama dengan Tambah Produk
 * (`addCategory`, `addProduct`). Satu file untuk HP dan web: `@/db/kategori` dan `@/db/produk` otomatis memakai versi `.web`
 * di browser. Hapus semua produk ada di `hapus-produk.ts` (berbeda per platform).
 */
import { addCategory, listCategories } from '@/db/kategori';
import { addProduct } from '@/db/produk';
import type { Product } from '@/domain/produk';
import { nameKey } from '@/domain/produk-baru';

/** Isi produk contoh (kategori dibuat bila belum ada; nama yang sudah ada dilewati). Hasil: jumlah yang ditambahkan. */
export function seedExampleProducts(examples: Omit<Product, 'id'>[]): number {
  let addedCount = 0;
  for (const example of examples) {
    let category = listCategories().find((saved) => nameKey(saved.name) === nameKey(example.category));
    if (!category) {
      const categoryResult = addCategory(example.category);
      if (!categoryResult.ok) continue;
      category = categoryResult.category;
    }
    // Contoh: harga beli = 85% harga jual, supaya Harga Modal dan nilai persediaan terisi masuk akal
    const productResult = addProduct({
      name: example.name,
      categoryId: category.id,
      unit: example.unit,
      price: example.price,
      stock: example.stock,
      minStock: example.minStock,
      cost: Math.round(example.price * 0.85),
      barcode: example.barcode ?? '',
    });
    if (productResult.ok) addedCount++;
  }
  return addedCount;
}
