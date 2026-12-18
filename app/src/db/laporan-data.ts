/**
 * Bacaan data untuk Laporan (Fitur 3): transaksi dan pembayaran hutang dalam bentuk yang dipakai rumus Arus Kas & Piutang
 * (`domain/arus-kas.ts`). Hanya membaca; angka yang tersimpan dipakai apa adanya. Riwayat sebelum periode dijumlahkan
 * database; hanya transaksi yang menyentuh periode dan hutang yang masih bersisa yang dibaca baris per baris (Log Q-439).
 */
import type { Account, CashIn, CashPayment, CashTransaction } from '@/domain/arus-kas';
import type { PurchaseRow } from '@/domain/arus-kas-keluar';
import type { AdjustmentRow } from '@/domain/laba-rugi';
import type { SalesTotals } from '@/domain/laporan';
import type { ReportSource } from '@/domain/laporan-halaman';
import type { AdjustmentDetail, DebtPaymentLine, QrisFeeLine } from './laporan-data.shared';
import { cashEntriesBetween } from './catatan-kas';
import { getDb, unitFromDb } from './database';
import { measure } from '@/build/ukur';
import { purchaseCancelAdjustments } from './pembelian';
export type { AdjustmentDetail, DebtPaymentLine, QrisFeeLine } from './laporan-data.shared';

const toCashTx = (row: { id: string; created_at: string; status: CashTransaction['status']; payment_method: CashTransaction['paymentMethod']; total: number; mdr_fee: number }): CashTransaction => ({
  id: row.id,
  createdAt: new Date(row.created_at),
  status: row.status,
  paymentMethod: row.payment_method,
  total: row.total,
  mdrFee: row.mdr_fee,
});
const toCashPayment = (row: { transaction_id: string; paid_at: string; amount: number; method: CashPayment['method']; mdr_fee: number; kind: CashPayment['kind']; status: CashPayment['status'] }): CashPayment => ({
  transactionId: row.transaction_id,
  paidAt: new Date(row.paid_at),
  amount: row.amount,
  method: row.method,
  mdrFee: row.mdr_fee,
  kind: row.kind,
  status: row.status,
});

const CASH_COLUMNS = 'id, created_at, status, payment_method, total, mdr_fee';
type InKind = 'JUAL' | 'DP' | 'CICILAN';

/** Uang Masuk kosong. */
const emptyCashIn = (): CashIn => ({ sales: { TUNAI: 0, QRIS: 0 }, downPayments: { TUNAI: 0, QRIS: 0 }, debtPayments: { TUNAI: 0, QRIS: 0 }, mdr: 0 });

/** Tambahkan satu jumlah ke Uang Masuk dengan aturan `cashIn`: DP ke Penjualan (dan Uang muka), cicilan ke Pembayaran hutang. */
function addCashIn(target: CashIn, kind: InKind, method: Account, amount: number, mdr: number) {
  if (kind === 'CICILAN') target.debtPayments[method] += amount;
  else target.sales[method] += amount;
  if (kind === 'DP') target.downPayments[method] += amount;
  target.mdr += mdr;
}

/** Uang Masuk [start, end) langsung dari tabel transaksi & pembayaran (untuk potongan jam di tepi rentang). */
function addCashInFromTables(target: CashIn, start: string, end: string) {
  const db = getDb();
  for (const row of db.getAllSync<{ method: Account; amount: number; mdr: number }>(
    `SELECT payment_method AS method, SUM(total) AS amount, SUM(mdr_fee) AS mdr FROM transactions
      WHERE status = 'VALID' AND payment_method <> 'HUTANG' AND created_at >= ? AND created_at < ? GROUP BY payment_method`,
    [start, end],
  )) {
    addCashIn(target, 'JUAL', row.method, row.amount, row.mdr);
  }
  for (const row of db.getAllSync<{ kind: 'DP' | 'CICILAN'; method: Account; amount: number; mdr: number }>(
    `SELECT p.kind, p.method, SUM(p.amount) AS amount, SUM(p.mdr_fee) AS mdr FROM debt_payments p JOIN transactions t ON t.id = p.transaction_id
      WHERE p.status = 'VALID' AND t.status = 'VALID' AND p.paid_at >= ? AND p.paid_at < ? GROUP BY p.kind, p.method`,
    [start, end],
  )) {
    addCashIn(target, row.kind, row.method, row.amount, row.mdr);
  }
}

