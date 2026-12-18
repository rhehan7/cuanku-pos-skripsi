/**
 * Rincian Uang Masuk (L-05) dan Rincian Uang Keluar (L-06), Fitur 3 §3.5: Uang Masuk / Keluar satu periode per akun,
 * dipecah per kategori. Murni tanpa UI dan database. Jumlah tiap akun selalu sama dengan kartu Arus Kas di Laporan
 * (dibuktikan unit test), karena memakai rumus yang sama (arus-kas.ts, arus-kas-keluar.ts, catatan-kas.ts).
 */
import { cashIn, type Account } from './arus-kas';
import { purchaseOut } from './arus-kas-keluar';
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES, isOperating, type CashEntry, type CashFlowInput } from './catatan-kas';

/** Satu baris rincian: kategori + jumlah; `entries` = catatan kas di baliknya (bisa dibatalkan dari halaman rincian). */
export interface BreakdownLine<E> {
  label: string;
  amount: number;
  entries?: E[];
  /** Halaman lanjutan (§3.7): Penjualan → Riwayat Transaksi, Pembelian Barang → Rincian Pembelian. */
  link?: 'transaksi' | 'pembelian' | 'hutang' | 'uang-muka';
}

const inRange = (date: Date, from: Date, to: Date) => date >= from && date < to;

export const entryLabel = (entry: Pick<CashEntry, 'kind' | 'category'>): string =>
  entry.kind === 'PINDAH' ? 'Pindah uang' : ((entry.kind === 'PENGELUARAN' ? EXPENSE_CATEGORIES : INCOME_CATEGORIES).find((categoryOption) => categoryOption.key === entry.category)?.label ?? 'Lainnya');

const ACCOUNT_NAME: Record<Account, string> = { TUNAI: 'Kas Tunai', QRIS: 'Saldo QRIS' };

/**
 * Uang Masuk & Uang Keluar periode per akun. Hanya baris yang tidak 0 yang ikut (halaman tidak dipenuhi baris Rp0).
 * Catatan kas yang dibatalkan tidak dihitung di jumlah, tetapi tetap disertakan di `entries` (tampil redup bertanda
 * Dibatalkan) supaya jejaknya terlihat.
 */
export function cashBreakdown<E extends CashEntry>(
  input: Omit<CashFlowInput, 'entries'> & { entries: readonly E[] },
  from: Date,
  to: Date,
): Record<Account, { in: BreakdownLine<E>[]; out: BreakdownLine<E>[] }> {
  // Uang Masuk periode dari database bila ada (Log Q-439), selain itu dihitung dari daftar transaksi
  const sales = input.periodIn ?? cashIn(input.transactions, input.payments, from, to);
  const period = input.entries.filter((entry) => inRange(entry.date, from, to));
  const sum = (list: readonly E[]) => list.filter((entry) => entry.status === 'VALID').reduce((total, entry) => total + entry.amount, 0);
  const result = {} as Record<Account, { in: BreakdownLine<E>[]; out: BreakdownLine<E>[] }>;

  for (const account of ['TUNAI', 'QRIS'] as const) {
    const other = ACCOUNT_NAME[account === 'TUNAI' ? 'QRIS' : 'TUNAI'];
    const income = period.filter((entry) => entry.kind === 'PEMASUKAN' && entry.account === account);
    const transferIn = period.filter((entry) => entry.kind === 'PINDAH' && (entry.toAccount ?? (entry.account === 'TUNAI' ? 'QRIS' : 'TUNAI')) === account);
    const transferOut = period.filter((entry) => entry.kind === 'PINDAH' && entry.account === account);
    const expenses = period.filter((entry) => entry.kind === 'PENGELUARAN' && entry.account === account);
    const operating = expenses.filter(isOperating);
    const personal = expenses.filter((expense) => !isOperating(expense));

    // Uang muka hutang baris sendiri (pemilik 17/11/2026, Log Q-228 A): Penjualan = jumlah transaksi Tunai/QRIS di Riwayat,
    // jadi [Lihat transaksi] selalu cocok; uang muka dirunut lewat [Lihat pembayaran]
    const ins: BreakdownLine<E>[] = [
      { label: 'Penjualan', amount: sales.sales[account] - sales.downPayments[account], link: 'transaksi' },
      { label: 'Uang muka hutang', amount: sales.downPayments[account], link: 'uang-muka' },
      { label: 'Pembayaran hutang', amount: sales.debtPayments[account], link: 'hutang' },
      { label: 'Pemasukan lain', amount: sum(income), entries: income },
      { label: `Pindah dari ${other}`, amount: sum(transferIn), entries: transferIn },
    ];
    const outs: BreakdownLine<E>[] = [
      // Pembelian Barang dari akun yang dicatat di setiap Barang Masuk (Log Q-319; sebelumnya selalu Kas Tunai, Q-195 d)
      { label: 'Pembelian barang', amount: purchaseOut(input.purchases, from, to, account), link: 'pembelian' },
      { label: 'Beban operasional', amount: sum(operating), entries: operating },
      { label: 'Biaya QRIS (MDR)', amount: account === 'QRIS' ? sales.mdr : 0 },
      { label: 'Ambil untuk keperluan pribadi', amount: sum(personal), entries: personal },
      { label: `Pindah ke ${other}`, amount: sum(transferOut), entries: transferOut },
    ];
    // Baris bernilai 0 tidak ditampilkan, kecuali masih ada catatan dibatalkan yang perlu terlihat jejaknya
    const keep = (breakdownLine: BreakdownLine<E>) => breakdownLine.amount !== 0 || (breakdownLine.entries?.length ?? 0) > 0;
    result[account] = { in: ins.filter(keep), out: outs.filter(keep) };
  }
  return result;
}

