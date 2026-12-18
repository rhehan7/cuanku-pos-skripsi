/**
 * Data Rencana Belanja, Sedang Belanja, dan Riwayat Belanja di SQLite HP (Fitur 4, migrasi 10). Rencana/Sedang/Riwayat
 * tidak mengubah stok (§4.0). Stok hanya berubah lewat Barang Masuk (Sesuaikan Stok mode Riwayat atau [Masukkan semua ke
 * stok]), keduanya memakai `writeAdjustment` yang sama.
 *
 * SATU SUMBER KEBENARAN (pemilik 12/11/2026, Log Q-219): "barang Riwayat Belanja yang belum masuk stok" = item dari belanja
 * yang sudah diselesaikan, tidak ditandai [Tidak dapat], dan belum punya Barang Masuk Valid yang merujuknya
 * (`PENDING_SQL`). Barang Masuk yang dibatalkan dari Laporan otomatis membuat item itu tertunda lagi. Semua pintu masuk
 * (Riwayat Belanja, Sesuaikan Stok / Dialog Input Data, Edit Produk, Stok Tidak Cukup, Hapus Produk) membaca dari sini.
 */
import * as Crypto from 'expo-crypto';

import type { ShoppingPlace } from '@/domain/produk-hapus';
import { addToShoppingProblem, startLine } from '@/domain/rencana-belanja';
import type { PendingPurchase } from '@/domain/sesuaikan-stok';
import type { BulkStockResult, PlanItem, ShoppingActionResult, ShoppingItem, ShoppingItemPatch, ShoppingSession, StartShoppingInput, StartShoppingResult } from './belanja.shared';
import { PENDING_SQL, shoppingGroupsFor, shoppingPlaceMap, shoppingPlacesFor } from './belanja-stok';
import { getDb, stamp, unitFromDb, type Db } from './database';
import { getProduct } from './produk';
import { writeAdjustment } from './stok';

export type { BulkStockResult, PlanItem, ShoppingActionResult, ShoppingItem, ShoppingItemPatch, ShoppingSession, StartShoppingInput, StartShoppingResult } from './belanja.shared';


// ---------------------------------------------------------------------------------------------------------------- Rencana

export function listPlan(): PlanItem[] {
  return getDb()
    .getAllSync<{ id: string; product_id: string; name: string; unit_type: string; target_qty: number; estimated_price: number | null; last_purchase_price: number | null; stock_qty: number; min_stock_qty: number }>(
      `SELECT r.id, r.product_id, p.name, p.unit_type, r.target_qty, r.estimated_price, p.last_purchase_price, p.stock_qty, p.min_stock_qty
         FROM shopping_plan_items r JOIN products p ON p.id = r.product_id
        WHERE r.archived_at IS NULL AND p.archived_at IS NULL
        ORDER BY p.name_key`,
    )
    .map((row) => ({ id: row.id, productId: row.product_id, name: row.name, unit: unitFromDb(row.unit_type), target: row.target_qty, lastPrice: row.last_purchase_price, estimatedPrice: row.estimated_price, stock: row.stock_qty, minStock: row.min_stock_qty }));
}

/**
 * Masukkan produk ke Rencana (pintu A dari Stok Menipis atau pintu B dari [+]): satu produk hanya satu baris aktif (§4.1).
 * Produk yang sudah ada di Rencana, sedang dibelanjakan, atau sudah dibeli tetapi belum masuk stok dilewati (Log Q-305:
 * supaya tidak terbeli dua kali; layar sudah mencegahnya, ini penjaga terakhir). Hasil = banyak produk yang benar-benar
 * ditambahkan. `allowBought` (pintu B setelah konfirmasi user, Log Q-312): produk yang sedang dibelanjakan / belum masuk
 * stok boleh, mis. dibeli juga di toko lain; produk yang sudah ada di Rencana tetap dilewati.
 */
