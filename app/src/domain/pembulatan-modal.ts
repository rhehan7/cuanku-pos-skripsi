/**
 * Keterangan pembulatan Harga Modal (aturan Q-87 no.2 "dibulatkan" yang belum terpasang, diperjelas pemilik 20/11/2026,
 * Log Q-334): bila angka dibulatkan, user diberi tahu berapa pembulatannya, supaya hitungan sendiri tidak membingungkan.
 * Murni tanpa UI.
 */
import { formatRupiahPecahan } from './harga-paket';
import { toRupiah } from './nilai-persediaan';
import type { ProductUnit } from './produk';
import { formatRupiah } from './rupiah';
import { exactAverageCost, valueOf } from './sesuaikan-stok';

interface StockState {
  unit: ProductUnit;
  stock: number;
  /** Nilai Persediaan (mili-rupiah). */
  inventoryValue: number;
}

/**
 * "Harga Modal dibulatkan dari ±Rp3.333,33/pcs." bila Harga Modal (Nilai Persediaan ÷ Stok) tidak bulat; null bila bulat
 * atau stok 0. "±" = pecahannya berulang (mis. Rp10.000 ÷ 3), ditulis 2 angka di belakang koma (format `formatRupiahPecahan`).
 */
export function averageCostRoundingNote(state: StockState): string | null {
  const exact = exactAverageCost(state);
  if (exact === null) return null;
  // Selisih sangat kecil dari pembagian komputer tidak dianggap pecahan
  if (Math.abs(exact - Math.round(exact)) < 1e-6) return null;
  return `Harga Modal dibulatkan dari ${formatRupiahPecahan(exact)}/${state.unit}.`;
}

/**
 * Selisih pembulatan di rincian nilai stok (L-09): Nilai stok − (Stok × Harga Modal yang sudah dibulatkan), dalam Rupiah.
 * Mis. 3 pcs senilai Rp10.000 → Harga Modal Rp3.333 → 3 × Rp3.333 = Rp9.999 → pembulatan +Rp1. 0 bila hitungannya pas.
 */
export function stockValueRounding(state: StockState & { averageCost: number | null; value: number }): number {
  if (state.averageCost === null) return 0;
  return state.value - toRupiah(valueOf(state.unit, state.stock, state.averageCost));
}

/**
 * Total Biaya untuk contoh pratinjau [Contoh Harga Modal dibulatkan] (Log Q-336): Barang Masuk `qty` pcs seharga ±`unitPrice`
 * per pcs yang membuat Harga Modal sesudahnya pecahan (supaya keterangan pembulatan tampil), untuk produk pcs apa pun.
 * Mulai dari qty × unitPrice, dinaikkan Rp1 sampai hasilnya tidak bulat (paling lama beberapa langkah).
 */
export function roundingExampleCost(state: StockState, qty: number, unitPrice: number): number {
  let cost = Math.max(1, qty * unitPrice);
  for (let i = 0; i < 1000; i++, cost++) {
    // Barang Masuk menambah Nilai Persediaan sebesar Total Biaya (rupiah → mili-rupiah)
    if (averageCostRoundingNote({ unit: state.unit, stock: state.stock + qty, inventoryValue: state.inventoryValue + cost * 1000 })) return cost;
  }
  return cost;
}

/**
 * "+ Rp1 pembulatan" / "− Rp2 pembulatan"; kosong bila 0. Ditulis sesudah "Stok 3 pcs × Rp3.333/pcs", jadi terbaca seperti
 * hitungan: 3 × Rp3.333 + Rp1 = nilai di baris itu.
 */
export function roundingText(rupiah: number): string {
  if (rupiah === 0) return '';
  return `${rupiah > 0 ? '+' : '−'} ${formatRupiah(Math.abs(rupiah))} pembulatan`;
}