/** Jumlah baris (yang dihitung) satu akun. */
export const lineTotal = (lines: readonly BreakdownLine<unknown>[]) => lines.reduce((total, line) => total + line.amount, 0);

/** Satu baris kartu "Semua uang masuk / keluar": jumlah Kas Tunai + Saldo QRIS satu kategori. */
export interface CombinedLine {
  label: string;
  amount: number;
  byAccount: Record<Account, number>;
}

/**
 * Kartu "Semua uang masuk" di atas Rincian Uang Masuk (pemilik 17/11/2026, Log Q-234 A) dan "Semua uang keluar" di atas
 * Rincian Uang Keluar (pemilik 17/11/2026, Log Q-266): setiap kategori dijumlahkan dari kedua akun. Pindah uang antar akun
 * TIDAK dihitung, karena uangnya tidak bertambah/berkurang (hanya berpindah dari QRIS ke laci atau sebaliknya);
 * `hasTransfers` = ada perpindahan, supaya hal itu bisa dijelaskan. Urutan kategori sama dengan kartu per akun.
 */
export function combinedTotals<E>(
  breakdown: Record<Account, { in: BreakdownLine<E>[]; out: BreakdownLine<E>[] }>,
  side: 'in' | 'out',
): { lines: CombinedLine[]; total: number; hasTransfers: boolean } {
  const lines: CombinedLine[] = [];
  let hasTransfers = false;
  // Baris perpindahan: "Pindah dari …" di sisi masuk, "Pindah ke …" di sisi keluar (nama baris dari cashBreakdown)
  const transferPrefix = side === 'in' ? 'Pindah dari' : 'Pindah ke';
  for (const account of ['TUNAI', 'QRIS'] as const) {
    for (const breakdownLine of breakdown[account][side]) {
      if (breakdownLine.label.startsWith(transferPrefix)) {
        hasTransfers = hasTransfers || breakdownLine.amount !== 0;
        continue;
      }
      let line = lines.find((line) => line.label === breakdownLine.label);
      if (!line) {
        line = { label: breakdownLine.label, amount: 0, byAccount: { TUNAI: 0, QRIS: 0 } };
        lines.push(line);
      }
      line.amount += breakdownLine.amount;
      line.byAccount[account] += breakdownLine.amount;
    }
  }
  const shown = lines.filter((line) => line.amount !== 0);
  return { lines: shown, total: shown.reduce((total, line) => total + line.amount, 0), hasTransfers };
}
