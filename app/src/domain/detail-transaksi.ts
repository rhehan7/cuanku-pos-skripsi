/**
 * Isi layar Detail Transaksi (T-13, Fitur 2 §2.9). Murni tanpa UI. Berbeda dengan nota (`nota.ts`), layar ini juga
 * menampilkan informasi internal toko: label cara hitung, "termasuk pembulatan", HPP, Keuntungan, riwayat pembayaran.
 */
import type { CalcMode } from './harga-paket';
import { itemSaving, notaQty } from './nota';
import type { ProductUnit } from './produk';
import { formatMinusRupiah, formatRupiah } from './rupiah';
import { twoDigits as two } from './tanggal';

/** Item tersimpan yang dibutuhkan layar detail. */
export interface DetailItem {
  productName: string;
  unit: ProductUnit;
  qty: number;
  calcMethod: CalcMode;
  isCustomPrice: boolean;
  normalPrice: number;
  calcPrice: number;
  finalPrice: number;
  itemDiscount: number;
  roundingDiff: number;
}

/** Baris tambahan di bawah item (§2.9), berurutan dan menjorok seperti di nota. */
export interface ItemNote {
  label: string;
  /** Angka di kolom kanan (hanya Diskon). */
  amount?: string;
}

/**
 * Keterangan di bawah item: label cara hitung bila bukan bawaan toko ("grosir untuk semua"), "Harga eceran: Rp…" bila
 * ada hemat dari eceran (selalu, tidak mengikuti sakelar nota), "Diskon −Rp…" bila ada diskon item.
 */
export function itemNotes(detailItem: DetailItem, defaultMode: CalcMode): ItemNote[] {
  const notes: ItemNote[] = [];
  if (detailItem.calcMethod !== defaultMode) notes.push({ label: detailItem.calcMethod === 'semua' ? 'grosir untuk semua' : 'harga paket + sisanya eceran' });
  if (itemSaving(detailItem) > 0) notes.push({ label: `Harga eceran: ${formatRupiah(detailItem.normalPrice)}` });
  if (detailItem.itemDiscount > 0) notes.push({ label: 'Diskon', amount: formatMinusRupiah(detailItem.itemDiscount) });
  return notes;
}

/** Nama + jumlah item: "Kopi ABC · 13 pcs" (§2.9). */
export const itemTitle = (item: Pick<DetailItem, 'productName' | 'unit' | 'qty'>) => `${item.productName} · ${notaQty(item.unit, item.qty)}`;

/** Harga di kanan item: sebelum diskon item (sama dengan nota), sehingga Subtotal = jumlah harga akhir. */
export const itemAmount = (item: Pick<DetailItem, 'finalPrice' | 'itemDiscount'>) => item.finalPrice + item.itemDiscount;

/**
 * Keterangan pembulatan (§2.9): mode Per item → "termasuk pembulatan +Rp400" di bawah Subtotal (jumlah selisih pembulatan
 * semua item); 0 → tidak tampil. Mode Per total memakai baris "Pembulatan" tersendiri (`totalRounding`).
 */
export function roundingIncluded(items: readonly Pick<DetailItem, 'roundingDiff'>[]): string | null {
  const sum = items.reduce((total, item) => total + item.roundingDiff, 0);
  if (!sum) return null;
  return `termasuk pembulatan ${sum > 0 ? '+' : '−'}${formatRupiah(Math.abs(sum))}`;
}

/** Pembayaran hutang yang tersimpan. */
export interface DetailPayment {
  paidAt: Date;
  amount: number;
  method: 'TUNAI' | 'QRIS';
  kind: 'DP' | 'CICILAN';
  status: 'VALID' | 'DIBATALKAN';
}


/** Baris riwayat pembayaran (§2.9): "09/10 DP (Tunai)", "15/10 Cicilan (QRIS)"; yang dibatalkan ditandai. */
export function paymentLabel(payment: DetailPayment): string {
  const base = `${two(payment.paidAt.getDate())}/${two(payment.paidAt.getMonth() + 1)} ${payment.kind === 'DP' ? 'DP' : 'Cicilan'} (${payment.method === 'QRIS' ? 'QRIS' : 'Tunai'})`;
  return payment.status === 'DIBATALKAN' ? `${base} · dibatalkan` : base;
}

/** Sisa hutang = Total − pembayaran sah (sama dengan `debtState`, ditulis ulang ringkas untuk layar). */
export function remainingDebt(total: number, payments: readonly Pick<DetailPayment, 'amount' | 'status'>[]): number {
  return Math.max(0, total - payments.reduce((total, payment) => (payment.status === 'VALID' ? total + payment.amount : total), 0));
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
/** "09 Okt 2026 · 17:42" (§2.9). */
export const detailDateTime = (date: Date) => `${two(date.getDate())} ${MONTHS[date.getMonth()]} ${date.getFullYear()} · ${two(date.getHours())}:${two(date.getMinutes())}`;

/** Nama cara bayar di layar. */
export const METHOD_NAME = { TUNAI: 'Tunai', QRIS: 'QRIS', HUTANG: 'Hutang' } as const;
