import type { PricePackage } from '@/domain/harga-paket';
import type { ProductUnit } from '@/domain/produk';

/**
 * Titipan data antara form produk (Tambah/Edit Produk) dan halaman Pengaturan Harga (P-05). Alamat halaman Expo Router
 * hanya bisa membawa teks, jadi form menitipkan data produk + harga paketnya di sini dengan sebuah kunci, membuka
 * `/p05?draft=kunci`, lalu mengambil hasilnya saat halaman form tampil lagi. Hanya di memori, bukan database: harga
 * paket baru tersimpan ke database bersama produknya saat [Simpan Produk] / [Simpan Perubahan].
 */
export interface PackageDraftData {
  productName: string;
  unit: ProductUnit;
  /** Harga Jual per pcs / per kg. */
  basePrice: number;
  packages: PricePackage[];
  /** Nama tombol simpan di form asal, untuk pesan "Tekan … supaya ikut tersimpan"; null = contoh (tidak disimpan). */
  saveLabel: 'Simpan Produk' | 'Simpan Perubahan' | null;
  /**
   * Persediaan untuk menghitung harga modal setiap paket (C.5): Nilai Persediaan (mili-rupiah) dan stok (pcs / gram).
   * Tambah Produk: Stok Saat Ini × Harga Beli Stok Saat Ini; Edit Produk: persediaan tersimpan. null = belum ada stok /
   * harga beli, jadi tidak dibandingkan.
   */
  stockValue: { value: number; stock: number } | null;
}

const drafts = new Map<string, { data: PackageDraftData; result: PricePackage[] | null }>();
let counter = 0;

/** Kunci baru untuk satu form (dibuat sekali per form). */
export const newDraftKey = () => `paket-${Date.now()}-${++counter}`;

export function openPackageDraft(key: string, data: PackageDraftData) {
  drafts.set(key, { data, result: null });
}

export const readPackageDraft = (key: string | undefined): PackageDraftData | null => (key ? (drafts.get(key)?.data ?? null) : null);

/** [Simpan] di P-05: hasil dititipkan untuk diambil form. */
export function savePackageDraft(key: string, packages: PricePackage[]) {
  const savedDraft = drafts.get(key);
  if (savedDraft) savedDraft.result = packages;
}

/** Diambil form saat tampil lagi; hanya sekali (setelah diambil, titipan dikosongkan). null = tidak ada yang disimpan. */
export function takePackageResult(key: string): PricePackage[] | null {
  const savedDraft = drafts.get(key);
  if (!savedDraft?.result) return null;
  const result = savedDraft.result;
  drafts.delete(key);
  return result;
}
