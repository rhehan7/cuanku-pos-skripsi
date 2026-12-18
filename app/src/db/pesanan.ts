/**
 * Pesanan lewat WhatsApp (pemilik 19/11/2026, Log Q-285, Q-294) di SQLite HP, tabel `orders` (migrasi 15). Pesanan yang
 * dibayar / dibatalkan tidak dihapus, hanya berganti status (siap sinkronisasi). Pesanan pratinjau lama (prefs
 * `pratinjau.pesanan`) dipindahkan sekali ke tabel saat pertama dibaca.
 */
import { getDb, stamp } from './database';
import { getPref, removePref } from './prefs';
import type { Order } from '@/domain/pesanan';

interface Row {
  id: string;
  number: string;
  customer_id: string;
  customer_name: string;
  items_json: string;
  lines_json: string;
  extra_discount: number;
  total: number;
  created_at: string;
  updated_at: string;
}

const COLUMNS = 'id, number, customer_id, customer_name, items_json, lines_json, extra_discount, total, created_at, updated_at';

const toOrder = (row: Row): Order => ({
  id: row.id,
  number: row.number,
  customerId: row.customer_id,
  customerName: row.customer_name,
  items: JSON.parse(row.items_json),
  lines: JSON.parse(row.lines_json),
  extraDiscount: row.extra_discount || undefined,
  total: row.total,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

// Pindahan sekali dari penyimpanan pratinjau (19/11/2026): pesanan yang dibuat pemilik saat mencoba pratinjau tetap ada
let imported = false;
function importPreviewOrders(): void {
  if (imported) return;
  imported = true;
  const raw = getPref('pratinjau.pesanan');
  if (!raw) return;
  let list: Order[] = [];
  try {
    list = JSON.parse(raw) as Order[];
  } catch {
    list = [];
  }
  const db = getDb();
  db.withTransactionSync(() => {
    for (const order of Array.isArray(list) ? list : []) {
      // Pelanggan yang sudah tidak ada dilewati (rujukan antartabel harus sah)
      if (!db.getFirstSync('SELECT 1 FROM customers WHERE id = ?', [order.customerId])) continue;
      insertOrUpdate(order);
    }
  });
  removePref('pratinjau.pesanan');
}

function insertOrUpdate(orderToSave: Order): void {
  const { now, deviceId } = stamp();
  getDb().runSync(
    `INSERT INTO orders (id, number, customer_id, customer_name, items_json, lines_json, extra_discount, total, status, created_at, updated_at, device_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'MENUNGGU', ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET customer_id = excluded.customer_id, customer_name = excluded.customer_name, items_json = excluded.items_json,
       lines_json = excluded.lines_json, extra_discount = excluded.extra_discount, total = excluded.total,
       updated_at = excluded.updated_at, device_id = excluded.device_id
     WHERE orders.status = 'MENUNGGU'`,
    [orderToSave.id, orderToSave.number, orderToSave.customerId, orderToSave.customerName, JSON.stringify(orderToSave.items), JSON.stringify(orderToSave.lines), orderToSave.extraDiscount ?? 0, orderToSave.total, orderToSave.createdAt, now, deviceId],
  );
}

/** Pesanan yang belum dibayar, terbaru di atas. */
export function listOrders(): Order[] {
  importPreviewOrders();
  return getDb().getAllSync<Row>(`SELECT ${COLUMNS} FROM orders WHERE status = 'MENUNGGU' ORDER BY created_at DESC`).map(toOrder);
}

/** Pesanan yang belum dibayar, atau null (sudah dibayar / dibatalkan / tidak ada). */
export function getOrder(id: string): Order | null {
  importPreviewOrders();
  const row = getDb().getFirstSync<Row>(`SELECT ${COLUMNS} FROM orders WHERE id = ? AND status = 'MENUNGGU'`, [id]);
  return row ? toOrder(row) : null;
}

/** Jumlah pesanan yang belum dibayar (tile Dashboard). */
export function countOpenOrders(): number {
  importPreviewOrders();
  return getDb().getFirstSync<{ n: number }>(`SELECT COUNT(*) AS n FROM orders WHERE status = 'MENUNGGU'`)?.n ?? 0;
}

/** Nomor pesanan yang sudah dipakai dengan awalan ini (semua status), untuk nomor berikutnya hari itu. */
export function orderNumbersWithPrefix(prefix: string): string[] {
  return getDb()
    .getAllSync<{ number: string }>('SELECT number FROM orders WHERE number LIKE ?', [`${prefix}%`])
    .map((row) => row.number);
}

/** Simpan pesanan baru atau perubahan pesanan yang belum dibayar (nomor dan waktu dibuat tetap). */
export function saveOrder(order: Order): void {
  insertOrUpdate(order);
}

/** Batalkan pesanan: status DIBATALKAN (tidak dihapus). Stok tidak berubah karena belum pernah berkurang. */
export function cancelOrder(id: string): void {
  const { now, deviceId } = stamp();
  getDb().runSync(`UPDATE orders SET status = 'DIBATALKAN', updated_at = ?, device_id = ? WHERE id = ? AND status = 'MENUNGGU'`, [now, deviceId, id]);
}

/**
 * Pesanan dibayar oleh transaksi `transactionId`. Dipanggil di DALAM transaksi database simpan penjualan (recordSale),
 * supaya penjualan tersimpan dan pesanan tertandai dibayar bersamaan (atomic): tidak mungkin terbayar dua kali.
 */
export function markOrderPaid(id: string, transactionId: string): void {
  const { now, deviceId } = stamp();
  getDb().runSync(
    `UPDATE orders SET status = 'DIBAYAR', transaction_id = ?, updated_at = ?, device_id = ? WHERE id = ? AND status = 'MENUNGGU'`,
    [transactionId, now, deviceId, id],
  );
}
