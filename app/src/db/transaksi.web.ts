/**
 * Versi web (pratinjau di browser saja) dari transaksi.ts: data di prefs (localStorage). Aturan dan angkanya sama
 * (`composeSale`); di browser tidak ada transaksi database, jadi semua baris disiapkan dulu lalu ditulis berurutan.
 */
import * as Crypto from 'expo-crypto';

import { getPref, setPref } from '@/db/prefs';
import { composeEdit, editChanges } from '@/domain/edit-transaksi';
import { customerDebts, refundCuts, type DebtPaymentRow, type DebtTransaction } from '@/domain/hutang';
import { EMPTY_CART, type CartDraft } from '@/domain/keranjang';
import { cancel } from '@/domain/stok-transaksi';
import { NO_CUSTOMER_LABEL } from '@/domain/pelanggan';
import { mdrFee } from '@/domain/pembayaran';
import { cartSaleLines, composeSale, transactionNumberPrefix, type PaymentRecord } from '@/domain/simpan-transaksi';
import type { TransactionRecord } from '@/domain/transaksi';
import { loadCart, saveCart } from './keranjang';
import { markOrderPaid } from './pesanan';
import { getCustomer } from './pelanggan.web';
import { loadPriceSettings } from './pengaturan';
import { applySaleStock, getProduct, reviveProducts, stockStates } from './produk.web';
import { getTransaction } from './transaksi-baca.web';
import { editOriginal, editProduct, editSnapshot, mdrPercent, paymentInput, type CancelSaleResult, type SalePayment, type SaveEditResult, type SaveSaleResult } from './transaksi.shared';

export type { CancelSaleResult, SalePayment, SaveEditResult, SaveSaleResult } from './transaksi.shared';

interface TransactionRow extends Omit<TransactionRecord, 'items'>, Omit<PaymentRecord, 'paidOffAt' | 'downPayment' | 'cashIn' | 'receivable'> {
  id: string;
  number: string;
  customerId: string | null;
  status: 'VALID' | 'DIBATALKAN';
  paidOffAt: string | null;
  items: TransactionRecord['items'];
  createdAt: string;
}
interface DebtPaymentWebRow extends DebtPaymentRow {
  id: string;
  paidAt: string;
  method: 'TUNAI' | 'QRIS';
  mdrFee: number;
  kind: 'DP' | 'CICILAN';
}

const read = <T,>(key: string): T[] => {
  try {
    const raw = getPref(key);
    return raw ? (JSON.parse(raw) as T[]) : [];
  } catch {
    return [];
  }
};
const transactions = () => read<TransactionRow>('db.transactions');
const debtPayments = () => read<DebtPaymentWebRow>('db.debtPayments');

export function saveSale(pay: SalePayment, orderId?: string): SaveSaleResult {
  const result = recordSale(loadCart(), pay, new Date(), orderId);
  if (result.ok) saveCart(EMPTY_CART);
  return result;
}

/** Tulis satu penjualan dari `cart` pada waktu `now` (sama dengan versi HP; dipakai juga transaksi contoh pratinjau). */
export function recordSale(cart: CartDraft, pay: SalePayment, now: Date, orderId?: string): SaveSaleResult {
  const sale = cartSaleLines(cart, getProduct);
  if (!sale) return { ok: false, reason: 'cart' };
  const prefix = transactionNumberPrefix(now);
  const all = transactions();
  const composed = composeSale({
    lines: sale.lines,
    extraDiscount: cart.extraDiscount ?? 0,
    settings: loadPriceSettings(),
    stock: sale.stock,
    // Hutang atas pelanggan yang sudah dihapus ditolak seperti hutang tanpa pelanggan (pengaman lapisan data, audit menyeluruh
    // 10/12/2026; layar Pembayaran sudah menguncinya): hutang tanpa nama tidak bisa ditagih
    payment: paymentInput(pay, pay.method === 'HUTANG' && cart.customerId && !getCustomer(cart.customerId) ? undefined : cart.customerId),
    mdrPercent: mdrPercent(),
    now,
    numbersToday: all.map((t) => t.number).filter((number) => number.startsWith(prefix)),
  });
  if (!composed.ok) return composed.reason === 'stock' ? { ok: false, reason: 'stock', productName: sale.names.get(composed.productId) ?? '' } : composed;
  const { record, stockAfter, payment, number } = composed;
  const id = Crypto.randomUUID();
  const at = now.toISOString();
  const { downPayment, cashIn: _cashIn, receivable: _receivable, paidOffAt, ...paymentColumns } = payment;
  setPref('db.transactions', JSON.stringify([...all, { ...record, ...paymentColumns, id, number, customerId: cart.customerId ?? null, status: 'VALID', paidOffAt: paidOffAt?.toISOString() ?? null, createdAt: at }]));
  if (downPayment) {
    setPref('db.debtPayments', JSON.stringify([...debtPayments(), { id: Crypto.randomUUID(), transactionId: id, paidAt: at, amount: downPayment.amount, method: downPayment.method, mdrFee: downPayment.mdrFee, kind: 'DP', status: 'VALID' }]));
  }
  applySaleStock(stockAfter, at);
  if (orderId) markOrderPaid(orderId, id);
  return { ok: true, id, number, total: record.total, change: payment.changeAmount, remaining: payment.receivable };
}

export function lastTransactionAt(): Date | null {
  const last = transactions().filter((t) => t.status === 'VALID').reduce<string | null>((latest, t) => (latest === null || t.createdAt > latest ? t.createdAt : latest), null);
  return last ? new Date(last) : null;
}

