/**
 * Hitungan hutang pelanggan (Fitur 2 §2.6 "Hutang sebelumnya / Total hutang", §2.12 Hutang Pelanggan, Edit §2.10).
 * Murni tanpa UI dan database. Sisa hutang tidak disimpan sebagai angka yang diubah-ubah, tetapi dihitung dari Total
 * transaksi dikurangi pembayaran yang sah (DP + cicilan), supaya pembatalan pembayaran dan sinkronisasi antar HP nanti
 * cukup menambah/menandai riwayat (aturan "siap sinkronisasi").
 */
import { formatRupiah } from './rupiah';
import { twoDigits as two } from './tanggal';

/** Transaksi yang bisa berhutang (kolom `transactions` yang dibutuhkan). */
export interface DebtTransaction {
  id: string;
  number: string;
  customerId: string | null;
  createdAt: Date;
  total: number;
  status: 'VALID' | 'DIBATALKAN';
  paymentMethod: 'TUNAI' | 'QRIS' | 'HUTANG';
}

/** Baris `debt_payments` (DP saat transaksi disimpan, atau cicilan dari §2.12). */
export interface DebtPaymentRow {
  transactionId: string;
  amount: number;
  status: 'VALID' | 'DIBATALKAN';
}

/** Sisa hutang satu transaksi beserta kelebihan bayar (mis. Total dikecilkan lewat Edit setelah dicicil). */
export interface DebtState {
  paid: number;
  remaining: number;
  /** Dibayar melebihi Total → dikembalikan ke pembeli (§2.10); selain itu 0. */
  overpaid: number;
  status: 'LUNAS' | 'BELUM_LUNAS';
}

/** Sisa = Total − semua pembayaran sah; 0 atau kurang = Lunas (§2.12, Edit §2.10). */
export function debtState(total: number, payments: readonly { amount: number; status: DebtPaymentRow['status'] }[]): DebtState {
  const paid = payments.reduce((total, payment) => (payment.status === 'VALID' ? total + payment.amount : total), 0);
  const remaining = Math.max(0, total - paid);
  return { paid, remaining, overpaid: Math.max(0, paid - total), status: remaining > 0 ? 'BELUM_LUNAS' : 'LUNAS' };
}

/**
 * Edit Transaksi hutang membuat Total lebih kecil dari yang sudah dibayar: kelebihannya dikembalikan ke pembeli (§2.10), jadi
 * pembayarannya ikut dikurangi, dari yang paling baru. Hasil: pembayaran yang dikurangi dan sisanya (`kept`, 0 = dibatalkan
 * seluruhnya). Tanpa ini Kas di Laporan tetap menghitung uang yang sudah dikembalikan (audit 07/12/2026, A5).
 * `payments` = pembayaran sah, urut dari yang paling lama.
 */
export function refundCuts(payments: readonly { id: string; amount: number }[], total: number): { id: string; kept: number }[] {
  let excess = payments.reduce((sum, payment) => sum + payment.amount, 0) - total;
  const cuts: { id: string; kept: number }[] = [];
  for (const payment of [...payments].reverse()) {
    if (excess <= 0) break;
    const kept = Math.max(0, payment.amount - excess);
    excess -= payment.amount - kept;
    cuts.push({ id: payment.id, kept });
  }
  return cuts;
}

/** Satu transaksi yang belum lunas, untuk Detail hutang pelanggan. */
export interface OpenDebt {
  transaction: DebtTransaction;
  remaining: number;
}

/** Hutang satu pelanggan: transaksi belum lunas dari yang paling lama (§2.12 Detail). */
export interface CustomerDebt {
  customerId: string;
  remaining: number;
  open: OpenDebt[];
}

/**
 * Daftar hutang (§2.12): hanya pelanggan yang masih punya sisa, diurutkan dari sisa terbesar; di dalamnya transaksi
 * belum lunas dari yang paling lama. Transaksi dibatalkan dan transaksi bukan Hutang tidak dihitung.
 */
export function customerDebts(transactions: readonly DebtTransaction[], payments: readonly DebtPaymentRow[]): CustomerDebt[] {
  const byTx = new Map<string, DebtPaymentRow[]>();
  for (const debtPayment of payments) byTx.set(debtPayment.transactionId, [...(byTx.get(debtPayment.transactionId) ?? []), debtPayment]);
  const byCustomer = new Map<string, OpenDebt[]>();
  for (const tx of transactions) {
    if (tx.status !== 'VALID' || tx.paymentMethod !== 'HUTANG' || !tx.customerId) continue;
    const { remaining } = debtState(tx.total, byTx.get(tx.id) ?? []);
    if (remaining <= 0) continue;
    byCustomer.set(tx.customerId, [...(byCustomer.get(tx.customerId) ?? []), { transaction: tx, remaining }]);
  }
  return [...byCustomer.entries()]
    .map(([customerId, open]) => ({
      customerId,
      remaining: open.reduce((total, debt) => total + debt.remaining, 0),
      open: open.sort((a, b) => a.transaction.createdAt.getTime() - b.transaction.createdAt.getTime()),
    }))
    .sort((a, b) => b.remaining - a.remaining);
}

