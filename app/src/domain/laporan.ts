/**
 * Penjumlahan Laporan Penjualan dan Laba Rugi (Fitur 3 §3.0, §3.3, §3.4; E.4). Murni tanpa UI; dipakai halaman Laporan
 * dan ringkasan Dashboard saat dibuat.
 *
 * Laporan membaca angka yang SUDAH TERSIMPAN di setiap transaksi (Penjualan, Diskon, HPP per item dalam rupiah bulat),
 * tidak menghitung ulang dari harga atau Harga Modal. Karena semua angka bilangan bulat Rupiah, total periode selalu
 * sama persis dengan jumlah angka barisnya (Log Q-87 aturan 1): total bulan = Σ total harian = Σ transaksi.
 */

import { nameComparer, type ProductUnit } from './produk';

/** Item transaksi yang tersimpan: HPP sudah dikunci dalam rupiah bulat saat transaksi disimpan (E.4). */
export interface ReportItem {
  productId: string;
  /** Nama produk saat dijual (tetap terbaca walau produknya diganti nama / dihapus kemudian). */
  name: string;
  unit: ProductUnit;
  /** pcs, atau gram untuk produk berat. */
  qty: number;
  /** Harga akhir item (setelah diskon item, sebelum Diskon tambahan transaksi). */
  sales: number;
  hpp: number;
}

/** Transaksi yang tersimpan (angka hasil E.4 saat disimpan). */
export interface ReportTransaction {
  status: 'VALID' | 'DIBATALKAN';
  /** Tanggal transaksi (zona waktu HP), format YYYY-MM-DD; hutang dihitung di tanggal transaksi (§3.3). */
  date: string;
  /** Penjualan transaksi = Σ harga akhir item − Diskon tambahan (± pembulatan Per total). */
  sales: number;
  /** Diskon = Σ diskon item + Diskon tambahan. */
  discount: number;
  items: readonly ReportItem[];
}

export interface SalesSummary {
  /** Total Penjualan (§3.3). */
  sales: number;
  /** Jumlah transaksi Valid. */
  count: number;
  discount: number;
  /** Σ HPP item tersimpan (§3.4). */
  hpp: number;
  /** Laba Kotor = Penjualan − HPP; bisa minus bila banyak dijual rugi. */
  grossProfit: number;
}

/** Penjualan satu tanggal yang sudah dijumlahkan: transaksi Valid saja (§3.0). */
export interface SalesDay {
  /** YYYY-MM-DD zona waktu HP. */
  date: string;
  sales: number;
  count: number;
  discount: number;
  hpp: number;
}

/** Penjualan satu produk yang sudah dijumlahkan dari item transaksi Valid. */
export interface SalesProduct {
  productId: string;
  /** Nama pada penjualan terakhir di periode. */
  name: string;
  unit: ProductUnit;
  /** pcs, atau gram untuk produk berat. */
  qty: number;
  /** Σ harga akhir item (sebelum Diskon tambahan transaksi). */
  sales: number;
  hpp: number;
}

/**
 * Penjualan periode yang sudah dijumlahkan per tanggal dan per produk (Log Q-439). Di HP dijumlahkan database (GROUP BY),
 * jadi Laporan setahun tidak perlu membaca 45.000 transaksi + 110.000 item ke memori (±8 detik → ratusan ms); di web dan
 * test dari daftar transaksi lewat `aggregateSales`. Semua rumus Laporan Penjualan memakai bentuk ini.
 */
export interface SalesTotals {
  days: readonly SalesDay[];
  products: readonly SalesProduct[];
}

/** Jumlahkan daftar transaksi menjadi `SalesTotals` (aturan sama dengan versi database): hanya transaksi Valid (§3.0). */
export function aggregateSales(transactions: readonly ReportTransaction[]): SalesTotals {
  const days = new Map<string, SalesDay>();
  const products = new Map<string, SalesProduct>();
  for (const tx of transactions) {
    if (tx.status !== 'VALID') continue;
    const day = days.get(tx.date) ?? { date: tx.date, sales: 0, count: 0, discount: 0, hpp: 0 };
    day.sales += tx.sales;
    day.count += 1;
    day.discount += tx.discount;
    for (const item of tx.items) {
      day.hpp += item.hpp;
      const product = products.get(item.productId);
      if (product) {
        product.qty += item.qty;
        product.sales += item.sales;
        product.hpp += item.hpp;
        product.name = item.name;
      } else {
        products.set(item.productId, { productId: item.productId, name: item.name, unit: item.unit, qty: item.qty, sales: item.sales, hpp: item.hpp });
      }
    }
    days.set(tx.date, day);
  }
  return { days: [...days.values()], products: [...products.values()] };
}

/** Ringkasan Penjualan periode (§3.3): jumlah semua tanggal. */
export function totalsSummary(totals: SalesTotals): SalesSummary {
  let sales = 0;
  let count = 0;
  let discount = 0;
  let hpp = 0;
  for (const day of totals.days) {
    sales += day.sales;
    count += day.count;
    discount += day.discount;
    hpp += day.hpp;
  }
  return { sales, count, discount, hpp, grossProfit: sales - hpp };
}

/** Penjualan per Hari (§3.3): satu baris per tanggal yang ada transaksi Valid, tanggal terbaru di atas. */
export function totalsPerDay(totals: SalesTotals): { date: string; summary: SalesSummary }[] {
  return [...totals.days]
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
    .map((day) => ({ date: day.date, summary: { sales: day.sales, count: day.count, discount: day.discount, hpp: day.hpp, grossProfit: day.sales - day.hpp } }));
}

/** Rincian HPP / Produk Terjual (§3.3, §3.4): per produk jumlah terjual dan HPP. */
export function totalsHppPerProduct(totals: SalesTotals): Map<string, { qty: number; hpp: number }> {
  return new Map(totals.products.map((product) => [product.productId, { qty: product.qty, hpp: product.hpp }]));
}

export interface ProductSold {
  productId: string;
  name: string;
  unit: ProductUnit;
  /** pcs, atau gram untuk produk berat. */
  qty: number;
  /** Σ harga akhir item; sebelum Diskon tambahan transaksi (dibagi per transaksi, bukan per produk). */
  sales: number;
}

/**
 * Produk Terjual (§3.3, pemilik 10/11/2026 Log Q-194 i): per produk, diurutkan dari nilai penjualan terbesar (pcs dan kg
 * tidak bisa dibandingkan langsung), lalu nama. Nama = nama pada penjualan terakhir di periode.
 */
export function totalsProducts(totals: SalesTotals): ProductSold[] {
  const compareNames = nameComparer();
  return totals.products
    .map(({ productId, name, unit, qty, sales }) => ({ productId, name, unit, qty, sales }))
    .sort((a, b) => b.sales - a.sales || compareNames(a.name, b.name));
}

/**
 * Pencocokan Produk Terjual dengan Total Penjualan (Log Q-200): nilai per produk belum dikurangi Diskon tambahan
 * transaksi (dan pembulatan Per total, bisa + atau −), jadi jumlahnya bisa lebih besar dari Total Penjualan. Selisihnya
 * ditampilkan sebagai satu baris supaya angkanya cocok: Σ nilai produk − selisih = Total Penjualan.
 */
export function productsReconciliation(products: readonly ProductSold[], totalSales: number): { itemsTotal: number; difference: number } {
  const itemsTotal = products.reduce((sum, product) => sum + product.sales, 0);
  return { itemsTotal, difference: itemsTotal - totalSales };
}
