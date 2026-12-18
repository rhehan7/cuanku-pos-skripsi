/**
 * Metrik Loyalitas per pelanggan per periode (Fitur 5 §5.1, §5.5, §5.7). Murni tanpa UI/database. Loyalitas membaca
 * transaksi yang sama dengan Laporan (tidak menyimpan salinan angka) dan tidak memberi peringkat/lencana (§5.0).
 */
import { monthTitle } from './kalender';
import { dayKey } from './laporan-halaman';
import { nameComparer } from './produk';

/** Data transaksi yang dibutuhkan Loyalitas. */
export interface LoyaltyTx {
  id: string;
  number: string;
  customerId: string | null;
  createdAt: Date;
  status: 'VALID' | 'DIBATALKAN';
  paymentMethod: 'TUNAI' | 'QRIS' | 'HUTANG';
  paymentStatus: 'LUNAS' | 'BELUM_LUNAS';
  paidOffAt: Date | null;
  total: number;
  /** Keuntungan transaksi = Penjualan − HPP (tidak dikurangi MDR). */
  profit: number;
}

/**
 * Aturan hitung (pemilik 17/11/2026, Log Q-232; diubah 27/11/2026, Log Q-374): setiap transaksi sah dihitung pada **tanggal
 * transaksinya**, termasuk hutang yang belum lunas (pembeliannya memang terjadi), untuk Pembelian dan Jumlah Transaksi.
 * "Keuntungan diterima" hanya dari transaksi yang uangnya sudah diterima (bukan hutang, atau hutang yang sudah lunas penuh),
 * di periode saat uangnya diterima. Keuntungan hutang yang belum lunas (`pendingProfit`) = **keadaan hari ini**, sama
 * seperti Sisa hutang: semua hutang pelanggan yang belum lunas dari periode mana pun, terbawa terus sampai lunas.
 * Laporan tetap mengakui laba saat transaksi (dasar akrual, SAK EMKM); Loyalitas memakai uang yang diterima karena hadiah
 * dipilih dari keuntungan yang benar-benar masuk.
 */
export const isProfitReceived = (tx: Pick<LoyaltyTx, 'paymentMethod' | 'paymentStatus'>) => tx.paymentMethod !== 'HUTANG' || tx.paymentStatus === 'LUNAS';

/** Periode sebagai tanggal-hari "YYYY-MM-DD" (lihat loyalitas-periode.ts), keduanya termasuk. */
export interface PeriodRange {
  start: string;
  end: string;
}

/**
 * Di mana keuntungan satu transaksi sah dihitung terhadap periode `p` (Log Q-247 B: keuntungan masuk periode saat uangnya
 * diterima; Pembelian & Transaksi tetap periode tanggal transaksi; Log Q-374: hutang belum lunas = keadaan hari ini):
 * - `received`: dibuat di periode ini dan uangnya diterima di periode ini (bukan hutang, atau hutang lunas di periode ini);
 * - `pending`: hutang dibuat di periode ini, belum lunas;
 * - `pendingOutside`: hutang dibuat di luar periode ini (sebelum atau sesudahnya), belum lunas. Tetap ikut "menunggu lunas"
 *   karena angka itu keadaan hari ini, seperti Sisa hutang, tetapi tidak menambah Pembelian & Transaksi periode ini;
 * - `paidLater`: hutang dibuat di periode ini, lunas sesudah periode berakhir (keuntungannya milik periode lunasnya);
 * - `fromEarlier`: hutang dibuat sebelum periode ini, lunas di periode ini (keuntungannya masuk ke sini);
 * - null: tidak menyentuh periode ini.
 * Hutang lunas tanpa tanggal lunas (data lama) dianggap lunas pada tanggal transaksinya.
 */
export type ProfitPlacement = 'received' | 'pending' | 'pendingOutside' | 'paidLater' | 'fromEarlier';

export function profitPlacement(t: LoyaltyTx, range: PeriodRange): ProfitPlacement | null {
  if (t.status !== 'VALID') return null;
  const created = dayKey(t.createdAt);
  const isInPeriod = range.start <= created && created <= range.end;
  if (!isProfitReceived(t)) return isInPeriod ? 'pending' : 'pendingOutside';
  const paidAt = t.paymentMethod === 'HUTANG' ? dayKey(t.paidOffAt ?? t.createdAt) : null;
  if (isInPeriod) return paidAt !== null && paidAt > range.end ? 'paidLater' : 'received';
  return created < range.start && paidAt !== null && range.start <= paidAt && paidAt <= range.end ? 'fromEarlier' : null;
}

/** Hutang belum lunas: keuntungannya menunggu lunas (dari periode ini atau di luarnya). */
export const isPending = (place: ProfitPlacement) => place === 'pending' || place === 'pendingOutside';

