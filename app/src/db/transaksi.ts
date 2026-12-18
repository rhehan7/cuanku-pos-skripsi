/**
 * Simpan transaksi penjualan (T-09; Fitur 2 §2.6–§2.7) dan bacaan hutang pelanggan (§2.6 Hutang sebelumnya, §2.12).
 * Semua angka disusun oleh logika murni (`composeSale` di `domain/simpan-transaksi.ts`, sama dengan versi web); di sini
 * hanya membaca data terbaru dan menulisnya dalam **satu transaksi database** (atomic): transaksi, item, uang muka, dan
 * stok produk tersimpan semua atau tidak sama sekali.
 */
import * as Crypto from 'expo-crypto';

import { composeEdit, editChanges } from '@/domain/edit-transaksi';
import { customerDebts, refundCuts, type DebtPaymentRow, type DebtTransaction } from '@/domain/hutang';
import { EMPTY_CART, type CartDraft } from '@/domain/keranjang';
import { cancel, type StockValue } from '@/domain/stok-transaksi';
import { NO_CUSTOMER_LABEL } from '@/domain/pelanggan';
import { mdrFee } from '@/domain/pembayaran';
import { cartSaleLines, composeSale, transactionNumberPrefix } from '@/domain/simpan-transaksi';
import { getDb, stamp, unitToDb } from './database';
import { logAppError } from './catatan-kesalahan';
import { loadCart, saveCart } from './keranjang';
import { markOrderPaid } from './pesanan';
import { getCustomer } from './pelanggan';
import { loadPriceSettings } from './pengaturan';
import { getProduct, reviveProducts } from './produk';
import { getTransaction } from './transaksi-baca';
import { editOriginal, editProduct, editSnapshot, mdrPercent, paymentInput, type CancelSaleResult, type SalePayment, type SaveEditResult, type SaveSaleResult } from './transaksi.shared';

export type { CancelSaleResult, SalePayment, SaveEditResult, SaveSaleResult } from './transaksi.shared';

const DB_ROUNDING = { mati: 'MATI', item: 'ITEM', total: 'TOTAL' } as const;
const DB_DIRECTION = { atas: 'ATAS', terdekat: 'TERDEKAT' } as const;
const DB_CALC = { sisa: 'SISA_ECERAN', semua: 'GROSIR_SEMUA' } as const;

/**
 * Simpan transaksi dari draf keranjang. Di dalam satu transaksi database: baca produk + stok terbaru → susun angka (bisa
 * ditolak: stok kurang / pembayaran tidak sah, sebelum apa pun ditulis) → nomor TRX dari nomor hari ini → tulis
 * transaksi, item, uang muka, stok produk. Kesalahan lain (mis. memori penuh) membatalkan seluruhnya dan dilempar ke
 * `useSafeSave` (pesan "belum tersimpan", keranjang tetap ada).
 */
export function saveSale(pay: SalePayment, orderId?: string): SaveSaleResult {
  const cart = loadCart();
  const result = recordSale(cart, pay, new Date(), orderId);
  // Draf keranjang ada di penyimpanan kecil terpisah (prefs), jadi tidak bisa ikut transaksi database: dikosongkan tepat
  // setelah transaksi tersimpan. Bila langkah ini gagal, transaksi sudah aman tersimpan; keranjang lama masih terlihat.
  // Kegagalannya tidak dilempar: useSafeSave akan menulis "belum tersimpan", lalu kasir menyimpannya dua kali (audit, C1)
  if (result.ok) {
    try {
      saveCart(EMPTY_CART);
    } catch (error) {
      logAppError('lainnya', error, 'kosongkan keranjang sesudah simpan');
    }
  }
  return result;
}

/**
 * Tulis satu penjualan dari isi keranjang `cart` pada waktu `now` (atomic). Dipakai [Simpan Transaksi] (waktu sekarang)
 * dan alat pratinjau transaksi contoh (waktu lampau, lewat jalur yang sama supaya stok dan angka tetap benar).
 */
