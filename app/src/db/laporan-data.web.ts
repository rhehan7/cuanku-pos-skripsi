/** Versi web (pratinjau di browser saja) dari laporan-data.ts: data di prefs (localStorage), hasil sama. */
import { cashEntriesBefore } from '@/db/catatan-kas';
import { getPref } from '@/db/prefs';
import type { CashPayment, CashTransaction } from '@/domain/arus-kas';
import type { PurchaseRow } from '@/domain/arus-kas-keluar';
import type { AdjustmentRow } from '@/domain/laba-rugi';
import { aggregateSales, type ReportTransaction } from '@/domain/laporan';
import type { ReportSource } from '@/domain/laporan-halaman';
import type { AdjustmentDetail, DebtPaymentLine, QrisFeeLine } from './laporan-data.shared';
import type { ProductUnit } from '@/domain/produk';
import { purchaseCancelAdjustments } from './pembelian';
import { twoDigits as two } from '@/domain/tanggal';
export type { AdjustmentDetail, DebtPaymentLine, QrisFeeLine } from './laporan-data.shared';

const read = <T,>(key: string): T[] => {
  try {
    const raw = getPref(key);
    return raw ? (JSON.parse(raw) as T[]) : [];
  } catch {
    return [];
  }
};

export function cashData(end: Date): { transactions: CashTransaction[]; payments: CashPayment[] } {
  const cashTransactions = read<{ id: string; createdAt: string; status: CashTransaction['status']; paymentMethod: CashTransaction['paymentMethod']; total: number; mdrFee?: number }>('db.transactions')
    .map((t) => ({ id: t.id, createdAt: new Date(t.createdAt), status: t.status, paymentMethod: t.paymentMethod, total: t.total, mdrFee: t.mdrFee ?? 0 }))
    .filter((t) => t.createdAt < end);
  const payments = read<{ transactionId: string; paidAt: string; amount: number; method: CashPayment['method']; mdrFee?: number; kind: CashPayment['kind']; status: CashPayment['status'] }>('db.debtPayments')
    .map((payment) => ({ transactionId: payment.transactionId, paidAt: new Date(payment.paidAt), amount: payment.amount, method: payment.method, mdrFee: payment.mdrFee ?? 0, kind: payment.kind, status: payment.status }))
    .filter((payment) => payment.paidAt < end);
  return { transactions: cashTransactions, payments };
}

/** Versi web: riwayat stok di prefs belum punya status (pembatalan Barang Masuk belum dibuat), jadi semuanya sah. */
export function purchaseData(end: Date): PurchaseRow[] {
  const names = new Map(read<{ id: string; name: string }>('db.products').map((product) => [product.id, product.name]));
  return read<{ productId: string; reason: string; source: PurchaseRow['source']; status?: PurchaseRow['status']; totalCost: number | null; cashOutDate: string | null; cashAccount?: PurchaseRow['account'] }>('db.stockAdjustments')
    .filter((a) => a.reason === 'BARANG_MASUK' && a.cashOutDate && new Date(a.cashOutDate) < end)
    .map((a) => ({ productName: names.get(a.productId) ?? '', reason: a.reason, source: a.source, status: a.status ?? 'VALID', totalCost: a.totalCost, cashOutAt: new Date(a.cashOutDate as string), account: a.cashAccount ?? 'TUNAI' }));
}

const localDay = (day: Date) => `${day.getFullYear()}-${two(day.getMonth() + 1)}-${two(day.getDate())}`;

/** Versi web dari salesData (sama dengan versi HP). */
export function salesData(from: Date, to: Date): ReportTransaction[] {
  return read<{ status: ReportTransaction['status']; createdAt: string; total: number; discount: number; items: { productId: string; productName: string; unit: ProductUnit; qty: number; finalPrice: number; hpp: number }[] }>('db.transactions')
    .filter((t) => new Date(t.createdAt) >= from && new Date(t.createdAt) < to)
    .map((t) => ({ status: t.status, date: localDay(new Date(t.createdAt)), sales: t.total, discount: t.discount, items: t.items.map((i) => ({ productId: i.productId, name: i.productName, unit: i.unit, qty: i.qty, sales: i.finalPrice, hpp: i.hpp })) }));
}

