/**
 * Isi transaksi yang disimpan (Fitur 2 §2.7, spesifikasi E.4, model data F `transactions` + `transaction_items`). Murni
 * tanpa UI dan database: dari isi keranjang, Diskon tambahan, pengaturan harga, dan persediaan terbaru disusun semua
 * angka yang dikunci saat transaksi disimpan (T-09). Lapisan database memanggilnya di dalam satu transaksi database
 * (atomic), dengan persediaan yang dibaca di transaksi yang sama.
 *
 * Aturan angka: harga per item E.2–E.4 (`harga-item.ts`), HPP tanpa selisih (Log Q-91/Q-92, `stok-transaksi.ts`),
 * Penjualan = TOTAL, Diskon = Σ diskon item + Diskon tambahan, Keuntungan = Penjualan − HPP (disimpan per transaksi,
 * tidak per item, Log Q-92 d).
 */
import type { CalcMode, PricePackage, PriceSettings } from './harga-paket';
import { itemPrice, transactionTotals } from './harga-item';
import type { CartItem } from './keranjang';
import type { ProductUnit } from './produk';
import { sell, type StockValue } from './stok-transaksi';

/** Satu baris keranjang beserta data produk yang dibutuhkan untuk menghitung harganya. */
export interface SaleLine {
  item: CartItem;
  product: { id: string; name: string; unit: ProductUnit; price: number };
  pkgs: readonly PricePackage[];
}

/** Item transaksi yang disimpan (kolom `transaction_items`). Semua uang rupiah bulat. */
export interface TransactionItemRecord {
  productId: string;
  /** Nama saat dijual (nota lama tetap benar walau produk diganti nama). */
  productName: string;
  unit: ProductUnit;
  /** pcs / gram. */
  qty: number;
  calcMethod: CalcMode;
  isCustomPrice: boolean;
  normalPrice: number;
  calcPrice: number;
  finalPrice: number;
  itemDiscount: number;
  /** Selisih pembulatan Per item. */
  roundingDiff: number;
  hpp: number;
}

/** Angka transaksi yang disimpan (kolom `transactions`, tanpa pembayaran). */
export interface TransactionRecord {
  items: TransactionItemRecord[];
  /** Pengaturan pembulatan saat disimpan (snapshot, transaksi lama tidak ikut berubah bila pengaturan diganti). */
  roundingMode: PriceSettings['rounding'];
  roundingDirection: PriceSettings['direction'];
  subtotal: number;
  extraDiscount: number;
  /** Baris Pembulatan (mode Per total). */
  totalRounding: number;
  /** Yang dibayar pembeli; juga Penjualan untuk Laporan. */
  total: number;
  /** Diskon = Σ diskon item + Diskon tambahan. */
  discount: number;
  totalHpp: number;
  /** Keuntungan = Penjualan − HPP; bisa minus. */
  profit: number;
}

/**
 * Susun transaksi dari isi keranjang. `stock`: persediaan terbaru setiap produk di keranjang. Hasil `stockAfter` ditulis
 * ke database bersama transaksinya. Jumlah melebihi stok → StockShortError dari `sell` (T-04 menangani sebelum simpan).
 */
export function buildTransaction(
  lines: readonly SaleLine[],
  extraDiscount: number,
  settings: PriceSettings,
  stock: ReadonlyMap<string, StockValue>,
): { record: TransactionRecord; stockAfter: Map<string, StockValue> } {
  const prices = lines.map((line) => itemPrice(line.item, line.product.unit, line.product.price, line.pkgs, settings));
  const totals = transactionTotals(prices, extraDiscount, settings);
  const { sold, after } = sell(
    stock,
    lines.map((line) => ({ productId: line.product.id, qty: line.item.qty })),
  );
  const items = lines.map<TransactionItemRecord>((line, i) => ({
    productId: line.product.id,
    productName: line.product.name,
    unit: line.product.unit,
    qty: line.item.qty,
    calcMethod: line.item.mode,
    isCustomPrice: line.item.customPrice !== undefined,
    normalPrice: prices[i].normal,
    calcPrice: prices[i].calc,
    finalPrice: prices[i].final,
    itemDiscount: prices[i].discount,
    roundingDiff: prices[i].rounding,
    hpp: sold[i].hpp,
  }));
  const totalHpp = items.reduce((total, item) => total + item.hpp, 0);
  return {
    record: {
      items,
      roundingMode: settings.rounding,
      roundingDirection: settings.direction,
      subtotal: totals.subtotal,
      extraDiscount: totals.extraDiscount,
      totalRounding: totals.totalRounding,
      total: totals.total,
      discount: totals.itemDiscount + totals.extraDiscount,
      totalHpp,
      profit: totals.sales - totalHpp,
    },
    stockAfter: after,
  };
}
