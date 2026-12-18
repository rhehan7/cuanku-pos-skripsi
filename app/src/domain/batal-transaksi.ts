/**
 * T-15 Batalkan Transaksi (Fitur 2 §2.11, Log Q-173): isi dialog dan alasan. Murni tanpa UI dan database; penyimpanan
 * (status Dibatalkan, stok kembali tepat sebesar HPP, pembayaran hutang ikut batal, atomic) ada di `cancelSale`.
 */
import { formatRupiah } from './rupiah';

/** Pilihan alasan sekali ketuk (versi usulan, Log Q-173); "Lainnya" membuka kolom ketik opsional. */
export const CANCEL_REASONS = ['Salah catat', 'Pembeli tidak jadi', 'Barang dikembalikan', 'Lainnya'] as const;
export type CancelChoice = (typeof CANCEL_REASONS)[number];

/** Panjang alasan yang disimpan (cukup untuk satu kalimat; kolom ketik dibatasi sama). */
export const CANCEL_REASON_MAX = 100;

/**
 * Alasan yang disimpan: pilihan apa adanya; "Lainnya" + teks → teksnya, "Lainnya" tanpa teks → "Lainnya"; versi
 * spesifikasi (hanya teks) → teksnya. Kosong → null (alasan opsional, §2.11).
 */
export function cancelReason(choice: CancelChoice | null, text: string): string | null {
  const typed = text.trim().replace(/\s+/g, ' ').slice(0, CANCEL_REASON_MAX);
  if (choice && choice !== 'Lainnya') return choice;
  return typed || choice;
}

/** Bagian transaksi yang dibaca dialog. */
export interface CancelTarget {
  paymentMethod: 'TUNAI' | 'QRIS' | 'HUTANG';
  total: number;
  customerName: string | null;
  payments: readonly { amount: number; status: 'VALID' | 'DIBATALKAN' }[];
}

/**
 * Akibat pembatalan yang dijelaskan di dialog (pemilik 09/11/2026: uang kembali untuk semua cara bayar + "tidak bisa
 * diurungkan"). Uang ditulis "bila sudah diterima" untuk Tunai/QRIS karena pembatalan juga dipakai untuk salah catat
 * (uangnya belum pernah ada). Hutang: yang sudah dibayar (DP + cicilan) perlu dikembalikan; sisanya hilang dari Piutang.
 */
export function cancelEffects(tx: CancelTarget): string[] {
  const lines = ['Transaksi ditandai Dibatalkan (tidak dihapus) dan keluar dari Penjualan dan Laporan. Stok barangnya dikembalikan.'];
  if (tx.paymentMethod === 'TUNAI') {
    lines.push(`Bila uangnya sudah diterima, kembalikan ${formatRupiah(tx.total)} ke pembeli.`);
  } else if (tx.paymentMethod === 'QRIS') {
    lines.push(`Bila uangnya sudah diterima, kembalikan ${formatRupiah(tx.total)} ke pembeli lewat aplikasi merchant QRIS (transfer balik).`);
  } else {
    const paid = tx.payments.reduce((total, payment) => (payment.status === 'VALID' ? total + payment.amount : total), 0);
    const remaining = Math.max(0, tx.total - paid);
    if (paid > 0) lines.push(`Pembayaran ${formatRupiah(paid)} yang sudah diterima perlu dikembalikan ke pembeli.`);
    if (remaining > 0) lines.push(`Sisa hutang ${formatRupiah(remaining)} dihapus dari daftar hutang${tx.customerName ? ` ${tx.customerName}` : ''}.`);
  }
  lines.push('Pembatalan tidak bisa diurungkan.');
  return lines;
}
