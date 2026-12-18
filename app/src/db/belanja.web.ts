/**
 * Versi web (pratinjau di browser saja) dari belanja.ts: data di prefs (localStorage), aturan sama dengan versi HP. Sumber
 * kebenaran "belum masuk stok" sama: item belanja Selesai, didapat, tanpa Barang Masuk Valid yang merujuknya (Log Q-219).
 */
import * as Crypto from 'expo-crypto';

import type { ShoppingPlace } from '@/domain/produk-hapus';
import { addToShoppingProblem, startLine } from '@/domain/rencana-belanja';
import type { PendingPurchase } from '@/domain/sesuaikan-stok';
import type { BulkStockResult, PlanItem, ShoppingActionResult, ShoppingItem, ShoppingItemPatch, ShoppingSession, StartShoppingInput, StartShoppingResult } from './belanja.shared';
import { shoppingGroupsFor, shoppingItemPending, shoppingPlaceMap, shoppingPlacesFor } from './belanja-stok';
import { getPref, setPref } from './prefs';
import { adjustStock } from './stok';
import { getProduct, listProducts } from './produk';

export type { BulkStockResult, PlanItem, ShoppingActionResult, ShoppingItem, ShoppingItemPatch, ShoppingSession, StartShoppingInput, StartShoppingResult } from './belanja.shared';

interface PlanRow {
  id: string;
  productId: string;
  target: number;
  /** Perkiraan Harga Beli (Log Q-225); tidak ada di data pratinjau lama = null. */
  estimatedPrice?: number | null;
  archivedAt?: string;
  createdAt: string;
}
interface SessionRow {
  id: string;
  status: ShoppingSession['status'];
  place?: string | null;
  /** "Dibayar dari" saat Selesaikan Belanja (Log Q-319); kosong = Kas Tunai. */
  paidFrom?: 'TUNAI' | 'QRIS';
  startedAt: string;
  finishedAt: string | null;
}
interface ItemRow {
  id: string;
  sessionId: string;
  productId: string;
  position: number;
  target: number;
  got: number;
  gotManual: boolean;
  cost: number | null;
  costManual: boolean;
  lastPrice: number | null;
  /** Perkiraan Harga Beli dari Rencana (Log Q-324); data pratinjau lama tanpa kolom ini = null. */
  estimatedPrice?: number | null;
  notObtained: boolean;
}

