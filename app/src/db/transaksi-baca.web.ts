/** Versi web (pratinjau di browser saja) dari transaksi-baca.ts: data di prefs (localStorage), hasil sama. */
import { getPref } from '@/db/prefs';
import { matchesFilter, type HistoryFilter, type HistoryRow } from '@/domain/riwayat';
import type { SavedEdit, SavedItem, SavedPayment, SavedTransaction, TransactionSummary } from './transaksi-baca.shared';

export type { SavedEdit, SavedItem, SavedPayment, SavedTransaction, TransactionSummary } from './transaksi-baca.shared';

type TxRow = Omit<SavedTransaction, 'createdAt' | 'customer' | 'payments' | 'cancelReason' | 'paidOffAt' | 'edits'> & {
  createdAt: string;
  customerId: string | null;
  cancelReason?: string | null;
  paidOffAt?: string | null;
};
type EditRow = Omit<SavedEdit, 'editedAt'> & { transactionId: string; editedAt: string };
type PaymentRow = Omit<SavedPayment, 'paidAt'> & { transactionId: string; paidAt: string };

const read = <T,>(key: string): T[] => {
  try {
    const raw = getPref(key);
    return raw ? (JSON.parse(raw) as T[]) : [];
  } catch {
    return [];
  }
};
// Termasuk pelanggan yang sudah diarsip: transaksi lama tetap bernama
const customerName = (id: string | null) => (id ? (read<{ id: string; name: string }>('db.customers').find((customer) => customer.id === id)?.name ?? '') : null);

export function getTransaction(id: string): SavedTransaction | null {
  const t = read<TxRow>('db.transactions').find((row) => row.id === id);
  if (!t) return null;
  const payments = read<PaymentRow>('db.debtPayments')
    .filter((payment) => payment.transactionId === id)
    .sort((a, b) => (a.paidAt < b.paidAt ? -1 : 1))
    .map(({ paidAt, amount, method, kind, status }) => ({ paidAt: new Date(paidAt), amount, method, kind, status }));
  const items: SavedItem[] = t.items.map((i) => ({ ...i }));
  return {
    id: t.id,
    number: t.number,
    createdAt: new Date(t.createdAt),
    customer: t.customerId ? { id: t.customerId, name: customerName(t.customerId) ?? '' } : null,
    status: t.status,
    cancelReason: t.cancelReason ?? null,
    paymentMethod: t.paymentMethod,
    paymentStatus: t.paymentStatus,
    subtotal: t.subtotal,
    extraDiscount: t.extraDiscount,
    totalRounding: t.totalRounding,
    total: t.total,
    discount: t.discount,
    cashReceived: t.cashReceived,
    changeAmount: t.changeAmount,
    mdrFee: t.mdrFee,
    totalHpp: t.totalHpp,
    profit: t.profit,
    items,
    payments,
    roundingMode: t.roundingMode,
    roundingDirection: t.roundingDirection,
    paidOffAt: t.paidOffAt ? new Date(t.paidOffAt) : null,
    edits: read<EditRow>('db.transactionEdits')
      .filter((transactionEdit) => transactionEdit.transactionId === id)
      .sort((a, b) => (a.editedAt < b.editedAt ? -1 : 1))
      .map(({ editedAt, totalBefore, totalAfter, changes }) => ({ editedAt: new Date(editedAt), totalBefore, totalAfter, changes })),
  };
}

export function listTransactions(limit = 50, offset = 0): TransactionSummary[] {
  return read<TxRow>('db.transactions')
    .sort((a, b) => (a.createdAt === b.createdAt ? (a.number < b.number ? 1 : -1) : a.createdAt < b.createdAt ? 1 : -1))
    .slice(offset, offset + limit)
    .map((t) => ({
      id: t.id,
      number: t.number,
      createdAt: new Date(t.createdAt),
      customerName: customerName(t.customerId),
      total: t.total,
      status: t.status,
      paymentMethod: t.paymentMethod,
      paymentStatus: t.paymentStatus,
    }));
}

/** Semua baris riwayat dengan filter (aturan sama dengan versi HP, `matchesFilter`). */
function filtered(historyFilter: HistoryFilter, now: Date): HistoryRow[] {
  return listTransactions(Number.MAX_SAFE_INTEGER).filter((transaction) => matchesFilter(transaction, historyFilter, now));
}

export function searchTransactions(historyFilter: HistoryFilter, now: Date, limit: number, after?: HistoryRow): HistoryRow[] {
  const rows = filtered(historyFilter, now);
  // Sama dengan versi HP: mulai sesudah baris `after` (urutan daftar sudah terbaru di atas)
  const start = after ? rows.findIndex((row) => row.id === after.id) + 1 : 0;
  return rows.slice(start, start + limit);
}

export function historySummary(historyFilter: HistoryFilter, now: Date): { valid: number; total: number; cancelled: number } {
  const rows = filtered(historyFilter, now);
  const valid = rows.filter((row) => row.status === 'VALID');
  return { valid: valid.length, total: valid.reduce((sum, transaction) => sum + transaction.total, 0), cancelled: rows.length - valid.length };
}