/** Awal jam berikutnya bila `iso` tidak tepat di awal jam ("YYYY-MM-DDTHH" UTC). */
const ceilHour = (iso: string) => (iso.endsWith(':00:00.000Z') ? iso.slice(0, 13) : new Date(Math.ceil(Date.parse(iso) / 3_600_000) * 3_600_000).toISOString().slice(0, 13));

/**
 * Uang Masuk penjualan & pembayaran hutang di [start, end) (`start` kosong = sejak awal), dengan aturan yang sama persis
 * dengan `domain/arus-kas.ts` `cashIn` (transaksi sah Tunai/QRIS + MDR; pembayaran sah milik transaksi sah: DP ke Penjualan,
 * cicilan ke Pembayaran hutang, + MDR). Jam-jam utuh dari ringkasan per jam `cash_in_hourly` (migrasi 19, beberapa ribu
 * baris walau bertahun-tahun); potongan jam di tepi rentang (periode Laporan selalu tengah malam, jadi biasanya tidak ada)
 * dari tabel asal. Waktu dibandingkan sebagai teks ISO UTC (urutannya sama dengan waktu).
 */
function cashInBetween(start: string, end: string): CashIn {
  const result = emptyCashIn();
  const firstHour = start ? ceilHour(start) : '';
  const lastHour = end.slice(0, 13);
  if (start && firstHour > lastHour) {
    // Rentang di dalam satu jam
    addCashInFromTables(result, start, end);
    return result;
  }
  for (const row of getDb().getAllSync<{ kind: InKind; method: Account; amount: number; mdr: number }>(
    'SELECT kind, method, SUM(amount) AS amount, SUM(mdr) AS mdr FROM cash_in_hourly WHERE hour >= ? AND hour < ? GROUP BY kind, method',
    [firstHour, lastHour],
  )) {
    addCashIn(result, row.kind, row.method, row.amount, row.mdr);
  }
  if (start && firstHour !== start.slice(0, 13)) addCashInFromTables(result, start, `${firstHour}:00:00.000Z`);
  if (!end.endsWith(':00:00.000Z')) addCashInFromTables(result, `${lastHour}:00:00.000Z`, end);
  return result;
}

/**
 * Data Arus Kas & Piutang periode [from, to) tanpa membaca transaksi baris per baris kecuali hutang (Log Q-439: dulu
 * Laporan setahun membaca 45.000 transaksi, ±8 detik di HP):
 * - `openingIn` / `periodIn`: Uang Masuk sebelum / di periode (`cashInBetween`);
 * - `transactions` + `payments`: hanya transaksi hutang sah yang pada akhir periode mungkin masih bersisa (belum lunas, lunas di/sesudah
 *   akhir periode, atau data lama tanpa tanggal lunas) beserta pembayarannya sebelum akhir periode, untuk Piutang. Lebih
 *   banyak dari perlu tidak apa-apa: rumus Piutang menyaring sendiri.
 */
