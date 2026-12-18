/**
 * Dampak transaksi ke stok dan Nilai Persediaan (E.1 "Penjualan", E.4, aturan tanpa selisih Log Q-91/Q-92): simpan,
 * batalkan, dan edit transaksi. Murni tanpa UI dan database; lapisan database memanggilnya di dalam satu transaksi
 * database (atomic) dengan stok dan nilai produk terbaru yang dibaca di transaksi yang sama.
 */
import { returnOut, takeOut } from './nilai-persediaan';

/** Stok dan nilai satu produk: stok pcs / gram, nilai mili-rupiah. */
export interface StockValue {
  stock: number;
  value: number;
}

/** Item yang dijual: satu produk = satu baris (§2.1). */
export interface SaleLine {
  productId: string;
  /** pcs / gram. */
  qty: number;
}

/** Item yang tersimpan di transaksi: HPP sudah dikunci dalam rupiah bulat. */
export interface SoldLine extends SaleLine {
  hpp: number;
}

/** Produk yang stoknya tidak cukup saat disimpan (pemanggil menampilkan Dialog Stok Tidak Cukup, T-04). */
export class StockShortError extends Error {
  constructor(readonly productId: string) {
    super(`Stok tidak cukup: ${productId}`);
  }
}

/**
 * Simpan penjualan: stok berkurang, nilai berkurang sebanding, HPP tiap item = selisih nilai dibulatkan (Q-91).
 * Mengembalikan item ber-HPP dan keadaan produk sesudahnya (salinan baru; `states` tidak diubah).
 * Jumlah melebihi stok → StockShortError (stok tidak boleh minus, §2.2).
 */
export function sell(states: ReadonlyMap<string, StockValue>, lines: readonly SaleLine[]): { sold: SoldLine[]; after: Map<string, StockValue> } {
  const after = new Map(states);
  const sold = lines.map((line) => {
    const state = after.get(line.productId);
    if (!state || line.qty > state.stock) throw new StockShortError(line.productId);
    const taken = takeOut(state.value, state.stock, line.qty);
    after.set(line.productId, { stock: state.stock - line.qty, value: taken.valueAfter });
    return { ...line, hpp: taken.rupiah };
  });
  return { sold, after };
}

/**
 * Batalkan transaksi: stok kembali, nilai kembali **tepat sebesar HPP tercatat** (bukan dihitung ulang dari Harga Modal
 * sekarang), supaya transaksi yang dibatalkan keluar dari Laporan tanpa meninggalkan Rp1 (Q-92 b).
 */
export function cancel(states: ReadonlyMap<string, StockValue>, sold: readonly SoldLine[]): Map<string, StockValue> {
  const after = new Map(states);
  for (const line of sold) {
    // Produk yang sudah diarsip tetap punya baris stok di database; pemanggil selalu mengirim keadaannya
    const state = after.get(line.productId) ?? { stock: 0, value: 0 };
    after.set(line.productId, { stock: state.stock + line.qty, value: returnOut(state.value, line.hpp) });
  }
  return after;
}

/**
 * Edit transaksi (Q-92 b): item lama dikembalikan dulu, lalu item baru dihitung seperti penjualan baru. Jadi stok yang
 * dicek untuk item baru sudah termasuk jumlah lama (mengubah 5 → 6 pcs hanya butuh 1 pcs tambahan di stok).
 */
export function edit(
  states: ReadonlyMap<string, StockValue>,
  oldSold: readonly SoldLine[],
  lines: readonly SaleLine[],
): { sold: SoldLine[]; after: Map<string, StockValue> } {
  return sell(cancel(states, oldSold), lines);
}
