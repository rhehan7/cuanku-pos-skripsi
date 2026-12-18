/**
 * Baca transaksi tersimpan (Layar Nota T-10, Riwayat & Detail Transaksi). Hanya membaca; angka sudah dikunci saat
 * disimpan (T-09), jadi nota dan laporan lama tidak berubah walau harga/pengaturan diganti.
 */
import { filterRange, numberKey, type HistoryFilter, type HistoryRow } from '@/domain/riwayat';
import { getDb, unitFromDb } from './database';
import type { SavedEdit, SavedItem, SavedPayment, SavedTransaction, TransactionSummary } from './transaksi-baca.shared';

export type { SavedEdit, SavedItem, SavedPayment, SavedTransaction, TransactionSummary } from './transaksi-baca.shared';

type TxRow = {
  id: string;
  number: string;
  created_at: string;
  customer_id: string | null;
  customer_name: string | null;
  status: SavedTransaction['status'];
  cancel_reason: string | null;
  payment_method: SavedTransaction['paymentMethod'];
  payment_status: SavedTransaction['paymentStatus'];
  subtotal: number;
  extra_discount: number;
  total_rounding: number;
  total: number;
  discount: number;
  cash_received: number | null;
  change_amount: number | null;
  mdr_fee: number;
  total_hpp: number;
  profit: number;
  rounding_mode: 'MATI' | 'ITEM' | 'TOTAL';
  rounding_direction: 'ATAS' | 'TERDEKAT';
  paid_off_at: string | null;
};

const ROUNDING = { MATI: 'mati', ITEM: 'item', TOTAL: 'total' } as const;
const DIRECTION = { ATAS: 'atas', TERDEKAT: 'terdekat' } as const;

/** Riwayat Edit Transaksi (migrasi 7); `changes` tersimpan sebagai JSON. */
function editsOf(id: string): SavedEdit[] {
  return getDb()
    .getAllSync<{ edited_at: string; total_before: number; total_after: number; changes: string }>(
      'SELECT edited_at, total_before, total_after, changes FROM transaction_edits WHERE transaction_id = ? ORDER BY edited_at, rowid',
      [id],
    )
    .map((edit) => ({ editedAt: new Date(edit.edited_at), totalBefore: edit.total_before, totalAfter: edit.total_after, changes: JSON.parse(edit.changes) as string[] }));
}

/** Satu transaksi lengkap dengan item (urut seperti di keranjang) dan pembayarannya; tidak ada → null. */
export function getTransaction(id: string): SavedTransaction | null {
  const db = getDb();
  // Nama pelanggan dari data pelanggan sekarang (juga yang sudah diarsip: transaksi lama tetap bernama)
  const row = db.getFirstSync<TxRow>(
    `SELECT t.*, c.name AS customer_name FROM transactions t LEFT JOIN customers c ON c.id = t.customer_id WHERE t.id = ?`,
    [id],
  );
  if (!row) return null;
  const items = db
    .getAllSync<{
      product_id: string;
      product_name: string;
      unit_type: string;
      qty: number;
      calc_method: string;
      is_custom_price: number;
      normal_price: number;
      calc_price: number;
      final_price: number;
      item_discount: number;
      rounding_diff: number;
      hpp: number;
    }>('SELECT * FROM transaction_items WHERE transaction_id = ? ORDER BY position', [id])
    .map<SavedItem>((item) => ({
      productId: item.product_id,
      productName: item.product_name,
      unit: unitFromDb(item.unit_type),
      qty: item.qty,
      calcMethod: item.calc_method === 'GROSIR_SEMUA' ? 'semua' : 'sisa',
      isCustomPrice: item.is_custom_price === 1,
      normalPrice: item.normal_price,
      calcPrice: item.calc_price,
      finalPrice: item.final_price,
      itemDiscount: item.item_discount,
      roundingDiff: item.rounding_diff,
      hpp: item.hpp,
    }));
  const payments = db
    .getAllSync<{ paid_at: string; amount: number; method: SavedPayment['method']; kind: SavedPayment['kind']; status: SavedPayment['status'] }>(
      'SELECT paid_at, amount, method, kind, status FROM debt_payments WHERE transaction_id = ? ORDER BY paid_at, created_at, rowid',
      [id],
    )
    .map<SavedPayment>((payment) => ({ paidAt: new Date(payment.paid_at), amount: payment.amount, method: payment.method, kind: payment.kind, status: payment.status }));
  return {
    id: row.id,
    number: row.number,
    createdAt: new Date(row.created_at),
    customer: row.customer_id ? { id: row.customer_id, name: row.customer_name ?? '' } : null,
    status: row.status,
    cancelReason: row.cancel_reason,
    paymentMethod: row.payment_method,
    paymentStatus: row.payment_status,
    subtotal: row.subtotal,
    extraDiscount: row.extra_discount,
    totalRounding: row.total_rounding,
    total: row.total,
    discount: row.discount,
    cashReceived: row.cash_received,
    changeAmount: row.change_amount,
    mdrFee: row.mdr_fee,
    totalHpp: row.total_hpp,
    profit: row.profit,
    items,
    payments,
    roundingMode: ROUNDING[row.rounding_mode],
    roundingDirection: DIRECTION[row.rounding_direction],
    paidOffAt: row.paid_off_at ? new Date(row.paid_off_at) : null,
    edits: editsOf(id),
  };
}