export function cashData(from: Date, to: Date): { transactions: CashTransaction[]; payments: CashPayment[]; openingIn: CashIn; periodIn: CashIn } {
  const db = getDb();
  const start = from.toISOString();
  const until = to.toISOString();
  // Bagian-bagian digabung UNION (bukan satu WHERE … OR …) supaya masing-masing memakai indeks (migrasi 18)
  const owed = `SELECT ${CASH_COLUMNS} FROM transactions WHERE payment_status = 'BELUM_LUNAS' AND payment_method = 'HUTANG' AND status = 'VALID' AND created_at < ?
       UNION SELECT ${CASH_COLUMNS} FROM transactions WHERE payment_method = 'HUTANG' AND paid_off_at >= ? AND status = 'VALID' AND created_at < ?
       UNION SELECT ${CASH_COLUMNS} FROM transactions WHERE payment_method = 'HUTANG' AND paid_off_at IS NULL AND status = 'VALID' AND created_at < ?`;
  const owedParams = [until, until, until, until];
  const debtTransactions = measure('laporan: hutang untuk piutang', () =>
    db
      .getAllSync<{ id: string; created_at: string; status: CashTransaction['status']; payment_method: CashTransaction['paymentMethod']; total: number; mdr_fee: number }>(owed, owedParams)
      .map(toCashTx),
  );
  const payments = measure('laporan: pembayaran hutang', () =>
    db
      .getAllSync<{ transaction_id: string; paid_at: string; amount: number; method: CashPayment['method']; mdr_fee: number; kind: CashPayment['kind']; status: CashPayment['status'] }>(
        `SELECT transaction_id, paid_at, amount, method, mdr_fee, kind, status FROM debt_payments
          WHERE paid_at < ? AND transaction_id IN (SELECT id FROM (${owed}))`,
        [until, ...owedParams],
      )
      .map(toCashPayment),
  );
  const openingIn = measure('laporan: uang masuk sebelum periode', () => cashInBetween('', start));
  const periodIn = measure('laporan: uang masuk periode', () => cashInBetween(start, until));
  return { transactions: debtTransactions, payments, openingIn, periodIn };
}

/**
 * Barang Masuk yang uangnya keluar sebelum `end` (Uang Keluar → Pembelian Barang, §3.5; `domain/arus-kas-keluar.ts`).
 * Nama produk dari data produk sekarang, termasuk yang sudah diarsip (pembelian lama tetap bernama).
 */
export function purchaseData(end: Date, from = new Date(0)): PurchaseRow[] {
  return getDb()
    .getAllSync<{ product_name: string; reason: string; source: PurchaseRow['source']; status: PurchaseRow['status']; total_cost: number | null; cash_out_date: string; cash_account: PurchaseRow['account'] }>(
      `SELECT p.name AS product_name, a.reason, a.source, a.status, a.total_cost, a.cash_out_date, a.cash_account
         FROM stock_adjustments a JOIN products p ON p.id = a.product_id
        WHERE a.reason = 'BARANG_MASUK' AND a.cash_out_date IS NOT NULL AND a.cash_out_date >= ? AND a.cash_out_date < ?`,
      [from.toISOString(), end.toISOString()],
    )
    .map((row) => ({ productName: row.product_name, reason: row.reason, source: row.source, status: row.status, totalCost: row.total_cost, cashOutAt: new Date(row.cash_out_date), account: row.cash_account }));
}

/**
 * Catatan kas & Pembelian Barang SEBELUM `from`, dijumlahkan database dengan aturan yang sama persis dengan
 * `domain/catatan-kas.ts` `cashEntrySums` (catatan sah: Pemasukan → masuk akunnya, Pengeluaran → keluar akunnya, Pindah
 * Uang → keluar akun asal dan masuk akun tujuan) dan `domain/arus-kas-keluar.ts` `purchaseOut` (Barang Masuk sah dengan
 * Total Biaya, per akun bayar). Untuk Saldo Awal Arus Kas tanpa membaca seluruh riwayat (Log Q-439).
 */
function openingOut(from: Date): { openingEntries: { in: Record<Account, number>; out: Record<Account, number> }; openingPurchases: Record<Account, number> } {
  const db = getDb();
  const start = from.toISOString();
  const openingEntries = { in: { TUNAI: 0, QRIS: 0 }, out: { TUNAI: 0, QRIS: 0 } };
  for (const row of db.getAllSync<{ kind: 'PENGELUARAN' | 'PEMASUKAN' | 'PINDAH'; account: Account; to_account: Account | null; amount: number }>(
    "SELECT kind, account, to_account, SUM(amount) AS amount FROM cash_entries WHERE status = 'VALID' AND entry_date < ? GROUP BY kind, account, to_account",
    [start],
  )) {
    if (row.kind === 'PINDAH') {
      openingEntries.out[row.account] += row.amount;
      openingEntries.in[row.to_account ?? (row.account === 'TUNAI' ? 'QRIS' : 'TUNAI')] += row.amount;
    } else {
      openingEntries[row.kind === 'PEMASUKAN' ? 'in' : 'out'][row.account] += row.amount;
    }
  }
  const openingPurchases = { TUNAI: 0, QRIS: 0 };
  for (const row of db.getAllSync<{ account: Account; amount: number }>(
    `SELECT cash_account AS account, SUM(total_cost) AS amount FROM stock_adjustments
      WHERE status = 'VALID' AND reason = 'BARANG_MASUK' AND total_cost IS NOT NULL AND cash_out_date IS NOT NULL AND cash_out_date < ?
      GROUP BY cash_account`,
    [start],
  )) {
    openingPurchases[row.account] += row.amount;
  }
  return { openingEntries, openingPurchases };
}

