/** Bentuk data Rincian Pembelian dan pembatalannya, sama untuk versi HP (SQLite) dan versi web (pratinjau). */
import type { PurchaseCancelPlan } from '@/domain/batal-barang-masuk';
import type { ProductUnit } from '@/domain/produk';

/** Satu Barang Masuk di Rincian Pembelian (L-06). */
export interface PurchaseLine {
  id: string;
  productId: string;
  productName: string;
  unit: ProductUnit;
  qty: number;
  totalCost: number;
  cashOutAt: Date;
  source: 'MANUAL' | 'RIWAYAT_BELANJA' | 'PRODUK_BARU';
  status: 'VALID' | 'DIBATALKAN';
  /** Akun Uang Keluar (Log Q-319). */
  account: 'TUNAI' | 'QRIS';
}

/** Rencana pembatalan untuk dialog: keadaan sebelum/sesudah dalam rupiah & satuan yang siap ditampilkan. */
export type PurchaseCancelPreview = PurchaseCancelPlan & {
  productName: string;
  unit: ProductUnit;
  stockNow: number;
  /** Harga Modal (Rupiah per pcs / per kg) sekarang dan sesudah; null bila stok 0. */
  costNow: number | null;
  costAfter: number | null;
};

export type CancelPurchaseResult = { ok: true; difference: number } | { ok: false; message: string };