/**
 * Versi web dari adjustmentData. Riwayat stok di prefs hanya menyimpan perubahan nilai (`valueDelta`), bukan nilai
 * sebelum/sesudah, jadi nilai disusun dari selisihnya: hasil rupiah per baris bisa beda pembulatan Rp1 dari versi HP.
 * Cukup untuk pratinjau di browser; angka sebenarnya di HP.
 */
export function adjustmentData(from: Date, to: Date): AdjustmentRow[] {
  return read<{ reason: AdjustmentRow['reason']; status?: AdjustmentRow['status']; valueDelta: number; createdAt: string }>('db.stockAdjustments')
    .filter((a) => new Date(a.createdAt) >= from && new Date(a.createdAt) < to)
    .map((a) => ({ reason: a.reason, status: a.status ?? 'VALID', valueBefore: Math.max(0, -a.valueDelta), valueAfter: Math.max(0, a.valueDelta) }));
}

/**
 * Semua data sumber halaman Laporan untuk periode [from, to) (`domain/laporan-halaman.ts`). Arus Kas membaca data sejak
 * awal sampai akhir periode (Saldo Awal, Piutang); bagian lain hanya periode itu. Bacaan SQLite di HP cepat dan sinkron.
 */
export function reportSource(from: Date, to: Date): ReportSource {
  const { transactions, payments } = cashData(to);
  // Penyesuaian Persediaan = riwayat Sesuaikan Stok + selisih Batalkan Pencatatan Barang Masuk (Q-94 B)
  return {
    // Web (pratinjau, data kecil): dijumlahkan dari daftar transaksi dengan aturan yang sama dengan versi HP
    sales: aggregateSales(salesData(from, to)),
    transactions,
    payments,
    purchases: purchaseData(to),
    entries: cashEntriesBefore(to),
    adjustments: [...adjustmentData(from, to), ...purchaseCancelAdjustments(from, to)],
  };
}

/** Versi web dari adjustmentDetails (nilai dari `valueDelta`, sama dengan adjustmentData versi web). */
export function adjustmentDetails(from: Date, to: Date): AdjustmentDetail[] {
  return [...stockAdjustmentDetails(from, to), ...cancelDetails(from, to)].sort((a, b) => b.at.getTime() - a.at.getTime());
}

function stockAdjustmentDetails(from: Date, to: Date): AdjustmentDetail[] {
  const products = new Map(read<{ id: string; name: string; unit: ProductUnit }>('db.products').map((product) => [product.id, product]));
  return read<{ productId: string; reason: AdjustmentDetail['reason']; status?: AdjustmentDetail['status']; valueDelta: number; qty: number; direction: 'ADD' | 'SUB'; note: string | null; createdAt: string }>('db.stockAdjustments')
    .filter((a) => a.reason !== 'STOK_AWAL' && a.reason !== 'BARANG_MASUK' && new Date(a.createdAt) >= from && new Date(a.createdAt) < to)
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
    .map((a) => ({
      reason: a.reason,
      status: a.status ?? 'VALID',
      valueBefore: Math.max(0, -a.valueDelta),
      valueAfter: Math.max(0, a.valueDelta),
      productName: products.get(a.productId)?.name ?? '',
      unit: products.get(a.productId)?.unit ?? 'pcs',
      qty: a.qty,
      direction: a.direction,
      note: a.note ?? '',
      at: new Date(a.createdAt),
    }));
}

/** Selisih pembatalan Barang Masuk yang tidak 0, sebagai baris Rincian Penyesuaian. */
function cancelDetails(from: Date, to: Date): AdjustmentDetail[] {
  return purchaseCancelAdjustments(from, to)
    .filter((purchaseCancelAdjustment) => purchaseCancelAdjustment.valueBefore !== purchaseCancelAdjustment.valueAfter)
    .map((purchaseCancelAdjustment) => ({ ...purchaseCancelAdjustment, direction: 'SUB' as const, note: '' }));
}

