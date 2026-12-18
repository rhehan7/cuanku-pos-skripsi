/**
 * Uang Masuk per akun dan Piutang (Fitur 3 §3.5; aturan dari Fitur 2 §2.6, §2.11, §2.12). Murni tanpa UI dan database;
 * dipakai halaman Laporan saat dibuat. Semua uang rupiah bulat dari angka yang tersimpan (tidak dihitung ulang).
 *
 * - Penjualan: transaksi Tunai/QRIS sebesar Total pada tanggal transaksi; uang muka (DP) transaksi hutang pada tanggal
 *   bayarnya. Pembayaran hutang (cicilan/pelunasan) = kategori sendiri, bukan penjualan baru.
 * - Akun mengikuti cara bayar: Tunai → Kas Tunai (laci), QRIS → Saldo QRIS. Saldo QRIS bertambah nominal − Biaya MDR;
 *   Biaya MDR dicatat sebagai Uang Keluar "Biaya QRIS (MDR)".
 * - Transaksi dibatalkan keluar seluruhnya, termasuk pembayaran yang sudah diterima (dikembalikan ke pembeli, §2.11).
 */

export type Account = 'TUNAI' | 'QRIS';

/** Nama akun kas yang tampil ke user. */
export const ACCOUNT_LABEL: Record<Account, string> = { TUNAI: 'Kas Tunai (uang di laci)', QRIS: 'Saldo QRIS' };

export interface CashTransaction {
  id: string;
  createdAt: Date;
  status: 'VALID' | 'DIBATALKAN';
  paymentMethod: 'TUNAI' | 'QRIS' | 'HUTANG';
  total: number;
  /** Biaya MDR transaksi QRIS (0 selain QRIS). */
  mdrFee: number;
}

export interface CashPayment {
  transactionId: string;
  paidAt: Date;
  amount: number;
  method: Account;
  mdrFee: number;
  kind: 'DP' | 'CICILAN';
  status: 'VALID' | 'DIBATALKAN';
}

export interface CashIn {
  /** Uang Masuk kategori Penjualan per akun (transaksi Tunai/QRIS + DP hutang). */
  sales: Record<Account, number>;
  /** Bagian dari `sales`: uang muka (DP) transaksi hutang per akun (Rincian Uang Masuk pilihan A memisahkannya, Log Q-228). */
  downPayments: Record<Account, number>;
  /** Uang Masuk kategori Pembayaran hutang per akun (cicilan/pelunasan). */
  debtPayments: Record<Account, number>;
  /** Biaya QRIS (MDR) periode: Uang Keluar otomatis. */
  mdr: number;
}

const inRange = (date: Date, from: Date, to: Date) => date >= from && date < to;

/** Uang Masuk periode [from, to) per kategori dan akun, plus Biaya MDR. */
export function cashIn(transactions: readonly CashTransaction[], payments: readonly CashPayment[], from: Date, to: Date): CashIn {
  const out: CashIn = { sales: { TUNAI: 0, QRIS: 0 }, downPayments: { TUNAI: 0, QRIS: 0 }, debtPayments: { TUNAI: 0, QRIS: 0 }, mdr: 0 };
  const valid = new Map(transactions.filter((t) => t.status === 'VALID').map((t) => [t.id, t]));
  for (const t of valid.values()) {
    if (t.paymentMethod === 'HUTANG' || !inRange(t.createdAt, from, to)) continue;
    out.sales[t.paymentMethod] += t.total;
    out.mdr += t.mdrFee;
  }
  for (const payment of payments) {
    // Pembayaran yang dibatalkan, atau milik transaksi yang dibatalkan, tidak dihitung
    if (payment.status !== 'VALID' || !valid.has(payment.transactionId) || !inRange(payment.paidAt, from, to)) continue;
    (payment.kind === 'DP' ? out.sales : out.debtPayments)[payment.method] += payment.amount;
    if (payment.kind === 'DP') out.downPayments[payment.method] += payment.amount;
    out.mdr += payment.mdrFee;
  }
  return out;
}

/**
 * Piutang per akhir periode (§3.5): total sisa hutang transaksi Hutang yang sah dan dibuat sebelum `end`, dikurangi
 * pembayaran sah yang diterima sebelum `end`. Transaksi dibatalkan tidak dihitung.
 */
export function receivableAt(transactions: readonly CashTransaction[], payments: readonly CashPayment[], end: Date): number {
  // Pembayaran sah sebelum `end` dijumlahkan per transaksi sekali jalan. Dulu setiap transaksi hutang menyaring seluruh
  // daftar pembayaran (hutang × pembayaran): dengan data setahun (4.453 hutang × 7.582 pembayaran) Laporan butuh puluhan
  // detik di HP (Log Q-439)
  const paidBefore = new Map<string, number>();
  for (const payment of payments) {
    if (payment.status === 'VALID' && payment.paidAt < end) paidBefore.set(payment.transactionId, (paidBefore.get(payment.transactionId) ?? 0) + payment.amount);
  }
  let sum = 0;
  for (const t of transactions) {
    if (t.status !== 'VALID' || t.paymentMethod !== 'HUTANG' || t.createdAt >= end) continue;
    sum += Math.max(0, t.total - (paidBefore.get(t.id) ?? 0));
  }
  return sum;
}
