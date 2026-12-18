/** Versi web (pratinjau di browser saja) dari hutang.ts: data di prefs (localStorage), aturan sama. */
import * as Crypto from 'expo-crypto';

import { getPref, setPref } from '@/db/prefs';
import { customerDebts, debtPaymentAllowed, debtState, type CustomerDebt, type DebtPaymentRow, type DebtTransaction } from '@/domain/hutang';
import type { PaidPart, PayDebtResult, PayDebtsResult } from './hutang.shared';

export type { PaidPart, PayDebtResult, PayDebtsResult } from './hutang.shared';

interface TxRow {
  id: string;
  number: string;
  customerId: string | null;
  total: number;
  status: 'VALID' | 'DIBATALKAN';
  paymentMethod: 'TUNAI' | 'QRIS' | 'HUTANG';
  paymentStatus: 'LUNAS' | 'BELUM_LUNAS';
  paidOffAt: string | null;
  createdAt: string;
}
type PaymentRow = DebtPaymentRow & { id: string; paidAt: string; method: 'TUNAI' | 'QRIS'; mdrFee: number; kind: 'DP' | 'CICILAN' };

const read = <T,>(key: string): T[] => {
  try {
    const raw = getPref(key);
    return raw ? (JSON.parse(raw) as T[]) : [];
  } catch {
    return [];
  }
};

export function listDebts(): CustomerDebt[] {
  const debtTransactions: DebtTransaction[] = read<TxRow>('db.transactions').map((t) => ({ ...t, createdAt: new Date(t.createdAt) }));
  return customerDebts(debtTransactions, read<PaymentRow>('db.debtPayments'));
}

export function payDebt(transactionId: string, amount: number, method: 'TUNAI' | 'QRIS'): PayDebtResult {
  const debtTransactions = read<TxRow>('db.transactions');
  const tx = debtTransactions.find((t) => t.id === transactionId && t.status === 'VALID' && t.paymentMethod === 'HUTANG' && t.paymentStatus === 'BELUM_LUNAS');
  if (!tx) return { ok: false, missing: true };
  const payments = read<PaymentRow>('db.debtPayments');
  const before = debtState(tx.total, payments.filter((payment) => payment.transactionId === transactionId));
  if (!debtPaymentAllowed(before.remaining, amount)) return { ok: false, remaining: before.remaining };
  const now = new Date().toISOString();
  // MDR 0 selama QRIS terkunci (sama dengan versi HP)
  setPref('db.debtPayments', JSON.stringify([...payments, { id: Crypto.randomUUID(), transactionId, paidAt: now, amount, method, mdrFee: 0, kind: 'CICILAN', status: 'VALID' }]));
  const remaining = before.remaining - amount;
  if (remaining === 0) setPref('db.transactions', JSON.stringify(debtTransactions.map((t) => (t.id === transactionId ? { ...t, paymentStatus: 'LUNAS', paidOffAt: now } : t))));
  return { ok: true, remaining, paidOff: remaining === 0 };
}

/** Beberapa pembayaran sekaligus (sama dengan versi HP): diperiksa semua dulu, baru ditulis; ada yang tidak sah → tidak ada yang ditulis. */
export function payDebts(parts: readonly { transactionId: string; amount: number }[], method: 'TUNAI' | 'QRIS'): PayDebtsResult {
  const debtTransactions = read<TxRow>('db.transactions');
  const payments = read<PaymentRow>('db.debtPayments');
  const now = new Date().toISOString();
  const saved: PaidPart[] = [];
  for (const part of parts) {
    const tx = debtTransactions.find((t) => t.id === part.transactionId && t.status === 'VALID' && t.paymentMethod === 'HUTANG' && t.paymentStatus === 'BELUM_LUNAS');
    if (!tx) return { ok: false, changed: true };
    const before = debtState(tx.total, payments.filter((payment) => payment.transactionId === tx.id)).remaining;
    if (!debtPaymentAllowed(before, part.amount)) return { ok: false, changed: true };
    saved.push({ transactionId: tx.id, number: tx.number, transactionDate: tx.createdAt, before, amount: part.amount });
  }
  // Semua sah: baru ditulis (MDR 0 selama QRIS terkunci)
  const added = saved.map((payment) => ({ id: Crypto.randomUUID(), transactionId: payment.transactionId, paidAt: now, amount: payment.amount, method, mdrFee: 0, kind: 'CICILAN' as const, status: 'VALID' as const }));
  setPref('db.debtPayments', JSON.stringify([...payments, ...added]));
  const paidOff = new Set(saved.filter((payment) => payment.before - payment.amount === 0).map((payment) => payment.transactionId));
  if (paidOff.size) setPref('db.transactions', JSON.stringify(debtTransactions.map((t) => (paidOff.has(t.id) ? { ...t, paymentStatus: 'LUNAS', paidOffAt: now } : t))));
  return { ok: true, paidAt: now, parts: saved };
}