const read = <T>(key: string, fallback: T): T => {
  try {
    const raw = getPref(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
};
const plans = () => read<PlanRow[]>('db.shoppingPlan', []);
const sessions = () => read<SessionRow[]>('db.shoppingSessions', []);
const items = () => read<ItemRow[]>('db.shoppingItems', []);
const savePlans = (planRows: PlanRow[]) => setPref('db.shoppingPlan', JSON.stringify(planRows));
const saveSessions = (sessionRows: SessionRow[]) => setPref('db.shoppingSessions', JSON.stringify(sessionRows));
const saveItems = (itemRows: ItemRow[]) => setPref('db.shoppingItems', JSON.stringify(itemRows));
const adjustedItemIds = () =>
  new Set(
    read<{ shoppingItemId: string | null; status?: string }[]>('db.stockAdjustments', [])
      .filter((a) => a.shoppingItemId && a.status !== 'DIBATALKAN')
      .map((a) => a.shoppingItemId as string),
  );
const productMap = () => new Map(listProducts().map((product) => [product.id, product]));

export function listPlan(): PlanItem[] {
  const productsById = productMap();
  return plans()
    .filter((planItem) => !planItem.archivedAt && productsById.has(planItem.productId))
    .map((planItem) => {
      const product = getProduct(planItem.productId)!;
      return { id: planItem.id, productId: planItem.productId, name: product.name, unit: product.unit, target: planItem.target, lastPrice: product.lastPurchasePrice, estimatedPrice: planItem.estimatedPrice ?? null, stock: product.stock, minStock: product.minStock };
    })
    .sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
}

export function addToPlan(list: readonly { productId: string; target: number; estimatedPrice?: number | null }[], options?: { allowBought?: boolean }): number {
  const rows = plans();
  const productsById = productMap();
  let added = 0;
  for (const planInput of list) {
    // Sudah di Rencana / sedang dibelanjakan / belum masuk stok → dilewati (Log Q-305, sama dengan versi HP); `allowBought`
    // (pintu B setelah konfirmasi, Log Q-312) hanya melewati yang sudah di Rencana
    const busy = !options?.allowBought && shoppingPlacesFor(planInput.productId).length > 0;
    if (planInput.target <= 0 || !productsById.has(planInput.productId) || rows.some((row) => !row.archivedAt && row.productId === planInput.productId) || busy) continue;
    rows.push({ id: Crypto.randomUUID(), productId: planInput.productId, target: planInput.target, estimatedPrice: positiveOrNull(planInput.estimatedPrice), createdAt: new Date().toISOString() });
    added++;
  }
  savePlans(rows);
  return added;
}

const positiveOrNull = (value: number | null | undefined) => (value && value > 0 ? value : null);

const GONE = 'Produk ini sudah tidak ada di Rencana Belanja (mungkin baru diubah di halaman lain). Daftar sudah diperbarui.';

/** Edit Rencana: Target + Perkiraan Harga Beli (sama dengan versi HP). */
export function updatePlanItem(id: string, target: number, estimatedPrice: number | null): ShoppingActionResult {
  if (target <= 0) return { ok: false, message: 'Isi Target lebih dari 0.' };
  const rows = plans();
  const row = rows.find((row) => row.id === id && !row.archivedAt);
  if (!row) return { ok: false, message: GONE };
  row.target = target;
  row.estimatedPrice = positiveOrNull(estimatedPrice);
  savePlans(rows);
  return { ok: true };
}

export function removeFromPlan(id: string): ShoppingActionResult {
  const rows = plans();
  const row = rows.find((row) => row.id === id && !row.archivedAt);
  if (!row) return { ok: false, message: GONE };
  row.archivedAt = new Date().toISOString();
  savePlans(rows);
  return { ok: true };
}

function toItem(itemRow: ItemRow, inStock: Set<string>): ShoppingItem | null {
  const product = getProduct(itemRow.productId);
  if (!product) return null;
  return { ...itemRow, estimatedPrice: itemRow.estimatedPrice ?? null, name: product.name, unit: product.unit, inStock: inStock.has(itemRow.id) };
}

export function activeSessions(): ShoppingSession[] {
  const done = adjustedItemIds();
  const all = items();
  return sessions()
    .filter((session) => session.status === 'SEDANG')
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt))
    .map((session) => ({
      ...session,
      place: session.place ?? null,
      items: all
        .filter((i) => i.sessionId === session.id)
        .sort((a, b) => a.position - b.position)
        .map((i) => toItem(i, done))
        .filter((i): i is ShoppingItem => !!i),
    }));
}