export interface CustomerMetrics {
  /** null = Pembeli Tanpa Nama (kelompok agregasi, bukan pelanggan sungguhan). */
  customerId: string | null;
  name: string;
  purchases: number;
  count: number;
  /** "Keuntungan diterima": dari uang yang sudah diterima di periode ini (bukan hutang / hutang lunas). */
  profit: number;
  /**
   * Keuntungan semua hutang yang belum lunas HARI INI, dari periode mana pun (Log Q-374), ditulis di bawah Sisa hutang
   * "Keuntungannya Rp… masuk setelah lunas".
   */
  pendingProfit: number;
  /** Bagian dari `profit`: hutang sebelum periode ini yang lunas di periode ini (Log Q-247 B). */
  profitFromEarlier: number;
  /**
   * Keuntungan hutang periode ini yang lunas sesudah periode berakhir (masuk periode lunasnya, Log Q-247 B). Tidak lagi
   * ditulis di kartu (Log Q-374); dipakai untuk menampilkan tautan "Cara hitung keuntungan".
   */
  profitPaidLater: number;
  /** Sisa hutang sekarang (ditampilkan terpisah dari keuntungan, §5.1). */
  debt: number;
}

const emptyMetrics = (customerId: string | null, name: string, debt: number): CustomerMetrics => ({
  customerId,
  name,
  purchases: 0,
  count: 0,
  profit: 0,
  pendingProfit: 0,
  profitFromEarlier: 0,
  profitPaidLater: 0,
  debt,
});

/**
 * Data Pelanggan satu periode (§5.5): semua pelanggan aktif (yang belum bertransaksi = Rp0, karena daftar ini juga
 * tempat menambah pelanggan) + Pembeli Tanpa Nama bila ada transaksinya. `debts` = sisa hutang per pelanggan.
 */
export function customerMetrics(
  transactions: readonly LoyaltyTx[],
  range: PeriodRange,
  customers: readonly { id: string; name: string }[],
  debts: ReadonlyMap<string, number>,
): CustomerMetrics[] {
  const rows = new Map<string | null, CustomerMetrics>(customers.map((customer) => [customer.id, emptyMetrics(customer.id, customer.name, debts.get(customer.id) ?? 0)]));
  for (const t of transactions) {
    const place = profitPlacement(t, range);
    if (!place) continue;
    // Hutang di luar periode hanya milik pelanggan bernama (hutang wajib bernama); tidak membuat kelompok Pembeli Tanpa Nama
    if (place === 'pendingOutside' && !t.customerId) continue;
    // Pelanggan yang sudah dihapus (diarsip) tidak lagi tampil di Data Pelanggan; transaksinya tidak dipindah ke Pembeli
    // Tanpa Nama (itu khusus transaksi yang memang tanpa pelanggan)
    if (t.customerId && !rows.has(t.customerId)) continue;
    const key = t.customerId;
    const row = rows.get(key) ?? emptyMetrics(null, ANONYMOUS, 0);
    // Pembelian & Transaksi: hanya transaksi yang dibuat di periode ini (hutang di luar periode hanya membawa keuntungannya)
    if (place !== 'fromEarlier' && place !== 'pendingOutside') {
      row.purchases += t.total;
      row.count += 1;
    }
    if (place === 'received' || place === 'fromEarlier') row.profit += t.profit;
    if (place === 'fromEarlier') row.profitFromEarlier += t.profit;
    if (isPending(place)) row.pendingProfit += t.profit;
    if (place === 'paidLater') row.profitPaidLater += t.profit;
    rows.set(key, row);
  }
  return [...rows.values()];
}

export const ANONYMOUS = 'Pembeli Tanpa Nama';

export type LoyaltySort = 'nama' | 'keuntungan' | 'pembelian' | 'transaksi';

/**
 * Urutan bawaan Data Pelanggan: Keuntungan terbesar (pemilik 18/11/2026, Log Q-280; sebelumnya Nama A–Z, Q-212 C): pemilik
 * paling sering membuka halaman ini untuk langsung melihat pelanggan yang paling menguntungkan.
 */
export const DEFAULT_SORT: LoyaltySort = 'keuntungan';

/** Pilihan urut Data Pelanggan (pemilik 12/11/2026, Log Q-212 C + pilihan tambahan): hanya urutan, tanpa peringkat. Bawaan paling atas. */
export const SORT_OPTIONS: readonly { value: LoyaltySort; label: string }[] = [
  { value: 'keuntungan', label: 'Keuntungan terbesar' },
  { value: 'nama', label: 'Nama A–Z' },
  { value: 'pembelian', label: 'Total Pembelian terbesar' },
  { value: 'transaksi', label: 'Transaksi terbanyak' },
];

