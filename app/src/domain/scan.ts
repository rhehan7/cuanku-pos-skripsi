/**
 * Hasil scan barcode (Fitur 2 §2.1, T-02). Murni tanpa UI: dari angka yang terbaca kamera ditentukan apa yang terjadi
 * berikutnya di Catat Transaksi, atau apakah angka itu bisa dipakai sebagai Barcode produk (Tambah/Edit Produk).
 */
import type { CartItem } from './keranjang';
import { tapStep } from './keranjang';
import type { Product } from './produk';
import { sameBarcode } from './produk-baru';

/** Angka yang terbaca kamera, tanpa spasi di depan/belakang. */
export const cleanScan = (data: string) => data.trim();

/** Barcode produk hanya berisi angka (aturan P-04, `barcodeError`). */
export const isDigitsOnly = (code: string) => /^\d+$/.test(code);

/** Aturan barcode sama ada di produk-baru.ts (dipakai juga pemeriksaan barcode kembar Tambah/Edit Produk). */
export { sameBarcode };

export type ScanOutcome =
  /** Tidak ada produk dengan barcode ini → Dialog Barcode Tidak Dikenal. */
  | { kind: 'unknown'; code: string }
  /** Produk habis → tidak bisa dijual (sama dengan kartu Habis di Catat Transaksi). */
  | { kind: 'out'; product: Product }
  /** Buka Isi Jumlah. */
  | { kind: 'open'; product: Product }
  /**
   * Produk sudah di keranjang → Isi Jumlah mode ubah (bukan baris baru, §2.1). Produk pcs: jumlahnya langsung ditambah 1
   * (`added`), kasir tinggal menekan [Simpan]; produk berat tidak ditambah otomatis (berat tidak dihitung per buah), jadi
   * `added` 0 dan kasir mengetik beratnya.
   */
  | { kind: 'inCart'; product: Product; qty: number; added: number };

export function scanOutcome(products: readonly Product[], data: string, cart: readonly CartItem[]): ScanOutcome {
  const code = cleanScan(data);
  const product = code ? products.find((product) => !!product.barcode && sameBarcode(product.barcode, code)) : undefined;
  if (!product) return { kind: 'unknown', code };
  if (product.stock <= 0) return { kind: 'out', product };
  const item = cart.find((i) => i.productId === product.id);
  if (!item) return { kind: 'open', product };
  return { kind: 'inCart', product, qty: item.qty, added: product.unit === 'pcs' ? tapStep(product) : 0 };
}