/** Versi web dari startShopping (aturan sama, Log Q-237). */
export function startShopping(input: StartShoppingInput): StartShoppingResult {
  const picked = new Set(input.planIds);
  const plan = listPlan().filter((planItem) => picked.has(planItem.id));
  const movingIds = new Set(input.moveItemIds ?? []);
  const groups = activeSessions();
  const moving = groups.flatMap((group) => (group.id === input.sessionId ? [] : group.items.filter((i) => i.notObtained && movingIds.has(i.id))));
  const target = input.sessionId ? groups.find((group) => group.id === input.sessionId) : null;
  if (input.sessionId && !target) return { ok: false, message: ITEM_GONE };
  const problem = addToShoppingProblem(
    [...plan.map((planItem) => ({ productId: planItem.productId, name: planItem.name, target: planItem.target })), ...moving.map((i) => ({ productId: i.productId, name: i.name, target: i.target }))],
    new Set(target?.items.map((i) => i.productId) ?? []),
  );
  if (problem) return { ok: false, message: problem };
  const now = new Date().toISOString();
  const sessionId = target?.id ?? Crypto.randomUUID();
  if (!target) saveSessions([...sessions(), { id: sessionId, status: 'SEDANG', place: input.place ?? null, startedAt: now, finishedAt: null }]);
  const rows = items();
  let position = Math.max(-1, ...rows.filter((i) => i.sessionId === sessionId).map((i) => i.position)) + 1;
  const added = plan.map((planItem) => {
    const line = startLine(planItem.unit, planItem.target, planItem.lastPrice, planItem.estimatedPrice);
    return { id: Crypto.randomUUID(), sessionId, productId: planItem.productId, position: position++, target: line.target, got: line.got, gotManual: false, cost: line.cost, costManual: false, lastPrice: planItem.lastPrice, estimatedPrice: line.estimatedPrice, notObtained: false };
  });
  const moveIds = new Set(moving.map((i) => i.id));
  saveItems([...rows.map((row) => (moveIds.has(row.id) ? { ...row, sessionId, position: position++, notObtained: false } : row)), ...added]);
  const ids = new Set(plan.map((planItem) => planItem.id));
  savePlans(plans().map((planItem) => (ids.has(planItem.id) ? { ...planItem, archivedAt: now } : planItem)));
  return { ok: true, sessionId };
}

const ITEM_GONE = 'Data belanja ini sudah berubah di halaman lain. Daftar sudah diperbarui, periksa lagi.';
// Aturan tertunda dari sumber bersama (belanja-stok), bukan ditulis ulang di sini
const isPending = (itemRow: ItemRow) => shoppingItemPending(itemRow.id);

export function updateShoppingItem(id: string, patch: ShoppingItemPatch): ShoppingActionResult {
  if (patch.got <= 0 || (patch.target !== undefined && patch.target <= 0)) return { ok: false, message: 'Isi Target dan Didapat lebih dari 0.' };
  const rows = items();
  const row = rows.find((i) => i.id === id && !i.notObtained);
  const session = sessions().find((session) => session.id === row?.sessionId);
  if (!row || !(session?.status === 'SEDANG' || isPending(row))) return { ok: false, message: ITEM_GONE };
  if (session?.status === 'SEDANG' && patch.target !== undefined) row.target = patch.target;
  Object.assign(row, { got: patch.got, gotManual: patch.gotManual, cost: patch.cost, costManual: patch.costManual });
  saveItems(rows);
  return { ok: true };
}

export function setNotObtained(id: string, notObtained: boolean): ShoppingActionResult {
  const rows = items();
  const row = rows.find((i) => i.id === id);
  if (!row || sessions().find((session) => session.id === row.sessionId)?.status !== 'SEDANG') return { ok: false, message: ITEM_GONE };
  row.notObtained = notObtained;
  saveItems(rows);
  return { ok: true };
}

function backToPlan(list: readonly { productId: string; target: number; estimatedPrice: number | null }[]) {
  addToPlan(list);
}

const GROUP_GONE = 'Belanja ini sudah diselesaikan atau dibatalkan (mungkin di halaman lain). Daftar sudah diperbarui.';

/** Ubah nama toko kelompok yang sedang berjalan (Log Q-268); sama dengan versi HP. */
export function renameShoppingPlace(sessionId: string, place: string | null): ShoppingActionResult {
  if (!activeSessions().some((session) => session.id === sessionId)) return { ok: false, message: GROUP_GONE };
  saveSessions(sessions().map((session) => (session.id === sessionId ? { ...session, place } : session)));
  return { ok: true };
}

export function cancelShopping(sessionId: string): ShoppingActionResult {
  const group = activeSessions().find((session) => session.id === sessionId);
  if (!group) return { ok: false, message: GROUP_GONE };
  const now = new Date().toISOString();
  saveSessions(sessions().map((session) => (session.id === group.id ? { ...session, status: 'DIBATALKAN', finishedAt: now } : session)));
  backToPlan(group.items.map(({ productId, target, estimatedPrice }) => ({ productId, target, estimatedPrice })));
  return { ok: true };
}