/**
 * Urutkan; Pembeli Tanpa Nama selalu paling bawah (§5.5). Nilai sama → nama A–Z supaya urutan tetap. "Keuntungan
 * terbesar" (Log Q-232, Q-239; disederhanakan Log Q-374): keuntungan diterima dulu, lalu keuntungan yang menunggu lunas,
 * lalu nama. Sisa hutang tidak lagi jadi pembanding terpisah: menunggu lunas sudah mencakup semua hutang hari ini, jadi
 * pelanggan berhutang tetap ada sebelum pelanggan yang tidak bertransaksi dan tidak berhutang.
 */
export function sortCustomers(rows: readonly CustomerMetrics[], sort: LoyaltySort): CustomerMetrics[] {
  const compareNames = nameComparer();
  const byName = (a: CustomerMetrics, b: CustomerMetrics) => compareNames(a.name, b.name);
  const value = (customerMetrics: CustomerMetrics) => (sort === 'keuntungan' ? customerMetrics.profit : sort === 'pembelian' ? customerMetrics.purchases : customerMetrics.count);
  const named = rows.filter((row) => row.customerId !== null);
  const anon = rows.filter((row) => row.customerId === null);
  const tieBreak = (a: CustomerMetrics, b: CustomerMetrics) => (sort === 'keuntungan' ? b.pendingProfit - a.pendingProfit : 0) || byName(a, b);
  named.sort((a, b) => (sort === 'nama' ? byName(a, b) : value(b) - value(a) || tieBreak(a, b)));
  return [...named, ...anon];
}

/**
 * Riwayat transaksi satu pelanggan di Detail Pelanggan (§5.7, Log Q-232): semua transaksi sah periode ini menurut tanggal
 * transaksinya; hutang lunas menulis tanggal lunasnya, hutang belum lunas berlabel "Belum lunas" (`open`). Terbaru di atas.
 */
export interface CustomerTxLine {
  id: string;
  number: string;
  total: number;
  profit: number;
  createdAt: Date;
  paidOffAt: Date | null;
  open: boolean;
  /** Letak keuntungannya terhadap periode ini (Log Q-247 B), untuk keterangan baris. */
  place: ProfitPlacement;
}

/**
 * Riwayat satu pelanggan: transaksi yang dibuat di periode ini + hutang dari sebelum periode ini yang lunas di periode ini
 * (Log Q-247 B) + hutang di luar periode ini yang belum lunas (Log Q-374: supaya "Keuntungannya Rp… masuk setelah lunas"
 * bisa ditelusuri per transaksi). Urut tanggal transaksi, terbaru di atas, juga hutang lama yang lunas di periode ini: pita
 * bulannya harus cocok dengan tanggal transaksi di kartunya (pemilik 09/12/2026, Log Q-526; dulu menurut tanggal lunasnya).
 */
export function customerHistory(transactions: readonly LoyaltyTx[], customerId: string | null, range: PeriodRange): CustomerTxLine[] {
  const lines: CustomerTxLine[] = [];
  for (const t of transactions) {
    if (t.customerId !== customerId) continue;
    const place = profitPlacement(t, range);
    if (!place) continue;
    const paidOffAt = t.paymentMethod === 'HUTANG' && t.paymentStatus === 'LUNAS' ? t.paidOffAt : null;
    lines.push({
      id: t.id,
      number: t.number,
      total: t.total,
      profit: t.profit,
      createdAt: t.createdAt,
      paidOffAt,
      open: isPending(place),
      place,
    });
  }
  return lines.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}

/** Riwayat Detail Pelanggan dengan pita per bulan transaksi ("November 2026") di depan setiap bulan baru (Log Q-526). */
export type CustomerHistoryItem = { kind: 'month'; key: string; title: string } | { kind: 'tx'; key: string; line: CustomerTxLine };

export function groupByMonth(lines: readonly CustomerTxLine[]): CustomerHistoryItem[] {
  const items: CustomerHistoryItem[] = [];
  let currentMonth = '';
  for (const line of lines) {
    const month = `${line.createdAt.getFullYear()}-${line.createdAt.getMonth()}`;
    if (month !== currentMonth) {
      currentMonth = month;
      items.push({ kind: 'month', key: `bulan-${month}`, title: monthTitle(line.createdAt.getFullYear(), line.createdAt.getMonth()) });
    }
    items.push({ kind: 'tx', key: line.id, line });
  }
  return items;
}

/** Ada angka keuntungan yang letaknya perlu dijelaskan (tautan "Cara hitung keuntungan", Log Q-374). */
export const needsProfitHelp = (rows: readonly Pick<CustomerMetrics, 'pendingProfit' | 'profitFromEarlier' | 'profitPaidLater'>[]) =>
  rows.some((row) => row.pendingProfit > 0 || row.profitFromEarlier > 0 || row.profitPaidLater > 0);