/** "Total semua hutang" di atas daftar hutang (§2.12). */
export function totalDebt(debts: readonly CustomerDebt[]): number {
  return debts.reduce((total, debt) => total + debt.remaining, 0);
}

/**
 * Baris informasi di Pembayaran → Hutang (§2.6): "Hutang sebelumnya" = sisa hutang lama pelanggan (tidak ditambahkan ke
 * transaksi ini), "Total hutang" = hutang sebelumnya + sisa hutang transaksi ini. Pelanggan belum punya hutang → null
 * (kedua baris tidak muncul).
 */
export function debtInfo(previous: number, remainingNow: number): { previous: number; total: number } | null {
  return previous > 0 ? { previous, total: previous + remainingNow } : null;
}

/** Dialog Bayar Hutang (§2.12): jumlah boleh sebagian, harus lebih dari 0 dan tidak lebih dari sisa transaksi itu. */
export function debtPaymentAllowed(remaining: number, amount: number): boolean {
  return amount > 0 && amount <= remaining;
}

/** [Lunasi semua] (§2.12): satu pembayaran sebesar sisa untuk setiap transaksi belum lunas, dengan satu cara bayar. */
export function payOffAll(debt: CustomerDebt): { transactionId: string; amount: number }[] {
  return debt.open.map((debt) => ({ transactionId: debt.transaction.id, amount: debt.remaining }));
}

/**
 * Pesan pengingat WhatsApp (§2.12, contoh spesifikasi): "Halo Budi, ini pengingat dari Toko Kelontong Pak Huri. Sisa
 * hutang Rp52.500 (02/10 Rp15.000, 09/10 Rp37.500). Terima kasih." Nama sapaan = kata pertama nama pelanggan.
 */
export function debtReminderMessage(customerName: string, storeName: string, debt: CustomerDebt): string {
  const first = customerName.trim().split(/\s+/)[0] ?? customerName;
  const parts = debt.open.map((debt) => `${two(debt.transaction.createdAt.getDate())}/${two(debt.transaction.createdAt.getMonth() + 1)} ${formatRupiah(debt.remaining)}`);
  return `Halo ${first}, ini pengingat dari ${storeName}. Sisa hutang ${formatRupiah(debt.remaining)} (${parts.join(', ')}). Terima kasih.`;
}

/** Bagian pembayaran untuk satu transaksi (hasil pembagian, atau [Bayar] satu transaksi). */
export interface PaymentPart {
  transactionId: string;
  number: string;
  /** Sisa transaksi ini sebelum dibayar. */
  before: number;
  amount: number;
}

/**
 * Bagi satu pembayaran pelanggan ke transaksinya, **dari yang paling lama dulu** (versi usulan T-17, Log Q-160):
 * pembeli biasanya berkata "saya bayar 20 ribu", bukan memilih nota. Transaksi lama dilunasi penuh dulu, sisanya
 * mengurangi transaksi berikutnya. Jumlah melebihi total sisa → dipotong sampai lunas semua (pemanggil menolak lebih dulu).
 */
export function allocatePayment(debt: CustomerDebt, amount: number): PaymentPart[] {
  const parts: PaymentPart[] = [];
  let left = Math.max(0, amount);
  for (const openDebt of debt.open) {
    if (left <= 0) break;
    const pay = Math.min(left, openDebt.remaining);
    parts.push({ transactionId: openDebt.transaction.id, number: openDebt.transaction.number, before: openDebt.remaining, amount: pay });
    left -= pay;
  }
  return parts;
}

/** Pecahan uang yang lazim dibayarkan untuk mencicil hutang. */
const DEBT_QUICK_NOTES = [10000, 20000, 50000, 100000, 200000, 500000];

/**
 * Tombol cepat nominal di kolom kanan keypad Bayar Hutang (pemilik 09/11/2026, Log Q-161), di bawah [Bayar penuh]:
 * sampai 3 pecahan uang lazim yang **lebih kecil dari sisa hutang** (cicilan), dari kecil ke besar. Nominal yang sama
 * dengan sisa tidak ditampilkan karena sudah diwakili [Bayar penuh].
 */
export function debtQuickAmounts(remaining: number): number[] {
  return DEBT_QUICK_NOTES.filter((note) => note < remaining).slice(-3);
}

/**
 * Keterangan satu pembayaran di Daftar Pembayaran (pemilik 17/11/2026, Log Q-228 A): "Uang muka hutang" atau "Cicilan
 * ke-2". `installment` null = uang muka. Tanda Lunas tidak di sini, tetapi badge di samping nomor transaksi (pemilik:
 * "Cicilan ke-n · Lunas" membingungkan).
 */
export function paymentLabel(debtPayment: { installment: number | null }): string {
  return debtPayment.installment === null ? 'Uang muka hutang' : `Cicilan ke-${debtPayment.installment}`;
}