export function customerDebt(customerId: string): number {
  const debtTransactions: DebtTransaction[] = transactions()
    .filter((t) => t.customerId === customerId)
    .map((t) => ({ id: t.id, number: t.number, customerId: t.customerId, createdAt: new Date(t.createdAt), total: t.total, status: t.status, paymentMethod: t.paymentMethod }));
  return customerDebts(debtTransactions, debtPayments())[0]?.remaining ?? 0;
}

/**
 * Edit membuat transaksi (kembali) berhutang, padahal pelanggannya sudah dihapus: ditolak, karena hutangnya tidak bernama dan
 * tidak bisa ditagih (audit 07/12/2026, B3). Yang tetap lunas boleh disimpan.
 */
const owesWithoutCustomer = (money: { paymentStatus: 'LUNAS' | 'BELUM_LUNAS' }, cart: CartDraft) => money.paymentStatus === 'BELUM_LUNAS' && !getCustomer(cart.customerId ?? '');

/** Simpan Edit Transaksi (sama dengan versi HP): angka dari `composeEdit`, lalu transaksi, stok, dan riwayat edit. */
export function updateSale(id: string, cart: CartDraft, now: Date): SaveEditResult {
  const tx = getTransaction(id);
  if (!tx || tx.status !== 'VALID') return { ok: false, reason: 'gone' };
  const original = editOriginal(tx);
  const stock = stockStates([...new Set([...tx.items.map((i) => i.productId), ...cart.items.map((i) => i.productId)])]);
  const find = (productId: string) => editProduct(getProduct(productId));
  const composed = composeEdit({ original, cart, find, stock, mdrPercent: mdrPercent(), now });
  if (!composed.ok) {
    const name = (pid: string) => find(pid)?.name ?? tx.items.find((i) => i.productId === pid)?.productName ?? '';
    return composed.reason === 'stock' || composed.reason === 'missing' ? { ok: false, reason: composed.reason, productName: name(composed.productId) } : { ok: false, reason: composed.reason };
  }
  const { record, stockAfter, money } = composed;
  if (owesWithoutCustomer(money, cart)) return { ok: false, reason: 'customer-gone' };
  const changes = editChanges(original, cart, record.items, (cid) => (cid ? (getCustomer(cid)?.name ?? '') : NO_CUSTOMER_LABEL));
  if (!changes.length) return { ok: false, reason: 'unchanged' };
  const at = now.toISOString();
  setPref(
    'db.transactions',
    JSON.stringify(
      transactions().map((t) =>
        t.id === id
          ? {
              ...t,
              ...record,
              customerId: cart.customerId ?? null,
              cashReceived: money.cashReceived,
              changeAmount: money.changeAmount,
              mdrFee: money.mdrFee,
              paymentStatus: money.paymentStatus,
              paidOffAt: money.paidOffAt?.toISOString() ?? null,
              updatedAt: at,
            }
          : t,
      ),
    ),
  );
  // Pembayaran hutang yang melebihi Total baru dikurangi sebesar uang yang dikembalikan (sama dengan versi HP)
  if (tx.paymentMethod === 'HUTANG') {
    const paid = debtPayments().filter((payment) => payment.transactionId === id && payment.status === 'VALID').sort((a, b) => a.paidAt.localeCompare(b.paidAt));
    const cuts = new Map(refundCuts(paid, record.total).map((cut) => [cut.id, cut.kept]));
    const rows = debtPayments().flatMap((payment): DebtPaymentWebRow[] => {
      const kept = cuts.get(payment.id);
      if (kept === undefined) return [payment];
      const cancelled: DebtPaymentWebRow = { ...payment, status: 'DIBATALKAN' };
      if (kept === 0) return [cancelled];
      return [cancelled, { ...payment, id: Crypto.randomUUID(), amount: kept, mdrFee: payment.method === 'QRIS' ? mdrFee(kept, mdrPercent()) : 0 }];
    });
    if (cuts.size) setPref('db.debtPayments', JSON.stringify(rows));
  }
  applySaleStock(stockAfter, at);
  const edits = (() => {
    try {
      return JSON.parse(getPref('db.transactionEdits') || '[]') as unknown[];
    } catch {
      return [];
    }
  })();
  setPref(
    'db.transactionEdits',
    JSON.stringify([
      ...edits,
      {
        id: Crypto.randomUUID(),
        transactionId: id,
        editedAt: at,
        totalBefore: tx.total,
        totalAfter: record.total,
        changes,
        before: editSnapshot({ total: tx.total, customerId: original.customerId, extraDiscount: tx.extraDiscount, items: tx.items }),
        after: editSnapshot({ total: record.total, customerId: cart.customerId ?? null, extraDiscount: record.extraDiscount, items: record.items }),
      },
    ]),
  );
  return { ok: true, total: record.total, revived: reviveProducts(stockAfter.keys()) };
}

/** Batalkan transaksi (sama dengan versi HP): status DIBATALKAN, stok + nilai kembali sebesar HPP, pembayaran dibatalkan. */
export function cancelSale(id: string, reason: string | null): CancelSaleResult {
  const all = transactions();
  const tx = all.find((t) => t.id === id);
  if (!tx || tx.status !== 'VALID') return null;
  const sold = tx.items.map((item) => ({ productId: item.productId, qty: item.qty, hpp: item.hpp }));
  const now = new Date().toISOString();
  applySaleStock(cancel(stockStates(sold.map((soldItem) => soldItem.productId)), sold), now);
  setPref('db.debtPayments', JSON.stringify(debtPayments().map((payment) => (payment.transactionId === id && payment.status === 'VALID' ? { ...payment, status: 'DIBATALKAN' } : payment))));
  setPref('db.transactions', JSON.stringify(all.map((t) => (t.id === id ? { ...t, status: 'DIBATALKAN', cancelReason: reason, cancelledAt: now } : t))));
  return { revived: reviveProducts(sold.map((line) => line.productId)) };
}