/** Kolom ringkasan transaksi untuk daftar (tanpa item dan pembayaran). */
type SummaryRow = Pick<TxRow, 'id' | 'number' | 'created_at' | 'customer_name' | 'total' | 'status' | 'payment_method' | 'payment_status'>;

const toSummary = (row: SummaryRow): TransactionSummary => ({
  id: row.id,
  number: row.number,
  createdAt: new Date(row.created_at),
  customerName: row.customer_name,
  total: row.total,
  status: row.status,
  paymentMethod: row.payment_method,
  paymentStatus: row.payment_status,
});

/** Riwayat Transaksi (§2.8): terbaru di atas, `limit` baris (daftar panjang dibaca bertahap). */
export function listTransactions(limit = 50, offset = 0): TransactionSummary[] {
  return getDb()
    .getAllSync<SummaryRow>(
      `SELECT t.id, t.number, t.created_at, c.name AS customer_name, t.total, t.status, t.payment_method, t.payment_status
         FROM transactions t LEFT JOIN customers c ON c.id = t.customer_id
        ORDER BY t.created_at DESC, t.number DESC LIMIT ? OFFSET ?`,
      [limit, offset],
    )
    .map(toSummary);
}

/**
 * Syarat SQL dari filter Riwayat (§2.8), dengan aturan yang sama dengan `matchesFilter` (versi web). Waktu disimpan ISO
 * UTC, jadi batas hari jam HP diubah ke ISO dulu (urutan teks ISO = urutan waktu). Cari: nomor atau nama pelanggan.
 */
function historyWhere(historyFilter: HistoryFilter, now: Date): { sql: string; params: (string | number)[] } {
  const { from, to } = filterRange(historyFilter, now);
  const parts = ['t.created_at >= ?', 't.created_at < ?'];
  const params: (string | number)[] = [from.toISOString(), to.toISOString()];
  if (historyFilter.status) {
    parts.push('t.status = ?');
    params.push(historyFilter.status);
  }
  if (historyFilter.method) {
    parts.push('t.payment_method = ?');
    params.push(historyFilter.method);
  }
  if (historyFilter.payment) {
    parts.push('t.payment_status = ?');
    params.push(historyFilter.payment);
  }
  const searchText = historyFilter.query.trim();
  if (searchText) {
    // Nomor: dibandingkan dalam bentuk baku (huruf besar, tanpa "-"), sama dengan `numberKey` (Q-156). Nama: huruf
    // kecil keduanya (LOWER di SQLite hanya untuk huruf latin, cukup untuk nama pelanggan). % dan _ di-escape.
    const esc = (text: string) => text.replace(/[\\%_]/g, (character) => `\\${character}`);
    const key = numberKey(searchText);
    const byName = "LOWER(c.name) LIKE ? ESCAPE '\\'";
    if (key) {
      parts.push(`(REPLACE(REPLACE(UPPER(t.number), '-', ''), ' ', '') LIKE ? OR ${byName})`);
      params.push(`%${key}%`, `%${esc(searchText.toLowerCase())}%`);
    } else {
      parts.push(byName);
      params.push(`%${esc(searchText.toLowerCase())}%`);
    }
  }
  return { sql: parts.join(' AND '), params };
}

/**
 * Riwayat Transaksi dengan filter: terbaru di atas, `limit` baris. `after` = baris terakhir yang sudah tampil: dibaca baris
 * sesudahnya saja (keyset, Log Q-439), bukan OFFSET: SQLite langsung melompat lewat indeks `transactions_created` tanpa
 * melewati baris yang sudah dibaca, dan transaksi baru yang masuk saat daftar digulir tidak menggeser halaman (tidak ada
 * baris ganda/terlewat). `created_at` selalu ditulis `toISOString()`, jadi `createdAt.toISOString()` sama persis.
 */
export function searchTransactions(historyFilter: HistoryFilter, now: Date, limit: number, after?: HistoryRow): HistoryRow[] {
  const where = historyWhere(historyFilter, now);
  if (after) {
    // Urutan sama dengan ORDER BY (waktu, nomor) menurun: baris "sesudah" = pasangan (waktu, nomor) lebih kecil
    where.sql += ' AND (t.created_at, t.number) < (?, ?)';
    where.params.push(after.createdAt.toISOString(), after.number);
  }
  return getDb()
    .getAllSync<SummaryRow>(
      `SELECT t.id, t.number, t.created_at, c.name AS customer_name, t.total, t.status, t.payment_method, t.payment_status
         FROM transactions t LEFT JOIN customers c ON c.id = t.customer_id
        WHERE ${where.sql} ORDER BY t.created_at DESC, t.number DESC LIMIT ?`,
      [...where.params, limit],
    )
    .map(toSummary);
}

/** Ringkasan filter yang sama: banyak transaksi sah + jumlah Total-nya, dan banyak yang dibatalkan. */
export function historySummary(historyFilter: HistoryFilter, now: Date): { valid: number; total: number; cancelled: number } {
  const where = historyWhere(historyFilter, now);
  const row = getDb().getFirstSync<{ valid: number; total: number | null; cancelled: number }>(
    `SELECT SUM(t.status = 'VALID') AS valid, SUM(CASE WHEN t.status = 'VALID' THEN t.total ELSE 0 END) AS total,
            SUM(t.status = 'DIBATALKAN') AS cancelled
       FROM transactions t LEFT JOIN customers c ON c.id = t.customer_id WHERE ${where.sql}`,
    where.params,
  );
  return { valid: row?.valid ?? 0, total: row?.total ?? 0, cancelled: row?.cancelled ?? 0 };
}