/**
 * Penjualan periode [from, to) yang sudah dijumlahkan database per tanggal dan per produk (`domain/laporan.ts`
 * `SalesTotals`, Log Q-439: dulu semua transaksi + item periode dibaca ke memori, Laporan setahun ±8 detik di HP). Angka
 * tersimpan apa adanya (Penjualan = Total, Diskon, HPP per item), hanya transaksi Valid (§3.0).
 *
 * Tanggal = tanggal di zona waktu HP (Log Q-92 f): `created_at` (UTC) digeser selisih zona waktu HP saat awal periode
 * (Indonesia tanpa musim panas, jadi selisihnya tetap). Nama produk = nama pada penjualan terakhir di periode (kolom
 * `product_name` dari baris dengan waktu terakhir, aturan MAX() SQLite).
 */
export function salesData(from: Date, to: Date): SalesTotals {
  const db = getDb();
  const range = [from.toISOString(), to.toISOString()];
  const shift = `${-from.getTimezoneOffset()} minutes`;
  // HPP per hari dari `total_hpp` transaksi (= Σ HPP itemnya, dijamin rumus simpan & edit transaksi), tanpa menggabungkan
  // 110.000 item setahun (Log Q-439)
  const days = db.getAllSync<{ date: string; sales: number; count: number; discount: number; hpp: number }>(
    `SELECT date(created_at, ?) AS date, SUM(total) AS sales, COUNT(*) AS count, SUM(discount) AS discount, SUM(total_hpp) AS hpp FROM transactions
      WHERE status = 'VALID' AND created_at >= ? AND created_at < ? GROUP BY 1`,
    [shift, ...range],
  );
  const products = db
    .getAllSync<{ product_id: string; name: string; unit_type: string; qty: number; sales: number; hpp: number; last_at: string }>(
      `SELECT i.product_id, i.product_name AS name, i.unit_type, SUM(i.qty) AS qty, SUM(i.final_price) AS sales, SUM(i.hpp) AS hpp, MAX(t.created_at) AS last_at
         FROM transaction_items i JOIN transactions t ON t.id = i.transaction_id
        WHERE t.status = 'VALID' AND t.created_at >= ? AND t.created_at < ? GROUP BY i.product_id`,
      range,
    )
    .map((row) => ({ productId: row.product_id, name: row.name, unit: unitFromDb(row.unit_type), qty: row.qty, sales: row.sales, hpp: row.hpp }));
  return { days, products };
}

/** Riwayat Sesuaikan Stok periode [from, to) untuk Penyesuaian Persediaan Laba Rugi (`domain/laba-rugi.ts`, mili-rupiah). */
export function adjustmentData(from: Date, to: Date): AdjustmentRow[] {
  return getDb()
    .getAllSync<{ reason: AdjustmentRow['reason']; status: AdjustmentRow['status']; value_before: number; value_after: number }>(
      'SELECT reason, status, value_before, value_after FROM stock_adjustments WHERE created_at >= ? AND created_at < ?',
      [from.toISOString(), to.toISOString()],
    )
    .map((row) => ({ reason: row.reason, status: row.status, valueBefore: row.value_before, valueAfter: row.value_after }));
}

/**
 * Semua data sumber halaman Laporan untuk periode [from, to) (`domain/laporan-halaman.ts`). Arus Kas membaca data sejak
 * awal sampai akhir periode (Saldo Awal, Piutang); bagian lain hanya periode itu. Bacaan SQLite di HP cepat dan sinkron.
 */
