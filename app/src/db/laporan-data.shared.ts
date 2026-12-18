/** Bentuk data Laporan yang sama untuk versi HP (SQLite) dan versi web (pratinjau). */
import type { AdjustmentRow } from '@/domain/laba-rugi';
import type { ProductUnit } from '@/domain/produk';

/** Satu baris Rincian Penyesuaian (L-04): kejadian Sesuaikan Stok + produk, jumlah, keterangan. */
export interface AdjustmentDetail extends AdjustmentRow {
  productName: string;
  unit: ProductUnit;
  qty: number;
  direction: 'ADD' | 'SUB';
  note: string;
  at: Date;
}

/**
 * Satu pembayaran hutang (uang muka saat transaksi, atau cicilan/pelunasan) di Daftar Pembayaran (Log Q-228). Hanya
 * pembayaran sah milik transaksi sah, sama dengan yang dihitung Uang Masuk (`cashIn`, domain/arus-kas.ts).
 */
export interface DebtPaymentLine {
  id: string;
  transactionId: string;
  number: string;
  customerName: string | null;
  paidAt: Date;
  amount: number;
  /** Cicilan ke berapa untuk transaksi itu (urut waktu bayar, yang sah saja); null = uang muka. */
  installment: number | null;
  /** Pembayaran ini melunasi hutangnya (jumlah bayar sah sampai saat itu ≥ total transaksi). */
  isPayoff: boolean;
  /** Biaya QRIS (MDR) yang tersimpan saat dibayar (0 untuk Tunai). */
  fee: number;
}

/**
 * Satu pembayaran QRIS di Rincian Biaya QRIS (Log Q-231): penjualan QRIS (`isSale`), uang muka, atau cicilan hutang lewat
 * QRIS, dengan biaya MDR yang tersimpan saat dibayar. Jumlah biayanya = baris "Biaya QRIS (MDR)" (`cashIn().mdr`).
 */
export interface QrisFeeLine extends DebtPaymentLine {
  isSale: boolean;
}
