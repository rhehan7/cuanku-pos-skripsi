/**
 * Rincian Pembelian dan Batalkan Pencatatan Barang Masuk di HP (SQLite, migrasi 9; Fitur 3 §3.5, Log Q-94 B, Q-197 h).
 * Rumus di `domain/batal-barang-masuk.ts`; di sini dibaca keadaan terbaru lalu disimpan dalam satu transaksi database.
 */
import * as Crypto from 'expo-crypto';

import { purchaseCancelPlan, purchaseCancelReason } from '@/domain/batal-barang-masuk';
import type { AdjustmentRow } from '@/domain/laba-rugi';
import type { ProductUnit } from '@/domain/produk';
import { exactAverageCost } from '@/domain/sesuaikan-stok';
import { getDb, stamp, unitFromDb } from './database';
import type { CancelPurchaseResult, PurchaseCancelPreview, PurchaseLine } from './pembelian.shared';

export type { CancelPurchaseResult, PurchaseCancelPreview, PurchaseLine } from './pembelian.shared';


/** Barang Masuk yang Uang Keluar-nya di periode [from, to), terbaru di atas; yang dibatalkan ikut (redup). */
export function purchaseLines(from: Date, to: Date): PurchaseLine[] {
  return getDb()
    .getAllSync<{ id: string; product_id: string; name: string; unit_type: string; qty: number; total_cost: number; cash_out_date: string; source: PurchaseLine['source']; status: PurchaseLine['status']; cash_account: PurchaseLine['account'] }>(
      `SELECT a.id, a.product_id, p.name, p.unit_type, a.qty, a.total_cost, a.cash_out_date, a.source, a.status, a.cash_account
         FROM stock_adjustments a JOIN products p ON p.id = a.product_id
        WHERE a.reason = 'BARANG_MASUK' AND a.cash_out_date >= ? AND a.cash_out_date < ?
        ORDER BY a.cash_out_date DESC, a.created_at DESC`,
      [from.toISOString(), to.toISOString()],
    )
    .map((row) => ({ id: row.id, productId: row.product_id, productName: row.name, unit: unitFromDb(row.unit_type), qty: row.qty, totalCost: row.total_cost, cashOutAt: new Date(row.cash_out_date), source: row.source, status: row.status, account: row.cash_account }));
}

/** Rencana pembatalan satu Barang Masuk dari data terbaru (dipakai dialog dan sebelum menyimpan). null = tidak ada. */
export function purchaseCancelPreview(adjustmentId: string): PurchaseCancelPreview | null {
  const db = getDb();
  const adjustment = db.getFirstSync<{ product_id: string; qty: number; total_cost: number; stock_before: number; value_before: number; last_price_before: number | null; status: 'VALID' | 'DIBATALKAN'; created_at: string }>(
    "SELECT product_id, qty, total_cost, stock_before, value_before, last_price_before, status, created_at FROM stock_adjustments WHERE id = ? AND reason = 'BARANG_MASUK'",
    [adjustmentId],
  );
  if (!adjustment) return null;
  const product = db.getFirstSync<{ name: string; unit_type: string; stock_qty: number; inventory_value: number }>('SELECT name, unit_type, stock_qty, inventory_value FROM products WHERE id = ?', [adjustment.product_id]);
  if (!product) return null;
  // Barang Masuk sah terakhir produk ini (urutan waktu catat; id sebagai penentu bila waktunya sama)
  const latest = db.getFirstSync<{ id: string }>(
    "SELECT id FROM stock_adjustments WHERE product_id = ? AND reason = 'BARANG_MASUK' AND status = 'VALID' ORDER BY created_at DESC, id DESC LIMIT 1",
    [adjustment.product_id],
  );
  const unit = unitFromDb(product.unit_type);
  const plan = purchaseCancelPlan({
    stockNow: product.stock_qty,
    valueNow: product.inventory_value,
    qty: adjustment.qty,
    totalCost: adjustment.total_cost,
    stockBefore: adjustment.stock_before,
    valueBefore: adjustment.value_before,
    lastPriceBefore: adjustment.last_price_before,
    status: adjustment.status,
    isLatest: latest?.id === adjustmentId,
  });
  const cost = (stock: number, value: number) => {
    const averageCost = exactAverageCost({ unit, stock, inventoryValue: value });
    return averageCost === null ? null : Math.round(averageCost);
  };
  return {
    ...plan,
    productName: product.name,
    unit,
    stockNow: product.stock_qty,
    costNow: cost(product.stock_qty, product.inventory_value),
    costAfter: plan.ok ? cost(plan.stockAfter, plan.valueAfter) : null,
  };
}