export function reportSource(from: Date, to: Date): ReportSource {
  const { transactions, payments, openingIn, periodIn } = measure('laporan: arus kas (cashData)', () => cashData(from, to));
  // Penyesuaian Persediaan = riwayat Sesuaikan Stok + selisih Batalkan Pencatatan Barang Masuk (Q-94 B)
  return {
    sales: measure('laporan: penjualan periode', () => salesData(from, to)),
    transactions,
    payments,
    openingIn,
    periodIn,
    // Belanja & catatan kas: hanya periode ini; yang sebelumnya dijumlahkan database (Log Q-439)
    ...measure('laporan: saldo awal belanja & kas', () => openingOut(from)),
    purchases: measure('laporan: belanja periode', () => purchaseData(to, from)),
    entries: measure('laporan: catatan kas periode', () => cashEntriesBetween(from, to)),
    adjustments: [...adjustmentData(from, to), ...purchaseCancelAdjustments(from, to)],
  };
}

/**
 * Rincian Penyesuaian (L-04, §3.4: "inilah jejak penyesuaian stok"): riwayat Sesuaikan Stok periode [from, to) selain
 * Stok Awal & Barang Masuk, dengan nama produk, jumlah, dan keterangan; terbaru di atas. Yang dibatalkan ikut (redup).
 */
export function adjustmentDetails(from: Date, to: Date): AdjustmentDetail[] {
  return [...stockAdjustmentDetails(from, to), ...cancelDetails(from, to)].sort((a, b) => b.at.getTime() - a.at.getTime());
}

function stockAdjustmentDetails(from: Date, to: Date): AdjustmentDetail[] {
  return getDb()
    .getAllSync<{ reason: AdjustmentDetail['reason']; status: AdjustmentDetail['status']; value_before: number; value_after: number; name: string; unit_type: string; qty: number; direction: 'ADD' | 'SUB'; note: string | null; created_at: string }>(
      `SELECT a.reason, a.status, a.value_before, a.value_after, p.name, p.unit_type, a.qty, a.direction, a.note, a.created_at
         FROM stock_adjustments a JOIN products p ON p.id = a.product_id
        WHERE a.created_at >= ? AND a.created_at < ? AND a.reason NOT IN ('STOK_AWAL', 'BARANG_MASUK') ORDER BY a.created_at DESC`,
      [from.toISOString(), to.toISOString()],
    )
    .map((row) => ({
      reason: row.reason,
      status: row.status,
      valueBefore: row.value_before,
      valueAfter: row.value_after,
      productName: row.name,
      unit: unitFromDb(row.unit_type),
      qty: row.qty,
      direction: row.direction,
      note: row.note ?? '',
      at: new Date(row.created_at),
    }));
}

/** Selisih pembatalan Barang Masuk yang tidak 0, sebagai baris Rincian Penyesuaian. */
function cancelDetails(from: Date, to: Date): AdjustmentDetail[] {
  return purchaseCancelAdjustments(from, to)
    .filter((cancellation) => cancellation.valueBefore !== cancellation.valueAfter)
    .map((cancellation) => ({ ...cancellation, direction: 'SUB' as const, note: '' }));
}

/**
 * Tahun data pertama di HP (transaksi, riwayat stok, catatan kas), untuk daftar tahun di kalender Pilih Periode:
 * tahun sebelum itu tidak berisi apa pun, jadi tidak ditampilkan. Belum ada data → tahun ini.
 */
export function earliestDataYear(now = new Date()): number {
  const row = getDb().getFirstSync<{ d: string | null }>(
    `SELECT MIN(d) AS d FROM (SELECT MIN(created_at) AS d FROM transactions UNION ALL SELECT MIN(created_at) FROM stock_adjustments
       UNION ALL SELECT MIN(entry_date) FROM cash_entries)`,
  );
  const year = row?.d ? new Date(row.d).getFullYear() : now.getFullYear();
  return Math.min(year, now.getFullYear());
}