export function addToPlan(items: readonly { productId: string; target: number; estimatedPrice?: number | null }[], options?: { allowBought?: boolean }): number {
  const db = getDb();
  let added = 0;
  db.withTransactionSync(() => {
    const { now, deviceId } = stamp();
    for (const planInput of items) {
      if (planInput.target <= 0) continue;
      const places = shoppingPlacesFor(planInput.productId);
      const busy = options?.allowBought ? places.includes('rencana') : places.length > 0;
      const product = db.getFirstSync('SELECT 1 FROM products WHERE id = ? AND archived_at IS NULL', [planInput.productId]);
      if (busy || !product) continue;
      db.runSync('INSERT INTO shopping_plan_items (id, product_id, target_qty, estimated_price, created_at, updated_at, device_id) VALUES (?, ?, ?, ?, ?, ?, ?)', [
        Crypto.randomUUID(),
        planInput.productId,
        planInput.target,
        positiveOrNull(planInput.estimatedPrice),
        now,
        now,
        deviceId,
      ]);
      added++;
    }
  });
  return added;
}

/** Perkiraan 0 / kosong disimpan sebagai tidak ada (aturan CHECK kolom: lebih dari 0). */
const positiveOrNull = (value: number | null | undefined) => (value && value > 0 ? value : null);

const GONE = 'Produk ini sudah tidak ada di Rencana Belanja (mungkin baru diubah di halaman lain). Daftar sudah diperbarui.';

/** Edit Rencana: Target + Perkiraan Harga Beli (kosong = tanpa perkiraan, Log Q-225). */
export function updatePlanItem(id: string, target: number, estimatedPrice: number | null): ShoppingActionResult {
  if (target <= 0) return { ok: false, message: 'Isi Target lebih dari 0.' };
  const update = getDb().runSync('UPDATE shopping_plan_items SET target_qty = ?, estimated_price = ?, updated_at = ? WHERE id = ? AND archived_at IS NULL', [
    target,
    positiveOrNull(estimatedPrice),
    stamp().now,
    id,
  ]);
  return update.changes ? { ok: true } : { ok: false, message: GONE };
}

/** [Hapus] dari Rencana: diarsip (bukan dihapus dari database, siap sinkronisasi). */
export function removeFromPlan(id: string): ShoppingActionResult {
  const update = getDb().runSync('UPDATE shopping_plan_items SET archived_at = ?, updated_at = ? WHERE id = ? AND archived_at IS NULL', [stamp().now, stamp().now, id]);
  return update.changes ? { ok: true } : { ok: false, message: GONE };
}

// ----------------------------------------------------------------------------------------------------- Sedang & Riwayat

type ItemRow = {
  id: string;
  session_id: string;
  product_id: string;
  name: string;
  unit_type: string;
  target_qty: number;
  obtained_qty: number;
  obtained_is_manual: number;
  total_cost: number | null;
  cost_is_manual: number;
  last_price_snapshot: number | null;
  estimated_price: number | null;
  not_obtained: number;
  in_stock: number;
};

const ITEM_SELECT = `SELECT i.id, i.session_id, i.product_id, p.name, p.unit_type, i.target_qty, i.obtained_qty, i.obtained_is_manual,
       i.total_cost, i.cost_is_manual, i.last_price_snapshot, i.estimated_price, i.not_obtained,
       EXISTS (SELECT 1 FROM stock_adjustments a WHERE a.shopping_item_id = i.id AND a.status = 'VALID') AS in_stock
  FROM shopping_items i JOIN products p ON p.id = i.product_id JOIN shopping_sessions s ON s.id = i.session_id`;

/**
 * Barang per kelompok belanja, sekali jalan (urutan barang tetap). Dulu setiap kelompok menyaring seluruh daftar barang
 * (kelompok × barang), terasa saat riwayat belanja sudah setahun (Log Q-439).
 */
function groupBySession(items: readonly ShoppingItem[]): Map<string, ShoppingItem[]> {
  const groups = new Map<string, ShoppingItem[]>();
  for (const item of items) {
    const list = groups.get(item.sessionId);
    if (list) list.push(item);
    else groups.set(item.sessionId, [item]);
  }
  return groups;
}

