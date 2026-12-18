/**
 * Ubah Belanja (Fitur 4 §4.5 Sedang Belanja, §4.6 Riwayat; Log Q-220, Q-324): aturan "otomatis sampai diubah manual".
 * Didapat ikut Target dan Total Biaya ikut Didapat, sampai kolomnya diubah sendiri oleh user. Setelah itu nilainya tidak
 * ditimpa otomatis lagi (juga di pembukaan berikutnya: tanda manual tersimpan di database).
 *
 * Dipisah dari layar (Log Q-362) supaya aturan ini teruji; layar hanya mengubah isian kolom menjadi angka.
 */
import type { ProductUnit } from './produk';
import { costPrice, estimatedCost } from './rencana-belanja';

export interface ShoppingEditInput {
  unit: ProductUnit;
  /** Nilai tersimpan produk belanja ini. */
  saved: { target: number; got: number; gotManual: boolean; costManual: boolean; lastPrice: number | null; estimatedPrice: number | null };
  /** true = kelompok belanja masih berjalan (Target bisa diubah); false = Riwayat (Target hanya konteks). */
  isActiveSession: boolean;
  /** Target dari kolomnya (dipakai hanya saat kelompok masih berjalan). */
  targetInput: number;
  /** Didapat dari kolomnya, dan apakah diketik berbeda dari angka yang tampil saat kolom dibuka. */
  gotInput: number;
  isGotEdited: boolean;
  /** Total Biaya dari kolomnya (null = kosong), dan apakah diketik berbeda dari angka yang tampil saat kolom dibuka. */
  costInput: number | null;
  isCostEdited: boolean;
}

export interface ShoppingEditValues {
  target: number;
  got: number;
  gotManual: boolean;
  cost: number | null;
  costManual: boolean;
  /** Angka otomatis yang ditampilkan kolom selama belum diubah sendiri. */
  autoGot: number;
  autoCost: number | null;
}

export function shoppingEditValues(input: ShoppingEditInput): ShoppingEditValues {
  const { unit, saved } = input;
  const target = input.isActiveSession ? input.targetInput : saved.target;
  const gotManual = saved.gotManual || input.isGotEdited;
  // Di Riwayat Target tidak berubah, jadi angka otomatis Didapat = Didapat tersimpan
  const autoGot = input.isActiveSession ? target : saved.got;
  const got = gotManual ? input.gotInput : autoGot;
  // Harga otomatis: Harga Beli Terakhir, atau Perkiraan Harga Beli dari Rencana bila belum ada (Log Q-324)
  const autoCost = estimatedCost(unit, got, costPrice(saved.lastPrice, saved.estimatedPrice));
  // Tanpa Harga Beli Terakhir dan tanpa perkiraan tidak ada angka otomatis: Total Biaya selalu dari isian user
  const costManual = saved.costManual || autoCost === null || input.isCostEdited;
  const cost = costManual ? input.costInput : autoCost;
  return { target, got, gotManual, cost, costManual, autoGot, autoCost };
}