/**
 * Batalkan Pencatatan Barang Masuk: syarat diperiksa ulang dari data terbaru di dalam **satu transaksi** bersama
 * penulisannya (produk, status Barang Masuk, riwayat pembatalan), jadi semuanya tersimpan atau tidak sama sekali.
 * `actor` null = pemilik (PIN). Riwayat Belanja (Fitur 4) belum ada; kelak item asalnya dikembalikan ke "belum disesuaikan".
 */
export function cancelPurchase(adjustmentId: string, actor: string | null = null): CancelPurchaseResult {
  const db = getDb();
  let result: CancelPurchaseResult = { ok: false, message: 'Barang Masuk ini tidak ditemukan.' };
  db.withTransactionSync(() => {
    const preview = purchaseCancelPreview(adjustmentId);
    if (!preview) return;
    if (!preview.ok) {
      result = { ok: false, message: purchaseCancelReason(preview.block, preview.productName) };
      return;
    }
    const adjustment = db.getFirstSync<{ product_id: string; qty: number; value_delta: number }>('SELECT product_id, qty, value_delta FROM stock_adjustments WHERE id = ?', [adjustmentId]);
    const product = db.getFirstSync<{ inventory_value: number; last_purchase_price: number | null }>('SELECT inventory_value, last_purchase_price FROM products WHERE id = ?', [adjustment?.product_id ?? '']);
    if (!adjustment || !product) return;
    const { now, deviceId } = stamp();
    db.runSync('UPDATE products SET stock_qty = ?, inventory_value = ?, last_purchase_price = ?, updated_at = ?, device_id = ? WHERE id = ?', [
      preview.stockAfter,
      preview.valueAfter,
      preview.lastPriceAfter,
      now,
      deviceId,
      adjustment.product_id,
    ]);
    db.runSync("UPDATE stock_adjustments SET status = 'DIBATALKAN', updated_at = ?, device_id = ? WHERE id = ?", [now, deviceId, adjustmentId]);
    db.runSync(
      `INSERT INTO purchase_cancellations (id, adjustment_id, product_id, qty, stock_before, stock_after, value_before, value_after, value_reversed,
                                          last_price_before, last_price_after, actor, created_at, updated_at, device_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [Crypto.randomUUID(), adjustmentId, adjustment.product_id, adjustment.qty, preview.stockNow, preview.stockAfter, product.inventory_value, preview.valueAfter, adjustment.value_delta, product.last_purchase_price, preview.lastPriceAfter, actor, now, now, deviceId],
    );
    result = { ok: true, difference: preview.difference };
  });
  return result;
}

/**
 * Selisih pembatalan Barang Masuk di periode [from, to) sebagai baris Penyesuaian Persediaan (`laba-rugi.ts`): nilai
 * "sebelum" = nilai sekarang − nilai yang dibalik (Total Biaya), jadi angka rupiahnya = selisih (Q-94 B).
 */
export function purchaseCancelAdjustments(from: Date, to: Date): (AdjustmentRow & { productName: string; unit: ProductUnit; qty: number; at: Date })[] {
  return getDb()
    .getAllSync<{ value_before: number; value_reversed: number; value_after: number; name: string; unit_type: string; qty: number; created_at: string }>(
      `SELECT c.value_before, c.value_reversed, c.value_after, p.name, p.unit_type, c.qty, c.created_at
         FROM purchase_cancellations c JOIN products p ON p.id = c.product_id
        WHERE c.created_at >= ? AND c.created_at < ? ORDER BY c.created_at DESC`,
      [from.toISOString(), to.toISOString()],
    )
    .map((row) => ({
      reason: 'SELISIH_BATAL_BARANG_MASUK' as const,
      status: 'VALID' as const,
      valueBefore: row.value_before - row.value_reversed,
      valueAfter: row.value_after,
      productName: row.name,
      unit: unitFromDb(row.unit_type),
      qty: row.qty,
      at: new Date(row.created_at),
    }));
}