export function recordSale(cart: CartDraft, pay: SalePayment, now: Date, orderId?: string): SaveSaleResult {
  const db = getDb();
  let result: SaveSaleResult = { ok: false, reason: 'cart' };
  db.withTransactionSync(() => {
    const sale = cartSaleLines(cart, getProduct);
    if (!sale) return;
    const prefix = transactionNumberPrefix(now);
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
      // Nomor hari ini dibaca di transaksi yang sama dengan penulisannya; indeks unik menjaga sisanya
      numbersToday: db.getAllSync<{ number: string }>('SELECT number FROM transactions WHERE number LIKE ?', [`${prefix}%`]).map((row) => row.number),
    });
    if (!composed.ok) {
      result = composed.reason === 'stock' ? { ok: false, reason: 'stock', productName: sale.names.get(composed.productId) ?? '' } : composed;
      return;
    }
    const { record, stockAfter, payment, number } = composed;
    const id = Crypto.randomUUID();
    const { deviceId } = stamp();
    const at = now.toISOString();
    db.runSync(
      `INSERT INTO transactions (id, number, customer_id, payment_method, rounding_mode, rounding_direction, subtotal, extra_discount,
                                 total_rounding, total, discount, cash_received, change_amount, mdr_fee, total_hpp, profit,
                                 payment_status, paid_off_at, actor, created_at, updated_at, device_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?)`,
      [
        id,
        number,
        cart.customerId ?? null,
        payment.paymentMethod,
        DB_ROUNDING[record.roundingMode],
        DB_DIRECTION[record.roundingDirection],
        record.subtotal,
        record.extraDiscount,
        record.totalRounding,
        record.total,
        record.discount,
        payment.cashReceived,
        payment.changeAmount,
        payment.mdrFee,
        record.totalHpp,
        record.profit,
        payment.paymentStatus,
        payment.paidOffAt?.toISOString() ?? null,
        at,
        at,
        deviceId,
      ],
    );
    record.items.forEach((item, position) => {
      db.runSync(
        `INSERT INTO transaction_items (id, transaction_id, position, product_id, product_name, unit_type, qty, calc_method, is_custom_price,
                                        normal_price, calc_price, final_price, item_discount, rounding_diff, hpp, created_at, updated_at, device_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          Crypto.randomUUID(),
          id,
          position,
          item.productId,
          item.productName,
          unitToDb(item.unit),
          item.qty,
          DB_CALC[item.calcMethod],
          item.isCustomPrice ? 1 : 0,
          item.normalPrice,
          item.calcPrice,
          item.finalPrice,
          item.itemDiscount,
          item.roundingDiff,
          item.hpp,
          at,
          at,
          deviceId,
        ],
      );
    });
    const downPaymentInput = payment.downPayment;
    if (downPaymentInput) {
      db.runSync(
        `INSERT INTO debt_payments (id, transaction_id, paid_at, amount, method, mdr_fee, kind, actor, created_at, updated_at, device_id)
         VALUES (?, ?, ?, ?, ?, ?, 'DP', NULL, ?, ?, ?)`,
        [Crypto.randomUUID(), id, at, downPaymentInput.amount, downPaymentInput.method, downPaymentInput.mdrFee, at, at, deviceId],
      );
    }
    for (const [productId, state] of stockAfter) {
      db.runSync('UPDATE products SET stock_qty = ?, inventory_value = ?, updated_at = ? WHERE id = ?', [state.stock, state.value, at, productId]);
    }
    // Pesanan yang dibayar transaksi ini (Log Q-285) ditandai DIBAYAR di transaksi database yang sama: tidak mungkin
    // penjualan tersimpan sementara pesanannya masih "belum dibayar" (lalu terbayar dua kali)
    if (orderId) markOrderPaid(orderId, id);
    result = { ok: true, id, number, total: record.total, change: payment.changeAmount, remaining: payment.receivable };
  });
  return result;
}

/**
 * Waktu transaksi sah terakhir di HP ini (pengaman jam HP mundur, Log Q-101); belum ada → null. Yang dibatalkan tidak dihitung:
 * transaksi yang tercatat saat jam HP salah cukup dibatalkan supaya peringatannya berhenti (audit 07/12/2026, B5).
 */
export function lastTransactionAt(): Date | null {
  const row = getDb().getFirstSync<{ at: string | null }>("SELECT MAX(created_at) AS at FROM transactions WHERE status = 'VALID'");
  return row?.at ? new Date(row.at) : null;
}

/** Sisa hutang pelanggan dari transaksi yang belum lunas (§2.6 "Hutang sebelumnya"; syarat hapus pelanggan). */
export function customerDebt(customerId: string): number {
  const db = getDb();
  const rows = db.getAllSync<{ id: string; number: string; created_at: string; total: number }>(
    `SELECT id, number, created_at, total FROM transactions
      WHERE customer_id = ? AND status = 'VALID' AND payment_method = 'HUTANG' AND payment_status = 'BELUM_LUNAS'`,
    [customerId],
  );
  if (!rows.length) return 0;
  const debtTransactions: DebtTransaction[] = rows.map((row) => ({ id: row.id, number: row.number, customerId, createdAt: new Date(row.created_at), total: row.total, status: 'VALID', paymentMethod: 'HUTANG' }));
  const payments = db.getAllSync<DebtPaymentRow>(
    `SELECT transaction_id AS transactionId, amount, status FROM debt_payments
      WHERE transaction_id IN (SELECT id FROM transactions WHERE customer_id = ? AND payment_status = 'BELUM_LUNAS')`,
    [customerId],
  );
  return customerDebts(debtTransactions, payments)[0]?.remaining ?? 0;
}

/**
 * Edit membuat transaksi (kembali) berhutang, padahal pelanggannya sudah dihapus: ditolak, karena hutangnya tidak bernama dan
 * tidak bisa ditagih (audit 07/12/2026, B3). Yang tetap lunas boleh disimpan.
 */
const owesWithoutCustomer = (money: { paymentStatus: 'LUNAS' | 'BELUM_LUNAS' }, cart: CartDraft) => money.paymentStatus === 'BELUM_LUNAS' && !getCustomer(cart.customerId ?? '');

/**
 * Pembayaran hutang yang melebihi Total baru dikurangi sebesar uang yang dikembalikan (`refundCuts`), di dalam transaksi
 * database Edit. Riwayat tetap: baris lama ditandai DIBATALKAN, sisanya dicatat sebagai baris baru dengan tanggal, cara bayar,
 * dan jenis yang sama, jadi Uang Masuk mengikuti total baru di akun asalnya (sama dengan Edit transaksi Tunai/QRIS).
 */
function cutRefundedPayments(transactionId: string, total: number, at: string, deviceId: string): void {
  const db = getDb();
  const payments = db.getAllSync<{ id: string; amount: number; paid_at: string; method: 'TUNAI' | 'QRIS'; kind: 'DP' | 'CICILAN' }>(
    "SELECT id, amount, paid_at, method, kind FROM debt_payments WHERE transaction_id = ? AND status = 'VALID' ORDER BY paid_at, id",
    [transactionId],
  );
  const byId = new Map(payments.map((payment) => [payment.id, payment]));
  for (const { id, kept } of refundCuts(payments, total)) {
    const payment = byId.get(id);
    if (!payment) continue;
    db.runSync("UPDATE debt_payments SET status = 'DIBATALKAN', cancelled_at = ?, updated_at = ? WHERE id = ?", [at, at, id]);
    if (kept === 0) continue;
    db.runSync(
      `INSERT INTO debt_payments (id, transaction_id, paid_at, amount, method, mdr_fee, kind, actor, created_at, updated_at, device_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?)`,
      [Crypto.randomUUID(), transactionId, payment.paid_at, kept, payment.method, payment.method === 'QRIS' ? mdrFee(kept, mdrPercent()) : 0, payment.kind, at, at, deviceId],
    );
  }
}

/**
 * Simpan Edit Transaksi (T-14, §2.10, Log Q-174), atomic: di dalam satu transaksi database dibaca transaksi + produk +
 * stok terbaru → angka baru disusun `composeEdit` (bisa ditolak sebelum apa pun ditulis) → kolom transaksi, item (diganti
 * isi baru), stok produk yang bergerak, dan satu baris riwayat edit ditulis bersama. Gagal di tengah = tidak ada yang
 * berubah (kesalahan dilempar ke `useSafeSave`).
 */
export function updateSale(id: string, cart: CartDraft, now: Date): SaveEditResult {
  const db = getDb();
  let result: SaveEditResult = { ok: false, reason: 'gone' };
  db.withTransactionSync(() => {
    const tx = getTransaction(id);
    if (!tx || tx.status !== 'VALID') return;
    const original = editOriginal(tx);
    // Persediaan terbaru semua produk yang terlibat (item lama dan baru), termasuk produk yang sudah diarsip
    const stock = new Map<string, StockValue>();
    for (const productId of new Set([...tx.items.map((savedItem) => savedItem.productId), ...cart.items.map((cartItem) => cartItem.productId)])) {
      const product = db.getFirstSync<{ stock_qty: number; inventory_value: number }>('SELECT stock_qty, inventory_value FROM products WHERE id = ?', [productId]);
      if (product) stock.set(productId, { stock: product.stock_qty, value: product.inventory_value });
    }
    const find = (productId: string) => editProduct(getProduct(productId));
    const composed = composeEdit({ original, cart, find, stock, mdrPercent: mdrPercent(), now });
    if (!composed.ok) {
      const name = (pid: string) => find(pid)?.name ?? tx.items.find((item) => item.productId === pid)?.productName ?? '';
      result = composed.reason === 'stock' || composed.reason === 'missing' ? { ok: false, reason: composed.reason, productName: name(composed.productId) } : { ok: false, reason: composed.reason };
      return;
    }
    const { record, stockAfter, money } = composed;
    if (owesWithoutCustomer(money, cart)) {
      result = { ok: false, reason: 'customer-gone' };
      return;
    }
    const changes = editChanges(original, cart, record.items, (cid) => (cid ? (getCustomer(cid)?.name ?? '') : NO_CUSTOMER_LABEL));
    if (!changes.length) {
      result = { ok: false, reason: 'unchanged' };
      return;
    }
    const { deviceId } = stamp();
    const at = now.toISOString();
    db.runSync(
      `UPDATE transactions SET customer_id = ?, subtotal = ?, extra_discount = ?, total_rounding = ?, total = ?, discount = ?,
              cash_received = ?, change_amount = ?, mdr_fee = ?, total_hpp = ?, profit = ?, payment_status = ?, paid_off_at = ?, updated_at = ?
        WHERE id = ?`,
      [
        cart.customerId ?? null,
        record.subtotal,
        record.extraDiscount,
        record.totalRounding,
        record.total,
        record.discount,
        money.cashReceived,
        money.changeAmount,
        money.mdrFee,
        record.totalHpp,
        record.profit,
        money.paymentStatus,
        money.paidOffAt?.toISOString() ?? null,
        at,
        id,
      ],
    );
    if (tx.paymentMethod === 'HUTANG') cutRefundedPayments(id, record.total, at, deviceId);
    // Item diganti isi baru; isi lama tetap tercatat di riwayat edit (before_json)
    db.runSync('DELETE FROM transaction_items WHERE transaction_id = ?', [id]);
    record.items.forEach((saleItem, position) => {
      db.runSync(
        `INSERT INTO transaction_items (id, transaction_id, position, product_id, product_name, unit_type, qty, calc_method, is_custom_price,
                                        normal_price, calc_price, final_price, item_discount, rounding_diff, hpp, created_at, updated_at, device_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [Crypto.randomUUID(), id, position, saleItem.productId, saleItem.productName, unitToDb(saleItem.unit), saleItem.qty, DB_CALC[saleItem.calcMethod], saleItem.isCustomPrice ? 1 : 0, saleItem.normalPrice, saleItem.calcPrice, saleItem.finalPrice, saleItem.itemDiscount, saleItem.roundingDiff, saleItem.hpp, at, at, deviceId],
      );
    });
    for (const [productId, state] of stockAfter) {
      db.runSync('UPDATE products SET stock_qty = ?, inventory_value = ?, updated_at = ? WHERE id = ?', [state.stock, state.value, at, productId]);
    }
    db.runSync(
      `INSERT INTO transaction_edits (id, transaction_id, edited_at, total_before, total_after, changes, before_json, after_json, actor, created_at, updated_at, device_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?)`,
      [
        Crypto.randomUUID(),
        id,
        at,
        tx.total,
        record.total,
        JSON.stringify(changes),
        editSnapshot({ total: tx.total, customerId: original.customerId, extraDiscount: tx.extraDiscount, items: tx.items }),
        editSnapshot({ total: record.total, customerId: cart.customerId ?? null, extraDiscount: record.extraDiscount, items: record.items }),
        at,
        at,
        deviceId,
      ],
    );
    result = { ok: true, total: record.total, revived: reviveProducts(stockAfter.keys()) };
  });
  return result;
}