export function finishShopping(sessionId: string, paidFrom: 'TUNAI' | 'QRIS' = 'TUNAI'): ShoppingActionResult {
  const group = activeSessions().find((session) => session.id === sessionId);
  if (!group) return { ok: false, message: GROUP_GONE };
  if (!group.items.some((i) => !i.notObtained)) return { ok: false, message: 'Belum ada barang yang didapat. Pakai Batalkan Belanja untuk mengembalikan semuanya ke Rencana.' };
  const now = new Date().toISOString();
  saveSessions(sessions().map((session) => (session.id === group.id ? { ...session, status: 'SELESAI', finishedAt: now, paidFrom } : session)));
  backToPlan(group.items.filter((i) => i.notObtained).map(({ productId, target, estimatedPrice }) => ({ productId, target, estimatedPrice })));
  return { ok: true };
}

export function historySessions(): ShoppingSession[] {
  const done = adjustedItemIds();
  const all = items();
  return sessions()
    .filter((session) => session.status === 'SELESAI')
    .sort((a, b) => (b.finishedAt ?? '').localeCompare(a.finishedAt ?? ''))
    .map((session) => ({
      ...session,
      place: session.place ?? null,
      items: all
        .filter((i) => i.sessionId === session.id && !i.notObtained)
        .sort((a, b) => a.position - b.position)
        .map((i) => toItem(i, done))
        .filter((i): i is ShoppingItem => !!i),
    }));
}

export function getShoppingItem(id: string): (ShoppingItem & { finishedAt: string | null; place: string | null; pending: boolean }) | null {
  const row = items().find((i) => i.id === id);
  if (!row) return null;
  const done = adjustedItemIds();
  const session = sessions().find((session) => session.id === row.sessionId);
  const shoppingItem = toItem(row, done);
  return shoppingItem ? { ...shoppingItem, finishedAt: session?.finishedAt ?? null, place: session?.place ?? null, pending: isPending(row) } : null;
}

export function pendingPurchases(productId: string): PendingPurchase[] {
  const sessionsById = new Map(sessions().map((session) => [session.id, session]));
  return items()
    .filter((i) => i.productId === productId && i.cost !== null && isPending(i))
    .map((i) => ({ id: i.id, date: sessionsById.get(i.sessionId)!.finishedAt!, qty: i.got, totalCost: i.cost!, place: sessionsById.get(i.sessionId)?.place ?? null }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

export const shoppingPlaces = (productId: string): ShoppingPlace[] => shoppingPlacesFor(productId);
export { shoppingGroupsFor, shoppingPlaceMap };

export const planCount = () => plans().filter((planItem) => !planItem.archivedAt).length;

/** Angka tab Riwayat: barang didapat yang belum masuk stok (lihat versi HP). */
export const pendingStockCount = () => historySessions().reduce((total, session) => total + session.items.filter((i) => !i.inStock).length, 0);

/** Versi web: semua item dicek dulu, baru dimasukkan satu per satu (localStorage tanpa transaksi; pratinjau saja). */
export function stockAllFromHistory(itemIds: readonly string[]): BulkStockResult {
  if (!itemIds.length) return { ok: false, message: 'Pilih minimal satu produk.' };
  const list = itemIds.map((id) => getShoppingItem(id));
  for (const planInput of list) {
    if (!planInput || !planInput.pending) return { ok: false, message: planInput ? `${planInput.name} sudah masuk stok sebelumnya. Daftar sudah diperbarui, periksa lagi.` : ITEM_GONE };
    if (planInput.cost === null || planInput.cost <= 0) return { ok: false, message: `Total Biaya ${planInput.name} belum diisi. Isi dulu lewat [Edit] di Riwayat Belanja.` };
  }
  for (const planInput of list) {
    adjustStock(planInput!.productId, { direction: 'tambah', qty: planInput!.got, reason: 'BARANG_MASUK', totalCost: planInput!.cost!, note: planInput!.place ?? '' }, { source: 'RIWAYAT_BELANJA', shoppingItemId: planInput!.id, purchaseDate: planInput!.finishedAt ?? undefined });
  }
  return { ok: true, count: list.length };
}