const toItem = (itemRow: ItemRow): ShoppingItem => ({
  id: itemRow.id,
  sessionId: itemRow.session_id,
  productId: itemRow.product_id,
  name: itemRow.name,
  unit: unitFromDb(itemRow.unit_type),
  target: itemRow.target_qty,
  got: itemRow.obtained_qty,
  gotManual: itemRow.obtained_is_manual === 1,
  cost: itemRow.total_cost,
  costManual: itemRow.cost_is_manual === 1,
  lastPrice: itemRow.last_price_snapshot,
  estimatedPrice: itemRow.estimated_price,
  notObtained: itemRow.not_obtained === 1,
  inStock: itemRow.in_stock === 1,
});

/** Kelompok belanja yang sedang berjalan (Log Q-237: bisa lebih dari satu), urut waktu mulai; kosong = tidak ada. */
export function activeSessions(): ShoppingSession[] {
  const db = getDb();
  const sessions = db.getAllSync<{ id: string; started_at: string; place: string | null }>(
    "SELECT id, started_at, place FROM shopping_sessions WHERE status = 'SEDANG' ORDER BY started_at, id",
  );
  if (!sessions.length) return [];
  const items = groupBySession(db.getAllSync<ItemRow>(`${ITEM_SELECT} WHERE s.status = 'SEDANG' ORDER BY i.position`).map(toItem));
  return sessions.map((session) => ({ id: session.id, status: 'SEDANG', startedAt: session.started_at, finishedAt: null, place: session.place, items: items.get(session.id) ?? [] }));
}

/**
 * [Mulai Belanja] (§4.4 lapis 2, §4.5; pemilik 17/11/2026, Log Q-237): produk Rencana yang dicentang dan barang [Tidak
 * dapat] dari kelompok berjalan lain yang dipindah, dibawa ke kelompok baru (dengan tempat belanja) atau ke kelompok yang
 * sedang berjalan. Item Rencana menjadi kartu baru (Didapat = Target, Total Biaya = Didapat × Harga Beli Terakhir) dan
 * baris Rencananya diarsip; barang pindahan berganti kelompok dan kembali "didapat". Semua dicek ulang di dalam transaksi
 * (data bisa berubah di halaman lain sejak dipilih). Atomic.
 */
