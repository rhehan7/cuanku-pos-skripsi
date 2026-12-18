/**
 * Teks dan aturan Isi Jumlah (Fitur 2 §2.2, T-03) yang tidak bergantung tampilan: checkbox cara hitung alternatif dan
 * keterangan "Tentukan harga sendiri".
 */
import type { CalcMode } from './harga-paket';
import { takeOut } from './nilai-persediaan';
import { formatRupiah } from './rupiah';

/** Checkbox menawarkan cara hitung yang bukan bawaan toko (§2.2): bawaan Sisa → "Semua pakai harga grosir", dan sebaliknya. */
export function altModeLabel(defaultMode: CalcMode): string {
  return defaultMode === 'sisa' ? 'Semua pakai harga grosir' : 'Sisa pakai harga eceran';
}

export const otherMode = (calcMode: CalcMode): CalcMode => (calcMode === 'sisa' ? 'semua' : 'sisa');

/**
 * Keterangan di sebelah checkbox cara alternatif: harga hasil cara itu, atau "(harganya sama)" bila sama dengan harga
 * sekarang (checkbox tetap tampil, §2.2).
 */
export function altModeNote(altTotal: number, currentTotal: number): string {
  return altTotal === currentTotal ? '(harganya sama)' : `(${formatRupiah(altTotal)})`;
}

export type CustomPriceNote = { kind: 'diskon'; text: string } | { kind: 'lebih'; text: string; sub: string } | null;

/**
 * Perbandingan harga sendiri dengan harga hitungan (§2.2): lebih rendah = diskon item (harga awal dicoret di dialog);
 * lebih tinggi = bukan diskon, tetap diberi tahu supaya kasir sadar bila salah ketik; sama = tanpa keterangan.
 */
export function customPriceNote(calc: number, final: number): CustomPriceNote {
  if (final < calc) return { kind: 'diskon', text: `Diskon ${formatRupiah(calc - final)} dari harga hitungan` };
  if (final > calc) return { kind: 'lebih', text: `+${formatRupiah(final - calc)} dari harga hitungan ${formatRupiah(calc)}`, sub: '(bukan diskon, tidak tampil di nota)' };
  return null;
}

/**
 * Harga modal untuk jumlah beli (rupiah): sama persis dengan HPP yang nanti disimpan (aturan tanpa selisih E.1, Log
 * Q-91), supaya pesan "di bawah modal" memakai angka yang sama dengan yang tercatat. 0 bila belum ada stok / nilai
 * (tidak dibandingkan, C.5).
 */
export function costForQty(inventoryValueMili: number, stock: number, qty: number): number {
  if (stock <= 0 || inventoryValueMili <= 0 || qty <= 0) return 0;
  // Jumlah melebihi stok tetap ditolak saat disimpan (T-04); untuk perbandingan harga cukup dihitung sebanding
  if (qty > stock) return Math.round((inventoryValueMili * qty) / stock / 1000);
  return takeOut(inventoryValueMili, stock, qty).rupiah;
}
