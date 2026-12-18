/**
 * Kelola Kategori (P-12, Fitur 1 §1.4, Log Q-37): ubah nama kategori dan hapus kategori. Hapus berupa arsip dan hanya
 * bila kategori tidak dipakai produk (aktif) mana pun.
 */
import { searchProducts } from './produk';
import { cleanName, nameCharError, nameKey } from './produk-baru';

/**
 * Kolom cari kategori (Log Q-51) muncul bila kategori lebih dari 8 (kira-kira lebih dari satu layar daftar), di Pilih
 * kategori dan Kelola Kategori; di bawah itu daftarnya cukup dilihat langsung.
 */
export const CATEGORY_SEARCH_ABOVE = 8;
export const showCategorySearch = (total: number, query: string) => total > CATEGORY_SEARCH_ABOVE || query !== '';

/** Cari kategori: sama dengan cari produk (§1.1), setiap kata ketikan harus ada di nama, tidak peka huruf besar/kecil. */
export const searchCategories = <T extends { name: string }>(list: T[], query: string): T[] => searchProducts(list, query);

/** Ubah nama: null = boleh disimpan. Mengganti huruf besar/kecil nama sendiri (mis. "minuman" → "Minuman") boleh. */
export function renameCategoryError(name: string, currentKey: string, activeKeys: ReadonlySet<string>): string | null {
  if (!cleanName(name)) return 'Isi nama kategori.';
  const badChars = nameCharError(name);
  if (badChars) return badChars;
  const key = nameKey(name);
  if (key !== currentKey && activeKeys.has(key)) return 'Nama ini sudah dipakai kategori lain. Pakai nama lain.';
  return null;
}

/** Nama yang diketik sama persis dengan yang tersimpan (setelah spasi dirapikan) → tidak ada yang diubah. */
export const categoryNameUnchanged = (current: string, typed: string) => cleanName(typed) === current;

/** Produk yang ditampilkan sebagai tombol di dialog "Kategori Belum Bisa Dihapus"; sisanya disebut jumlahnya. */
export const IN_USE_SHOWN = 5;

/** Isi dialog "Kategori Belum Bisa Dihapus" (§1.4): alasan + jalan keluarnya, dan sisa produk di luar yang ditampilkan. */
export function categoryInUse(name: string, productCount: number): { message: string; more: string | null } {
  return {
    message: `“${name}” masih dipakai ${productCount} produk. Pindahkan produknya dulu ke kategori lain lewat Edit Produk.`,
    more: productCount > IN_USE_SHOWN ? `Dan ${productCount - IN_USE_SHOWN} produk lainnya. Cari di Kelola Produk & Stok.` : null,
  };
}