/**
 * Pembayaran hutang periode [from, to) lewat `method`, jenis `kind` (DP = uang muka, CICILAN = pembayaran hutang),
 * terbaru di atas. Syaratnya sama dengan Uang Masuk (`cashIn`): pembayaran sah dan transaksinya tidak dibatalkan, jadi
 * jumlah daftar = baris di Rincian Uang Masuk.
 */
export function debtPaymentLines(from: Date, to: Date, method: 'TUNAI' | 'QRIS', kind: 'DP' | 'CICILAN'): DebtPaymentLine[] {
  return getDb()
    .getAllSync<{ id: string; transaction_id: string; number: string; customer_name: string | null; paid_at: string; amount: number; installment: number; paid_until: number; total: number; mdr_fee: number }>(
      // installment: banyak cicilan sah transaksi itu sampai pembayaran ini ("Cicilan ke-2"); paid_until: jumlah semua bayar sah
      // (uang muka + cicilan) sampai pembayaran ini, untuk tanda Lunas. Waktu sama diurutkan dengan id supaya pasti
      `SELECT p.id, p.transaction_id, t.number, c.name AS customer_name, p.paid_at, p.amount, p.mdr_fee, t.total,
              (SELECT COUNT(*) FROM debt_payments q WHERE q.transaction_id = p.transaction_id AND q.status = 'VALID' AND q.kind = 'CICILAN'
                 AND (q.paid_at < p.paid_at OR (q.paid_at = p.paid_at AND q.id <= p.id))) AS installment,
              (SELECT SUM(q.amount) FROM debt_payments q WHERE q.transaction_id = p.transaction_id AND q.status = 'VALID'
                 AND (q.paid_at < p.paid_at OR (q.paid_at = p.paid_at AND q.id <= p.id))) AS paid_until
         FROM debt_payments p JOIN transactions t ON t.id = p.transaction_id LEFT JOIN customers c ON c.id = t.customer_id
        WHERE p.status = 'VALID' AND t.status = 'VALID' AND p.method = ? AND p.kind = ? AND p.paid_at >= ? AND p.paid_at < ?
        ORDER BY p.paid_at DESC`,
      [method, kind, from.toISOString(), to.toISOString()],
    )
    .map((row) => ({
      id: row.id,
      transactionId: row.transaction_id,
      number: row.number,
      customerName: row.customer_name,
      paidAt: new Date(row.paid_at),
      amount: row.amount,
      installment: kind === 'CICILAN' ? row.installment : null,
      isPayoff: row.paid_until >= row.total,
      fee: row.mdr_fee,
    }));
}

/**
 * Setiap pembayaran QRIS periode [from, to) dengan biaya MDR-nya (Log Q-231), terbaru di atas: transaksi QRIS sah pada
 * tanggal transaksi + uang muka & cicilan hutang lewat QRIS (`debtPaymentLines`). Syaratnya sama dengan `cashIn().mdr`.
 */
export function qrisFeeLines(from: Date, to: Date): QrisFeeLine[] {
  const sales = getDb()
    .getAllSync<{ id: string; number: string; customer_name: string | null; created_at: string; total: number; mdr_fee: number }>(
      `SELECT t.id, t.number, c.name AS customer_name, t.created_at, t.total, t.mdr_fee
         FROM transactions t LEFT JOIN customers c ON c.id = t.customer_id
        WHERE t.status = 'VALID' AND t.payment_method = 'QRIS' AND t.created_at >= ? AND t.created_at < ?`,
      [from.toISOString(), to.toISOString()],
    )
    .map((row) => ({ id: row.id, transactionId: row.id, number: row.number, customerName: row.customer_name, paidAt: new Date(row.created_at), amount: row.total, installment: null, isPayoff: false, fee: row.mdr_fee, isSale: true }));
  const payments = [...debtPaymentLines(from, to, 'QRIS', 'DP'), ...debtPaymentLines(from, to, 'QRIS', 'CICILAN')].map((payment) => ({ ...payment, isSale: false }));
  return [...sales, ...payments].sort((a, b) => b.paidAt.getTime() - a.paidAt.getTime());
}
