/**
 * Transaksi tersimpan yang dibaca ulang (Layar Nota T-10, Riwayat Transaksi, Detail Transaksi; §2.7–§2.9). Sama untuk
 * versi HP (transaksi-baca.ts) dan web (transaksi-baca.web.ts). Semua uang rupiah bulat; jumlah pcs / gram.
 */
import type { CalcMode, PriceSettings } from '@/domain/harga-paket';
import type { ProductUnit } from '@/domain/produk';

export interface SavedItem {
  productId: string;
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
  hpp: number;
}

export interface SavedPayment {
  paidAt: Date;
  amount: number;
  method: 'TUNAI' | 'QRIS';
  kind: 'DP' | 'CICILAN';
  status: 'VALID' | 'DIBATALKAN';
}

export interface SavedTransaction {
  id: string;
  number: string;
  createdAt: Date;
  /** null = Pembeli Tanpa Nama. Nama dibaca dari data pelanggan sekarang (ubah nama tampil di transaksi lama, §2.4). */
  customer: { id: string; name: string } | null;
  status: 'VALID' | 'DIBATALKAN';
  /** Alasan pembatalan bila diisi (§2.11); null bila tidak dibatalkan / tanpa alasan. */
  cancelReason: string | null;
  paymentMethod: 'TUNAI' | 'QRIS' | 'HUTANG';
  paymentStatus: 'LUNAS' | 'BELUM_LUNAS';
  subtotal: number;
  extraDiscount: number;
  totalRounding: number;
  total: number;
  discount: number;
  cashReceived: number | null;
  changeAmount: number | null;
  mdrFee: number;
  totalHpp: number;
  profit: number;
  items: SavedItem[];
  /** DP dan cicilan, urut waktu. */
  payments: SavedPayment[];
  /** Pengaturan pembulatan saat disimpan (snapshot); Edit Transaksi memakai yang sama. */
  roundingMode: PriceSettings['rounding'];
  roundingDirection: PriceSettings['direction'];
  /** Hutang: waktu lunas (null = belum lunas / bukan hutang). */
  paidOffAt: Date | null;
  /** Riwayat Edit Transaksi (Log Q-174), urut waktu; kosong = belum pernah diedit. */
  edits: SavedEdit[];
}

/** Satu kali simpan Edit Transaksi: total sebelum → sesudah dan daftar perubahannya (seperti di dialog konfirmasi). */
export interface SavedEdit {
  editedAt: Date;
  totalBefore: number;
  totalAfter: number;
  changes: string[];
}

/** Baris Riwayat Transaksi (§2.8): ringkas, tanpa item. */
export interface TransactionSummary {
  id: string;
  number: string;
  createdAt: Date;
  customerName: string | null;
  total: number;
  status: 'VALID' | 'DIBATALKAN';
  paymentMethod: 'TUNAI' | 'QRIS' | 'HUTANG';
  paymentStatus: 'LUNAS' | 'BELUM_LUNAS';
}
