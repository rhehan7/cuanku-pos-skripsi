/**
 * Angka per item dan per transaksi (spesifikasi E.3 pembulatan, E.4): harga hitungan, harga akhir ("Tentukan harga
 * sendiri"), diskon item, harga normal, hemat dari eceran, lalu Subtotal → Diskon tambahan → pembulatan Per total →
 * TOTAL, dan Penjualan untuk Laporan. Dipakai Keranjang (T-05), Pembayaran, Nota, dan Laporan.
 */
import { calcPrice, retailRate, roundPrice, withBasePackage, type CalcMode, type PricePackage, type PriceSettings } from './harga-paket';
import type { ProductUnit } from './produk';

export interface PricedItem {
  /** Jumlah beli: pcs, atau gram untuk produk berat. */
  qty: number;
  mode: CalcMode;
  /** Harga akhir yang diketik kasir ("Tentukan harga sendiri"); kosong = harga hitungan. */
  customPrice?: number;
}

export interface ItemPrice {
  /** Harga hitungan: hasil cara hitung + pembulatan Per item. Patokan diskon item. */
  calc: number;
  /** Harga akhir: yang dibayar (harga sendiri bila diisi, tidak dibulatkan lagi). */
  final: number;
  /** Diskon item = hitungan − akhir, hanya bila harga sendiri lebih rendah. */
  discount: number;
  /** Harga normal (nota & Detail Transaksi): jumlah × tarif satuan terkecil, dibulatkan seperti harga hitungan. */
  normal: number;
  /** Hemat dari eceran: harga normal − harga hitungan (− harga akhir bila harga sendiri lebih tinggi); tidak negatif. */
  saving: number;
  /** Selisih pembulatan item (mode Per item): sesudah − sebelum dibulatkan; 0 untuk harga sendiri. */
  rounding: number;
}

export function itemPrice(item: PricedItem, unit: ProductUnit, basePrice: number, pkgs: readonly PricePackage[], settings: PriceSettings): ItemPrice {
  const priceCalc = calcPrice(item.mode, unit, basePrice, pkgs, item.qty, settings);
  const calc = priceCalc.total;
  const final = item.customPrice ?? calc;
  // Harga normal memakai tarif satuan terkecil (pcs: harga dasar; berat: tarif paket terkecil / harga dasar per kg)
  const { rate } = retailRate(unit, basePrice, withBasePackage(unit, basePrice, pkgs));
  const normalRaw = Math.round(item.qty * rate);
  const normal = settings.rounding === 'item' ? roundPrice(normalRaw, settings.direction) : normalRaw;
  return {
    calc,
    final,
    discount: Math.max(0, calc - final),
    normal,
    saving: Math.max(0, normal - Math.max(calc, final)),
    rounding: item.customPrice === undefined ? calc - priceCalc.beforeRounding : 0,
  };
}

export interface TransactionTotals {
  /** Σ harga akhir item. */
  subtotal: number;
  /** Σ diskon item. */
  itemDiscount: number;
  /** Diskon tambahan (diskon transaksi), paling besar sebesar Subtotal. */
  extraDiscount: number;
  /** Selisih pembulatan item (mode Per item), untuk keterangan "termasuk pembulatan ±Rp…". */
  itemRounding: number;
  /** Baris "Pembulatan" (mode Per total): total setelah dibulatkan − sebelum. */
  totalRounding: number;
  /** Yang dibayar pembeli. */
  total: number;
  /**
   * Penjualan untuk Laporan = Σ harga akhir − Diskon tambahan ± pembulatan Per total (E.4), jadi sama dengan TOTAL:
   * diskon item sudah termasuk di harga akhir, dan harga sendiri yang lebih tinggi bukan diskon.
   */
  sales: number;
}

/** Urutan hitung transaksi (E.3): harga item → diskon item → Subtotal → Diskon tambahan → pembulatan total → TOTAL. */
export function transactionTotals(items: readonly ItemPrice[], extraDiscount: number, settings: PriceSettings): TransactionTotals {
  const subtotal = items.reduce((total, i) => total + i.final, 0);
  const itemDiscount = items.reduce((total, i) => total + i.discount, 0);
  const extra = Math.min(Math.max(0, extraDiscount), subtotal);
  const afterDiscount = subtotal - extra;
  const total = settings.rounding === 'total' ? roundPrice(afterDiscount, settings.direction) : afterDiscount;
  const totalRounding = total - afterDiscount;
  return {
    subtotal,
    itemDiscount,
    extraDiscount: extra,
    itemRounding: items.reduce((total, i) => total + i.rounding, 0),
    totalRounding,
    total,
    sales: total,
  };
}
