/**
 * Titipan antara halaman Scan (T-02) dan halaman pembukanya. Alamat halaman Expo Router hanya bisa membawa teks ke
 * halaman berikutnya, bukan kembali ke halaman sebelumnya, jadi hasil scan dititipkan di sini dengan sebuah kunci lalu
 * diambil halaman pembuka saat tampil lagi (pola sama dengan `packageDraft.ts`). Hanya di memori.
 */

const results = new Map<string, string>();
let counter = 0;
let focusSearch = false;

/** Kunci baru untuk satu form (dibuat sekali per form). */
export const newScanKey = () => `scan-${Date.now()}-${++counter}`;

/** Barcode yang terbaca untuk form produk (Tambah/Edit Produk). */
export function putScanResult(key: string, code: string) {
  results.set(key, code);
}

/** Diambil form saat tampil lagi; hanya sekali. null = tidak ada barcode baru (scan dibatalkan). */
export function takeScanResult(key: string): string | null {
  const code = results.get(key) ?? null;
  results.delete(key);
  return code;
}

/** [Cari Manual] di Scan: kolom cari Catat Transaksi langsung aktif (keyboard muncul) saat halaman itu tampil lagi. */
export function requestSearchFocus() {
  focusSearch = true;
}

/** Diambil Catat Transaksi saat tampil lagi; hanya sekali. */
export function takeSearchFocus(): boolean {
  const shouldFocus = focusSearch;
  focusSearch = false;
  return shouldFocus;
}
