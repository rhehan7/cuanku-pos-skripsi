/**
 * Nilai stok barang (Laporan, kartu Stok Barang + halaman rinciannya; pemilik 20/11/2026, Log Q-329, Q-333). Murni tanpa
 * UI dan database.
 */
import { toRupiah } from './nilai-persediaan';
import { nameComparer, type ProductUnit } from './produk';
import { stockValueRounding } from './pembulatan-modal';
import { averageCost } from './produk-edit';

/** Data produk yang dibutuhkan: Nilai Persediaan dalam mili-rupiah, stok dalam pcs / gram. */
export interface StockValueSource {
  id: string;
  name: string;
  unit: ProductUnit;
  stock: number;
  inventoryValue: number;
}

export interface StockValueRow {
  id: string;
  name: string;
  unit: ProductUnit;
  stock: number;
  /** Harga Modal (Rata-rata) per pcs / per kg, dibulatkan ke Rupiah (sama dengan Edit Produk). */
  averageCost: number | null;
  /** Nilai stok produk ini dalam Rupiah. */
  value: number;
  /** Selisih pembulatan: value − Stok × Harga Modal bulat (Log Q-334); 0 = hitungannya pas. */
  rounding: number;
}

/**
 * Daftar nilai stok per produk + totalnya. Hanya produk yang stoknya ada (stok 0 = nilai 0, tidak perlu dilihat). Urut nilai
 * terbesar dulu (modal paling banyak tertanam), sama besar → nama A–Z. Total = jumlah angka baris yang tampil (aturan angka
 * rupiah tanpa selisih, Log Q-87/Q-92): setiap baris dibulatkan dulu, lalu dijumlah, jadi hitungan manual selalu cocok.
 */
export function stockValueRows(products: readonly StockValueSource[]): { rows: StockValueRow[]; total: number } {
  const compareNames = nameComparer();
  const rows = products
    .filter((product) => product.stock > 0)
    .map((product) => {
      const row = { id: product.id, name: product.name, unit: product.unit, stock: product.stock, averageCost: averageCost(product), value: toRupiah(product.inventoryValue) };
      return { ...row, rounding: stockValueRounding({ ...row, inventoryValue: product.inventoryValue }) };
    })
    .sort((a, b) => b.value - a.value || compareNames(a.name, b.name));
  return { rows, total: rows.reduce((sum, row) => sum + row.value, 0) };
}
