/** Versi web (pratinjau di browser saja) dari pembelian.ts: data di prefs (localStorage), aturan sama dengan versi HP. */
import * as Crypto from 'expo-crypto';

import { getPref, setPref } from '@/db/prefs';
import { purchaseCancelPlan, purchaseCancelReason } from '@/domain/batal-barang-masuk';
import type { AdjustmentRow } from '@/domain/laba-rugi';
import type { ProductUnit } from '@/domain/produk';
import { exactAverageCost } from '@/domain/sesuaikan-stok';
import type { CancelPurchaseResult, PurchaseCancelPreview, PurchaseLine } from './pembelian.shared';

export type { CancelPurchaseResult, PurchaseCancelPreview, PurchaseLine } from './pembelian.shared';

interface ProductRow {
  id: string;
  name: string;
  unit: ProductUnit;
  stock: number;
  inventoryValue: number;
  lastPurchasePrice: number | null;
}
interface AdjRow {
  id: string;
  productId: string;
  reason: string;
  qty: number;
  totalCost: number | null;
  valueDelta: number;
  stockAfter: number;
  cashOutDate: string | null;
  source: PurchaseLine['source'];
  createdAt: string;
  stockBefore?: number;
  valueBefore?: number;
  lastPriceBefore?: number | null;
  status?: 'VALID' | 'DIBATALKAN';
  cashAccount?: 'TUNAI' | 'QRIS';
}
interface CancelRow {
  adjustmentId: string;
  productId: string;
  qty: number;
  valueBefore: number;
  valueAfter: number;
  valueReversed: number;
  createdAt: string;
}

const read = <T,>(key: string): T[] => {
  try {
    const raw = getPref(key);
    return raw ? (JSON.parse(raw) as T[]) : [];
  } catch {
    return [];
  }
};

export function purchaseLines(from: Date, to: Date): PurchaseLine[] {
  const products = new Map(read<ProductRow>('db.products').map((product) => [product.id, product]));
  return read<AdjRow>('db.stockAdjustments')
    .filter((a) => a.reason === 'BARANG_MASUK' && a.cashOutDate && new Date(a.cashOutDate) >= from && new Date(a.cashOutDate) < to)
    .sort((a, b) => ((a.cashOutDate as string) < (b.cashOutDate as string) ? 1 : -1))
    .map((a) => ({
      id: a.id,
      productId: a.productId,
      productName: products.get(a.productId)?.name ?? '',
      unit: products.get(a.productId)?.unit ?? 'pcs',
      qty: a.qty,
      totalCost: a.totalCost ?? 0,
      cashOutAt: new Date(a.cashOutDate as string),
      source: a.source,
      status: a.status ?? 'VALID',
      account: a.cashAccount ?? 'TUNAI',
    }));
}

export function purchaseCancelPreview(adjustmentId: string): PurchaseCancelPreview | null {
  const adjustments = read<AdjRow>('db.stockAdjustments');
  const adjustment = adjustments.find((saved) => saved.id === adjustmentId && saved.reason === 'BARANG_MASUK');
  const product = adjustment && read<ProductRow>('db.products').find((saved) => saved.id === adjustment.productId);
  if (!adjustment || !product) return null;
  const latest = adjustments.filter((otherAdjustment) => otherAdjustment.productId === adjustment.productId && otherAdjustment.reason === 'BARANG_MASUK' && (otherAdjustment.status ?? 'VALID') === 'VALID').at(-1);
  const plan = purchaseCancelPlan({
    stockNow: product.stock,
    valueNow: product.inventoryValue,
    qty: adjustment.qty,
    totalCost: adjustment.totalCost ?? 0,
    // Baris lama tanpa keadaan sebelum: dianggap stok sebelumnya 0 (Harga Modal sekarang yang dipakai)
    stockBefore: adjustment.stockBefore ?? 0,
    valueBefore: adjustment.valueBefore ?? 0,
    lastPriceBefore: adjustment.lastPriceBefore ?? null,
    status: adjustment.status ?? 'VALID',
    isLatest: latest?.id === adjustmentId,
  });
  const cost = (stock: number, value: number) => {
    const averageCost = exactAverageCost({ unit: product.unit, stock, inventoryValue: value });
    return averageCost === null ? null : Math.round(averageCost);
  };
  return { ...plan, productName: product.name, unit: product.unit, stockNow: product.stock, costNow: cost(product.stock, product.inventoryValue), costAfter: plan.ok ? cost(plan.stockAfter, plan.valueAfter) : null };
}

export function cancelPurchase(adjustmentId: string): CancelPurchaseResult {
  const preview = purchaseCancelPreview(adjustmentId);
  if (!preview) return { ok: false, message: 'Barang Masuk ini tidak ditemukan.' };
  if (!preview.ok) return { ok: false, message: purchaseCancelReason(preview.block, preview.productName) };
  const adjustments = read<AdjRow>('db.stockAdjustments');
  const adjustment = adjustments.find((saved) => saved.id === adjustmentId) as AdjRow;
  const products = read<ProductRow & Record<string, unknown>>('db.products');
  const product = products.find((saved) => saved.id === adjustment.productId) as ProductRow;
  const now = new Date().toISOString();
  const cancel: CancelRow = { adjustmentId, productId: adjustment.productId, qty: adjustment.qty, valueBefore: product.inventoryValue, valueAfter: preview.valueAfter, valueReversed: adjustment.valueDelta, createdAt: now };
  setPref('db.products', JSON.stringify(products.map((product) => (product.id === adjustment.productId ? { ...product, stock: preview.stockAfter, inventoryValue: preview.valueAfter, lastPurchasePrice: preview.lastPriceAfter, updatedAt: now } : product))));
  setPref('db.stockAdjustments', JSON.stringify(adjustments.map((adjustment) => (adjustment.id === adjustmentId ? { ...adjustment, status: 'DIBATALKAN' } : adjustment))));
  setPref('db.purchaseCancellations', JSON.stringify([...read<CancelRow>('db.purchaseCancellations'), { ...cancel, id: Crypto.randomUUID() }]));
  return { ok: true, difference: preview.difference };
}

export function purchaseCancelAdjustments(from: Date, to: Date): (AdjustmentRow & { productName: string; unit: ProductUnit; qty: number; at: Date })[] {
  const products = new Map(read<ProductRow>('db.products').map((product) => [product.id, product]));
  return read<CancelRow>('db.purchaseCancellations')
    .filter((purchaseCancellation) => new Date(purchaseCancellation.createdAt) >= from && new Date(purchaseCancellation.createdAt) < to)
    .map((purchaseCancellation) => ({
      reason: 'SELISIH_BATAL_BARANG_MASUK' as const,
      status: 'VALID' as const,
      valueBefore: purchaseCancellation.valueBefore - purchaseCancellation.valueReversed,
      valueAfter: purchaseCancellation.valueAfter,
      productName: products.get(purchaseCancellation.productId)?.name ?? '',
      unit: products.get(purchaseCancellation.productId)?.unit ?? 'pcs',
      qty: purchaseCancellation.qty,
      at: new Date(purchaseCancellation.createdAt),
    }));
}