/**
 * Batalkan transaksi (Fitur 2 §2.11; dipakai dulu oleh contoh pratinjau, nanti dialog Batalkan T-15): status DIBATALKAN
 * (bukan dihapus), stok kembali dan Nilai Persediaan kembali **tepat sebesar HPP tercatat** (`cancel`, Q-92 b),
 * pembayaran hutangnya ikut dibatalkan. Atomic. Sudah dibatalkan / tidak ada → null.
 */
export function cancelSale(id: string, reason: string | null): CancelSaleResult {
  const db = getDb();
  let result: CancelSaleResult = null;
  db.withTransactionSync(() => {
    const tx = db.getFirstSync<{ status: string }>('SELECT status FROM transactions WHERE id = ?', [id]);
    if (!tx || tx.status !== 'VALID') return;
    const items = db.getAllSync<{ product_id: string; qty: number; hpp: number }>('SELECT product_id, qty, hpp FROM transaction_items WHERE transaction_id = ?', [id]);
    // Produk yang sudah diarsip tetap punya baris stok, jadi dibaca tanpa syarat archived_at
    const states = new Map<string, StockValue>();
    for (const item of items) {
      const product = db.getFirstSync<{ stock_qty: number; inventory_value: number }>('SELECT stock_qty, inventory_value FROM products WHERE id = ?', [item.product_id]);
      if (product) states.set(item.product_id, { stock: product.stock_qty, value: product.inventory_value });
    }
    const after = cancel(states, items.map((item) => ({ productId: item.product_id, qty: item.qty, hpp: item.hpp })));
    const { now } = stamp();
    for (const [productId, state] of after) db.runSync('UPDATE products SET stock_qty = ?, inventory_value = ?, updated_at = ? WHERE id = ?', [state.stock, state.value, now, productId]);
    db.runSync("UPDATE debt_payments SET status = 'DIBATALKAN', cancelled_at = ?, updated_at = ? WHERE transaction_id = ? AND status = 'VALID'", [now, now, id]);
    db.runSync("UPDATE transactions SET status = 'DIBATALKAN', cancel_reason = ?, cancelled_at = ?, updated_at = ? WHERE id = ?", [reason, now, now, id]);
    result = { revived: reviveProducts(after.keys()) };
  });
  return result;
}