export function startShopping(input: StartShoppingInput): StartShoppingResult {
  const db = getDb();
  let result: StartShoppingResult = { ok: false, message: ITEM_GONE };
  db.withTransactionSync(() => {
    const picked = new Set(input.planIds);
    const plan = listPlan().filter((planItem) => picked.has(planItem.id));
    const movingIds = new Set(input.moveItemIds ?? []);
    const groups = activeSessions();
    // Barang pindahan: hanya yang masih [Tidak dapat] di kelompok berjalan lain (bukan kelompok tujuan)
    const moving = groups.flatMap((group) => (group.id === input.sessionId ? [] : group.items.filter((item) => item.notObtained && movingIds.has(item.id))));
    const target = input.sessionId ? groups.find((group) => group.id === input.sessionId) : null;
    if (input.sessionId && !target) return;
    const inGroup = new Set(target?.items.map((item) => item.productId) ?? []);
    const problem = addToShoppingProblem(
      [...plan.map((planItem) => ({ productId: planItem.productId, name: planItem.name, target: planItem.target })), ...moving.map((item) => ({ productId: item.productId, name: item.name, target: item.target }))],
      inGroup,
    );
    if (problem) {
      result = { ok: false, message: problem };
      return;
    }
    const { now, deviceId } = stamp();
    let sessionId = target?.id;
    if (!sessionId) {
      sessionId = Crypto.randomUUID();
      db.runSync("INSERT INTO shopping_sessions (id, status, started_at, place, created_at, updated_at, device_id) VALUES (?, 'SEDANG', ?, ?, ?, ?, ?)", [
        sessionId,
        now,
        input.place ?? null,
        now,
        now,
        deviceId,
      ]);
    }
    // Kartu baru di belakang kartu yang sudah ada di kelompok itu
    let position = (db.getFirstSync<{ n: number | null }>('SELECT MAX(position) AS n FROM shopping_items WHERE session_id = ?', [sessionId])?.n ?? -1) + 1;
    for (const planItem of plan) {
      const line = startLine(planItem.unit, planItem.target, planItem.lastPrice, planItem.estimatedPrice);
      db.runSync(
        `INSERT INTO shopping_items (id, session_id, product_id, position, target_qty, obtained_qty, total_cost, last_price_snapshot, estimated_price, created_at, updated_at, device_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [Crypto.randomUUID(), sessionId, planItem.productId, position++, line.target, line.got, line.cost, planItem.lastPrice, line.estimatedPrice, now, now, deviceId],
      );
      db.runSync('UPDATE shopping_plan_items SET archived_at = ?, updated_at = ? WHERE id = ?', [now, now, planItem.id]);
    }
    for (const item of moving) {
      db.runSync('UPDATE shopping_items SET session_id = ?, position = ?, not_obtained = 0, updated_at = ? WHERE id = ?', [sessionId, position++, now, item.id]);
    }
    result = { ok: true, sessionId };
  });
  return result;
}

const ITEM_GONE = 'Data belanja ini sudah berubah di halaman lain. Daftar sudah diperbarui, periksa lagi.';

/**
 * [Simpan] satu kartu: di Sedang Belanja Target/Didapat/Total Biaya; di Riwayat hanya Didapat & Total Biaya dan hanya
 * selama belum masuk stok (§4.6, "Edit Riwayat setelah stok disesuaikan" sengaja tidak ada). Didapat harus > 0.
 */
export function updateShoppingItem(id: string, patch: ShoppingItemPatch): ShoppingActionResult {
  if (patch.got <= 0 || (patch.target !== undefined && patch.target <= 0)) return { ok: false, message: 'Isi Target dan Didapat lebih dari 0.' };
  const db = getDb();
  let result: ShoppingActionResult = { ok: false, message: ITEM_GONE };
  db.withTransactionSync(() => {
    const row = db.getFirstSync<{ status: string; pending: number }>(
      `SELECT s.status, (${PENDING_SQL}) AS pending FROM shopping_items i JOIN shopping_sessions s ON s.id = i.session_id WHERE i.id = ? AND i.not_obtained = 0`,
      [id],
    );
    if (!row || (row.status !== 'SEDANG' && row.pending !== 1)) return;
    const { now } = stamp();
    db.runSync(
      `UPDATE shopping_items SET target_qty = COALESCE(?, target_qty), obtained_qty = ?, obtained_is_manual = ?, total_cost = ?, cost_is_manual = ?, updated_at = ? WHERE id = ?`,
      [row.status === 'SEDANG' ? (patch.target ?? null) : null, patch.got, patch.gotManual ? 1 : 0, patch.cost, patch.costManual ? 1 : 0, now, id],
    );
    result = { ok: true };
  });
  return result;
}

/** [Tidak dapat] / [Jadi dapat] di Sedang Belanja (Log Q-208). */
export function setNotObtained(id: string, notObtained: boolean): ShoppingActionResult {
  const update = getDb().runSync(
    `UPDATE shopping_items SET not_obtained = ?, updated_at = ? WHERE id = ? AND session_id IN (SELECT id FROM shopping_sessions WHERE status = 'SEDANG')`,
    [notObtained ? 1 : 0, stamp().now, id],
  );
  return update.changes ? { ok: true } : { ok: false, message: ITEM_GONE };
}

/** Kembalikan produk ke Rencana dengan Target dan Perkiraan Harga Beli-nya (produk yang sudah ada di Rencana atau sudah dihapus dilewati). */
function backToPlan(db: Db, items: readonly { productId: string; target: number; estimatedPrice: number | null }[]) {
  const { now, deviceId } = stamp();
  for (const planInput of items) {
    const exists = db.getFirstSync('SELECT 1 FROM shopping_plan_items WHERE product_id = ? AND archived_at IS NULL', [planInput.productId]);
    const product = db.getFirstSync('SELECT 1 FROM products WHERE id = ? AND archived_at IS NULL', [planInput.productId]);
    if (exists || !product) continue;
    db.runSync('INSERT INTO shopping_plan_items (id, product_id, target_qty, estimated_price, created_at, updated_at, device_id) VALUES (?, ?, ?, ?, ?, ?, ?)', [
      Crypto.randomUUID(),
      planInput.productId,
      planInput.target,
      positiveOrNull(planInput.estimatedPrice),
      now,
      now,
      deviceId,
    ]);
  }
}

const GROUP_GONE = 'Belanja ini sudah diselesaikan atau dibatalkan (mungkin di halaman lain). Daftar sudah diperbarui.';

/**
 * Ubah nama toko (tempat belanja) kelompok yang sedang berjalan (pemilik 17/11/2026, Log Q-268): mis. lupa ditulis saat
 * Mulai Belanja. `place` sudah dirapikan (`cleanPlace`); null = "Toko belum ditulis". Nama ini juga menjadi Keterangan Barang
 * Masuk saat produknya dimasukkan ke stok (Log Q-262), jadi berlaku untuk semua produk kelompok itu.
 */
export function renameShoppingPlace(sessionId: string, place: string | null): ShoppingActionResult {
  const { now } = stamp();
  // Hanya kelompok yang masih SEDANG: yang sudah selesai/dibatalkan di halaman lain tidak diubah lagi
  const changed = getDb().runSync("UPDATE shopping_sessions SET place = ?, updated_at = ? WHERE id = ? AND status = 'SEDANG'", [place, now, sessionId]).changes;
  return changed ? { ok: true } : { ok: false, message: GROUP_GONE };
}

/**
 * [Batalkan Belanja] satu kelompok: kegiatan DIBATALKAN, semua produknya kembali ke Rencana dengan Target-nya; stok tidak
 * berubah (§4.5). Kelompok lain tidak tersentuh (Log Q-237).
 */
export function cancelShopping(sessionId: string): ShoppingActionResult {
  const db = getDb();
  let result: ShoppingActionResult = { ok: false, message: GROUP_GONE };
  db.withTransactionSync(() => {
    const session = activeSessions().find((group) => group.id === sessionId);
    if (!session) return;
    const { now } = stamp();
    db.runSync("UPDATE shopping_sessions SET status = 'DIBATALKAN', finished_at = ?, updated_at = ? WHERE id = ?", [now, now, session.id]);
    backToPlan(
      db,
      session.items.map(({ productId, target, estimatedPrice }) => ({ productId, target, estimatedPrice })),
    );
    result = { ok: true };
  });
  return result;
}

/**
 * [Selesaikan Belanja] satu kelompok (§4.5, Log Q-207, Q-208, Q-237): kegiatan SELESAI (tanggal ini = tanggal Uang Keluar
 * saat item dimasukkan ke stok); produk [Tidak dapat] kembali ke Rencana. Semua tidak didapat → ditolak (pakai Batalkan
 * Belanja). Atomic.
 */
export function finishShopping(sessionId: string, paidFrom: 'TUNAI' | 'QRIS' = 'TUNAI'): ShoppingActionResult {
  const db = getDb();
  let result: ShoppingActionResult = { ok: false, message: GROUP_GONE };
  db.withTransactionSync(() => {
    const session = activeSessions().find((group) => group.id === sessionId);
    if (!session) return;
    if (!session.items.some((item) => !item.notObtained)) {
      result = { ok: false, message: 'Belum ada barang yang didapat. Pakai Batalkan Belanja untuk mengembalikan semuanya ke Rencana.' };
      return;
    }
    const { now } = stamp();
    // "Dibayar dari" (Log Q-319): dipakai semua produk belanja ini saat masuk stok
    db.runSync("UPDATE shopping_sessions SET status = 'SELESAI', finished_at = ?, paid_from = ?, updated_at = ? WHERE id = ?", [now, paidFrom, now, session.id]);
    backToPlan(
      db,
      session.items.filter((item) => item.notObtained).map(({ productId, target, estimatedPrice }) => ({ productId, target, estimatedPrice })),
    );
    result = { ok: true };
  });
  return result;
}

/** Riwayat Belanja: kegiatan Selesai, terbaru dulu; produk [Tidak dapat] tidak ditampilkan (sudah kembali ke Rencana). */
export function historySessions(): ShoppingSession[] {
  const db = getDb();
  const sessions = db.getAllSync<{ id: string; started_at: string; finished_at: string; place: string | null }>(
    "SELECT id, started_at, finished_at, place FROM shopping_sessions WHERE status = 'SELESAI' ORDER BY finished_at DESC",
  );
  const items = groupBySession(db.getAllSync<ItemRow>(`${ITEM_SELECT} WHERE s.status = 'SELESAI' AND i.not_obtained = 0 ORDER BY i.position`).map(toItem));
  return sessions.map((session) => ({ id: session.id, status: 'SELESAI', startedAt: session.started_at, finishedAt: session.finished_at, place: session.place, items: items.get(session.id) ?? [] }));
}

/** Satu item belanja (untuk Sesuaikan Stok mode Riwayat dan pratinjau), atau null bila tidak ada. */
export function getShoppingItem(id: string): (ShoppingItem & { finishedAt: string | null; place: string | null; pending: boolean }) | null {
  const itemRow = getDb().getFirstSync<ItemRow & { finished_at: string | null; place: string | null; pending: number }>(
    `SELECT i.id, i.session_id, i.product_id, p.name, p.unit_type, i.target_qty, i.obtained_qty, i.obtained_is_manual, i.total_cost, i.cost_is_manual,
            i.last_price_snapshot, i.estimated_price, i.not_obtained,
            EXISTS (SELECT 1 FROM stock_adjustments a WHERE a.shopping_item_id = i.id AND a.status = 'VALID') AS in_stock,
            s.finished_at, s.place, (${PENDING_SQL}) AS pending
       FROM shopping_items i JOIN products p ON p.id = i.product_id JOIN shopping_sessions s ON s.id = i.session_id WHERE i.id = ?`,
    [id],
  );
  return itemRow ? { ...toItem(itemRow), finishedAt: itemRow.finished_at, place: itemRow.place, pending: itemRow.pending === 1 } : null;
}

/**
 * Belanja tertunda satu produk untuk Sesuaikan Stok (P-08 Dialog Input Data, P-11, Dialog Riwayat tertunda di Edit Produk,
 * Stok Tidak Cukup): dari sumber kebenaran yang sama dengan Riwayat Belanja. Item tanpa Total Biaya belum bisa dimasukkan
 * (Total Biaya wajib untuk Barang Masuk), jadi tidak ditawarkan; dilengkapi dulu di Riwayat Belanja.
 */
export function pendingPurchases(productId: string): PendingPurchase[] {
  return getDb()
    .getAllSync<{ id: string; finished_at: string; obtained_qty: number; total_cost: number; place: string | null }>(
      `SELECT i.id, s.finished_at, i.obtained_qty, i.total_cost, s.place FROM shopping_items i JOIN shopping_sessions s ON s.id = i.session_id
        WHERE i.product_id = ? AND i.total_cost IS NOT NULL AND ${PENDING_SQL} ORDER BY s.finished_at`,
      [productId],
    )
    .map((row) => ({ id: row.id, date: row.finished_at, qty: row.obtained_qty, totalCost: row.total_cost, place: row.place }));
}

/** Tempat produk dipakai di alur belanja, untuk syarat Hapus Produk (§1.7, Log Q-47 b); sumbernya `belanja-stok`. */
export const shoppingPlaces = (productId: string): ShoppingPlace[] => shoppingPlacesFor(productId);
export { shoppingGroupsFor, shoppingPlaceMap };

/** Ringkasan untuk Dashboard: banyak produk di Rencana (tile "n produk direncanakan", Log Q-77 d). */
export function planCount(): number {
  return getDb().getFirstSync<{ n: number }>('SELECT COUNT(*) AS n FROM shopping_plan_items WHERE archived_at IS NULL')?.n ?? 0;
}

/**
 * Angka tab Riwayat: barang belanja selesai yang didapat tetapi belum masuk stok (sama dengan menghitung `!inStock` di
 * `historySessions()`), dihitung database. Dulu seluruh riwayat belanja dibaca hanya untuk angka ini: dengan data setahun
 * (122 belanja, 4.121 barang) Rencana Belanja terbuka ±0,9 detik di HP (Log Q-439).
 */
export function pendingStockCount(): number {
  return (
    getDb().getFirstSync<{ n: number }>(
      `SELECT COUNT(*) AS n FROM shopping_items i JOIN shopping_sessions s ON s.id = i.session_id
        WHERE s.status = 'SELESAI' AND i.not_obtained = 0
          AND NOT EXISTS (SELECT 1 FROM stock_adjustments a WHERE a.shopping_item_id = i.id AND a.status = 'VALID')`,
    )?.n ?? 0
  );
}

/**
 * [Masukkan semua ke stok] (Log Q-219): semua item terpilih dimasukkan lewat `writeAdjustment` yang sama dengan Sesuaikan
 * Stok per produk (Barang Masuk, Uang Keluar per produk bertanggal selesai belanja), dalam SATU transaksi: bila satu item
 * gagal (sudah masuk stok di halaman lain, produk dihapus, biaya kosong), tidak ada yang tersimpan dan alasannya dijelaskan.
 */
export function stockAllFromHistory(itemIds: readonly string[]): BulkStockResult {
  if (!itemIds.length) return { ok: false, message: 'Pilih minimal satu produk.' };
  const db = getDb();
  let result: BulkStockResult = { ok: false, message: ITEM_GONE };
  try {
    db.withTransactionSync(() => {
      for (const id of itemIds) {
        const shoppingItem = getShoppingItem(id);
        // Dicek ulang di dalam transaksi: mencegah masuk dua kali bila sudah dimasukkan lewat halaman lain
        if (!shoppingItem || !shoppingItem.pending) throw new BulkStop(shoppingItem ? `${shoppingItem.name} sudah masuk stok sebelumnya. Daftar sudah diperbarui, periksa lagi.` : ITEM_GONE);
        if (shoppingItem.cost === null || shoppingItem.cost <= 0) throw new BulkStop(`Total Biaya ${shoppingItem.name} belum diisi. Isi dulu lewat [Edit] di Riwayat Belanja.`);
        if (!getProduct(shoppingItem.productId)) throw new BulkStop(`${shoppingItem.name} sudah dihapus dari Kelola Produk & Stok.`);
        const adjustResult = writeAdjustment(
          db,
          shoppingItem.productId,
          // Keterangan = tempat belanja kelompoknya (Log Q-262), sama dengan Sesuaikan Stok per produk
          { direction: 'tambah', qty: shoppingItem.got, reason: 'BARANG_MASUK', totalCost: shoppingItem.cost, note: shoppingItem.place ?? '' },
          { source: 'RIWAYAT_BELANJA', shoppingItemId: shoppingItem.id, purchaseDate: shoppingItem.finishedAt ?? undefined },
        );
        if (!adjustResult.ok) throw new BulkStop(`${shoppingItem.name} belum bisa dimasukkan ke stok. Coba lewat [Sesuaikan Stok] di barisnya.`);
      }
      result = { ok: true, count: itemIds.length };
    });
  } catch (error) {
    // Melempar di dalam withTransactionSync = ROLLBACK (tidak ada yang tersimpan); selain BulkStop diteruskan ke useSafeSave
    if (error instanceof BulkStop) return { ok: false, message: error.message };
    throw error;
  }
  return result;
}

class BulkStop extends Error {}