/** Versi web dari earliestDataYear. */
export function earliestDataYear(now = new Date()): number {
  const dates = [
    ...read<{ createdAt: string }>('db.transactions').map((t) => t.createdAt),
    ...read<{ createdAt: string }>('db.stockAdjustments').map((a) => a.createdAt),
    ...read<{ date: string }>('db.cashEntries').map((entry) => entry.date),
  ].filter(Boolean);
  const year = dates.length ? Math.min(...dates.map((date) => new Date(date).getFullYear())) : now.getFullYear();
  return Math.min(year, now.getFullYear());
}

/** Versi web dari debtPaymentLines (syarat sama). */
export function debtPaymentLines(from: Date, to: Date, method: 'TUNAI' | 'QRIS', kind: 'DP' | 'CICILAN'): DebtPaymentLine[] {
  const transactionsById = new Map(read<{ id: string; number: string; status: string; customerId: string | null; total: number }>('db.transactions').map((t) => [t.id, t]));
  const names = new Map(read<{ id: string; name: string }>('db.customers').map((customer) => [customer.id, customer.name]));
  const all = read<{ id?: string; transactionId: string; paidAt: string; amount: number; mdrFee?: number; method: string; kind: string; status: string }>('db.debtPayments').map((payment, index) => ({
    ...payment,
    at: new Date(payment.paidAt),
    tx: transactionsById.get(payment.transactionId),
    index,
  }));
  // Pembayaran sah transaksi yang sama sampai pembayaran `p` (urut waktu, lalu urutan simpan): untuk "Cicilan ke-n" dan Lunas
  const upTo = (payment: (typeof all)[number]) =>
    all.filter((query) => query.transactionId === payment.transactionId && query.status === 'VALID' && (query.at < payment.at || (query.at.getTime() === payment.at.getTime() && query.index <= payment.index)));
  return all
    .filter((payment) => payment.status === 'VALID' && payment.tx?.status === 'VALID' && payment.method === method && payment.kind === kind && payment.at >= from && payment.at < to)
    .sort((a, b) => b.at.getTime() - a.at.getTime())
    .map((payment) => ({
      id: payment.id ?? `${payment.transactionId}-${payment.index}`,
      transactionId: payment.transactionId,
      number: payment.tx?.number ?? '',
      customerName: payment.tx?.customerId ? (names.get(payment.tx.customerId) ?? '') : null,
      paidAt: payment.at,
      amount: payment.amount,
      installment: kind === 'CICILAN' ? upTo(payment).filter((query) => query.kind === 'CICILAN').length : null,
      isPayoff: upTo(payment).reduce((sum, query) => sum + query.amount, 0) >= (payment.tx?.total ?? Infinity),
      fee: payment.mdrFee ?? 0,
    }));
}

/** Versi web dari qrisFeeLines (syarat sama). */
export function qrisFeeLines(from: Date, to: Date): QrisFeeLine[] {
  const names = new Map(read<{ id: string; name: string }>('db.customers').map((customer) => [customer.id, customer.name]));
  const sales = read<{ id: string; number: string; status: string; paymentMethod: string; customerId: string | null; createdAt: string; total: number; mdrFee?: number }>('db.transactions')
    .filter((t) => t.status === 'VALID' && t.paymentMethod === 'QRIS' && new Date(t.createdAt) >= from && new Date(t.createdAt) < to)
    .map((t) => ({
      id: t.id,
      transactionId: t.id,
      number: t.number,
      customerName: t.customerId ? (names.get(t.customerId) ?? '') : null,
      paidAt: new Date(t.createdAt),
      amount: t.total,
      installment: null,
      isPayoff: false,
      fee: t.mdrFee ?? 0,
      isSale: true,
    }));
  const payments = [...debtPaymentLines(from, to, 'QRIS', 'DP'), ...debtPaymentLines(from, to, 'QRIS', 'CICILAN')].map((payment) => ({ ...payment, isSale: false }));
  return [...sales, ...payments].sort((a, b) => b.paidAt.getTime() - a.paidAt.getTime());
}
