/**
 * Data Hutang Pelanggan (Fitur 2 §2.12, halaman T-16): daftar hutang per pelanggan dan Bayar Hutang. Hitungan dari
 * `domain/hutang.ts`; pembayaran = baris baru di `debt_payments` yang menempel pada transaksi asal (bukan transaksi
 * baru, jadi penjualan tidak terhitung dua kali). Penyimpanan atomic.
 */
import * as Crypto from 'expo-crypto';

import { customerDebts, debtPaymentAllowed, debtState, type CustomerDebt, type DebtPaymentRow, type DebtTransaction } from '@/domain/hutang';
import { mdrFee } from '@/domain/pembayaran';
import { getDb, stamp } from './database';
import type { PaidPart, PayDebtResult, PayDebtsResult } from './hutang.shared';
import { loadMdrPercent } from './pengaturan';

export type { PaidPart, PayDebtResult, PayDebtsResult } from './hutang.shared';



type TxRow = { id: string; number: string; customer_id: string; created_at: string; total: number };
const toDebtTx = (row: TxRow): DebtTransaction => ({
  id: row.id,
  number: row.number,
  customerId: row.customer_id,
  createdAt: new Date(row.created_at),
  total: row.total,
  status: 'VALID',
  paymentMethod: 'HUTANG',
});

/** Daftar hutang (§2.12): pelanggan yang masih punya sisa, dari sisa terbesar; transaksi belum lunas dari yang paling lama. */
export function listDebts(): CustomerDebt[] {
  const db = getDb();
  const debtTransactions = db
    .getAllSync<TxRow>(
      `SELECT id, number, customer_id, created_at, total FROM transactions
        WHERE status = 'VALID' AND payment_method = 'HUTANG' AND payment_status = 'BELUM_LUNAS'`,
    )
    .map(toDebtTx);
  if (!debtTransactions.length) return [];
  const payments = db.getAllSync<DebtPaymentRow>(
    `SELECT transaction_id AS transactionId, amount, status FROM debt_payments
      WHERE transaction_id IN (SELECT id FROM transactions WHERE payment_status = 'BELUM_LUNAS')`,
  );
  return customerDebts(debtTransactions, payments);
}

/**
 * Bayar Hutang satu transaksi (§2.12): jumlah boleh sebagian, harus > 0 dan tidak lebih dari sisa (diperiksa ulang dengan
 * data terbaru di transaksi database yang sama). Sisa jadi 0 → status Lunas + waktu lunas. Biaya MDR bila QRIS.
 */
export function payDebt(transactionId: string, amount: number, method: 'TUNAI' | 'QRIS'): PayDebtResult {
  const db = getDb();
  let result: PayDebtResult = { ok: false, missing: true };
  db.withTransactionSync(() => {
    const tx = db.getFirstSync<{ total: number }>(
      "SELECT total FROM transactions WHERE id = ? AND status = 'VALID' AND payment_method = 'HUTANG' AND payment_status = 'BELUM_LUNAS'",
      [transactionId],
    );
    if (!tx) return;
    const paid = db.getAllSync<{ amount: number; status: 'VALID' | 'DIBATALKAN' }>('SELECT amount, status FROM debt_payments WHERE transaction_id = ?', [transactionId]);
    const before = debtState(tx.total, paid);
    if (!debtPaymentAllowed(before.remaining, amount)) {
      result = { ok: false, remaining: before.remaining };
      return;
    }
    const { now, deviceId } = stamp();
    db.runSync(
      `INSERT INTO debt_payments (id, transaction_id, paid_at, amount, method, mdr_fee, kind, actor, created_at, updated_at, device_id)
       VALUES (?, ?, ?, ?, ?, ?, 'CICILAN', NULL, ?, ?, ?)`,
      [Crypto.randomUUID(), transactionId, now, amount, method, method === 'QRIS' ? mdrFee(amount, loadMdrPercent()) : 0, now, now, deviceId],
    );
    const remaining = before.remaining - amount;
    // Lunas: transaksi keluar dari daftar hutang (§2.12)
    if (remaining === 0) db.runSync("UPDATE transactions SET payment_status = 'LUNAS', paid_off_at = ?, updated_at = ? WHERE id = ?", [now, now, transactionId]);
    result = { ok: true, remaining, paidOff: remaining === 0 };
  });
  return result;
}

/**
 * Simpan beberapa pembayaran sekaligus dalam **satu transaksi database** (Bayar per pelanggan dari transaksi paling lama,
 * [Lunasi semua], atau [Bayar] satu transaksi; Log Q-160): setiap bagian diperiksa ulang dengan sisa terbaru; bila ada
 * yang tidak sah (sudah lunas/dibatalkan di halaman lain, melebihi sisa) tidak ada yang tersimpan. Sisa jadi 0 → Lunas.
 */
export function payDebts(parts: readonly { transactionId: string; amount: number }[], method: 'TUNAI' | 'QRIS'): PayDebtsResult {
  const db = getDb();
  let result: PayDebtsResult = { ok: false, changed: true };
  try {
    db.withTransactionSync(() => {
      const { now, deviceId } = stamp();
      const saved: PaidPart[] = [];
      for (const part of parts) {
        const tx = db.getFirstSync<{ total: number; number: string; created_at: string }>(
          "SELECT total, number, created_at FROM transactions WHERE id = ? AND status = 'VALID' AND payment_method = 'HUTANG' AND payment_status = 'BELUM_LUNAS'",
          [part.transactionId],
        );
        if (!tx) throw new Changed();
        const paid = db.getAllSync<{ amount: number; status: 'VALID' | 'DIBATALKAN' }>('SELECT amount, status FROM debt_payments WHERE transaction_id = ?', [part.transactionId]);
        const before = debtState(tx.total, paid).remaining;
        if (!debtPaymentAllowed(before, part.amount)) throw new Changed();
        db.runSync(
          `INSERT INTO debt_payments (id, transaction_id, paid_at, amount, method, mdr_fee, kind, actor, created_at, updated_at, device_id)
           VALUES (?, ?, ?, ?, ?, ?, 'CICILAN', NULL, ?, ?, ?)`,
          [Crypto.randomUUID(), part.transactionId, now, part.amount, method, method === 'QRIS' ? mdrFee(part.amount, loadMdrPercent()) : 0, now, now, deviceId],
        );
        if (before - part.amount === 0) db.runSync("UPDATE transactions SET payment_status = 'LUNAS', paid_off_at = ?, updated_at = ? WHERE id = ?", [now, now, part.transactionId]);
        saved.push({ transactionId: part.transactionId, number: tx.number, transactionDate: tx.created_at, before, amount: part.amount });
      }
      result = { ok: true, paidAt: now, parts: saved };
    });
  } catch (error) {
    // Data berubah → seluruh pembayaran dibatalkan (rollback) dan dijelaskan di layar; kesalahan lain diteruskan
    if (error instanceof Changed) return { ok: false, changed: true };
    throw error;
  }
  return result;
}

/** Ada data yang berubah sejak layar dibuka: lempar untuk membatalkan seluruh transaksi database (rollback). */
class Changed extends Error {}
