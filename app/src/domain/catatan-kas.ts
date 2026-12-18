/**
 * Catat Pengeluaran / Catat Pemasukan dan Arus Kas per akun (Fitur 3 §3.5, §3.6; keputusan pemilik 10/11/2026, Log
 * Q-194). Murni tanpa UI dan database; dipakai form L-07 dan halaman Laporan saat dibuat.
 *
 * - Pengeluaran berkategori Beban Operasional mengurangi laba (Laba Rugi) DAN uang (Arus Kas); "Ambil untuk keperluan
 *   pribadi" hanya mengurangi uang (bukan biaya usaha), tetapi tetap tercatat di Rincian Uang Keluar.
 * - Pemasukan selalu "Pemasukan Lain" (bukan Penjualan); kategori "Modal / uang awal" = tempat mengisi uang di laci saat
 *   mulai memakai Cuanku, sehingga Saldo Awal cocok dengan kenyataan.
 * - Pindah Uang (Q-196): Saldo QRIS ↔ Kas Tunai, dua arah; akun asal berkurang dan akun tujuan bertambah sama besar.
 *   Bukan pemasukan / pengeluaran, jadi Laba Rugi tidak berubah dan jumlah kedua akun tetap sama.
 * - Salah catat → catatan dibatalkan (tetap tersimpan, keluar dari semua angka), lalu dicatat ulang.
 */
import { cashIn, receivableAt, type Account, type CashIn, type CashPayment, type CashTransaction } from './arus-kas';
import { purchaseOut, type PurchaseRow } from './arus-kas-keluar';

export type CashEntryKind = 'PENGELUARAN' | 'PEMASUKAN' | 'PINDAH';

export type ExpenseCategory = 'GAJI' | 'LISTRIK_AIR' | 'SEWA' | 'TRANSPORT' | 'PERLENGKAPAN' | 'LAINNYA' | 'PRIBADI';
export type IncomeCategory = 'MODAL_AWAL' | 'TAMBAHAN_MODAL' | 'LAINNYA';

/** Kategori Catat Pengeluaran (urutan = urutan di form). `operating`: masuk Beban Operasional Laba Rugi. */
export const EXPENSE_CATEGORIES: readonly { key: ExpenseCategory; label: string; operating: boolean }[] = [
  { key: 'GAJI', label: 'Gaji/Upah', operating: true },
  { key: 'LISTRIK_AIR', label: 'Listrik & Air', operating: true },
  { key: 'SEWA', label: 'Sewa', operating: true },
  { key: 'TRANSPORT', label: 'Transport/Bensin', operating: true },
  { key: 'PERLENGKAPAN', label: 'Plastik & Perlengkapan', operating: true },
  { key: 'LAINNYA', label: 'Lainnya', operating: true },
  // Pengeluaran Lain (§3.5): uang toko dipakai untuk keperluan pribadi, bukan biaya usaha → tidak mengurangi laba
  { key: 'PRIBADI', label: 'Ambil untuk keperluan pribadi', operating: false },
];

/** Kategori Catat Pemasukan; semuanya Uang Masuk "Pemasukan Lain", tidak menjadi Penjualan (§3.6). */
export const INCOME_CATEGORIES: readonly { key: IncomeCategory; label: string }[] = [
  { key: 'MODAL_AWAL', label: 'Modal / uang awal' },
  { key: 'TAMBAHAN_MODAL', label: 'Tambahan modal' },
  { key: 'LAINNYA', label: 'Lainnya' },
];

/** Akun yang terpilih lebih dulu di kedua form: kebanyakan pengeluaran toko kelontong dibayar dari laci (Q-194 d). */
export const DEFAULT_ACCOUNT: Account = 'TUNAI';

export interface CashEntry {
  kind: CashEntryKind;
  /** null untuk Pindah Uang (tanpa kategori). */
  category: ExpenseCategory | IncomeCategory | null;
  /** Akun uang masuk / keluar; untuk Pindah Uang = akun asal. */
  account: Account;
  /** Pindah Uang: akun tujuan (selalu akun yang lain). */
  toAccount?: Account;
  /** Rupiah bulat, > 0. */
  amount: number;
  /** Tanggal catatan (yang dipilih user, bukan waktu menyimpan). */
  date: Date;
  status: 'VALID' | 'DIBATALKAN';
}

export interface CashEntryInput {
  kind: Exclude<CashEntryKind, 'PINDAH'>;
  category: string | null;
  amount: number;
  date: Date | null;
  note: string;
}

export type CashEntryField = 'category' | 'amount' | 'date' | 'note';

/**
 * Pemeriksaan form sebelum [Simpan]: hasilnya kolom yang bermasalah + kalimat untuk user (jangan pernah diam), atau null
 * bila boleh disimpan. Tanggal setelah hari ini ditolak (pencatatan uang yang belum terjadi) dan kategori "Lainnya" wajib
 * berketerangan supaya Rincian tetap terbaca (keduanya usulan AI, Log Q-195).
 */
export function cashEntryProblem(input: CashEntryInput, now: Date): { field: CashEntryField; message: string } | null {
  const categories: readonly { key: string }[] = input.kind === 'PENGELUARAN' ? EXPENSE_CATEGORIES : INCOME_CATEGORIES;
  if (!input.category || !categories.some((categoryOption) => categoryOption.key === input.category)) return { field: 'category', message: 'Pilih kategori dulu.' };
  if (!Number.isInteger(input.amount) || input.amount <= 0) return { field: 'amount', message: 'Isi nominal dulu.' };
  if (!input.date) return { field: 'date', message: 'Isi tanggal dulu.' };
  const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  if (input.date >= endOfToday) return { field: 'date', message: 'Tanggal tidak boleh setelah hari ini.' };
  if (input.category === 'LAINNYA' && !input.note.trim()) {
    return { field: 'note', message: 'Tulis keterangan untuk kategori Lainnya, supaya nanti tahu uang ini untuk apa.' };
  }
  return null;
}

/** Akun yang lain: tujuan Pindah Uang selalu akun yang bukan asalnya (Q-196). */
export const otherAccount = (a: Account): Account => (a === 'TUNAI' ? 'QRIS' : 'TUNAI');

/** Pemeriksaan form Pindah Uang: nominal dan tanggal (sama dengan form catatan kas); keterangan boleh kosong. */
export function transferProblem(input: { amount: number; date: Date | null }, now: Date): { field: 'amount' | 'date'; message: string } | null {
  if (!Number.isInteger(input.amount) || input.amount <= 0) return { field: 'amount', message: 'Isi nominal dulu.' };
  if (!input.date) return { field: 'date', message: 'Isi tanggal dulu.' };
  if (input.date >= new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)) return { field: 'date', message: 'Tanggal tidak boleh setelah hari ini.' };
  return null;
}

const inRange = (date: Date, from: Date, to: Date) => date >= from && date < to;
const counted = (entries: readonly CashEntry[], from: Date, to: Date) => entries.filter((entry) => entry.status === 'VALID' && inRange(entry.date, from, to));

/** Kategori pengeluaran yang termasuk Beban Operasional (bukan "keperluan pribadi"). */
export const isOperating = (entry: Pick<CashEntry, 'kind' | 'category'>) =>
  entry.kind === 'PENGELUARAN' && (EXPENSE_CATEGORIES.find((categoryOption) => categoryOption.key === entry.category)?.operating ?? false);

/** Beban Operasional Laba Rugi periode [from, to) dari Catat Pengeluaran (tanpa Biaya QRIS; itu ditambah pemanggil). */
export function operatingExpense(entries: readonly CashEntry[], from: Date, to: Date): number {
  return counted(entries, from, to)
    .filter(isOperating)
    .reduce((sum, entry) => sum + entry.amount, 0);
}

/** Pemasukan Lain, pengeluaran, dan Pindah Uang periode [from, to) per akun. */
export function cashEntrySums(entries: readonly CashEntry[], from: Date, to: Date): { in: Record<Account, number>; out: Record<Account, number> } {
  const sums = { in: { TUNAI: 0, QRIS: 0 }, out: { TUNAI: 0, QRIS: 0 } };
  for (const entry of counted(entries, from, to)) {
    if (entry.kind === 'PINDAH') {
      // Keluar dari akun asal, masuk ke akun tujuan dengan nominal yang sama
      sums.out[entry.account] += entry.amount;
      sums.in[entry.toAccount ?? otherAccount(entry.account)] += entry.amount;
    } else {
      sums[entry.kind === 'PEMASUKAN' ? 'in' : 'out'][entry.account] += entry.amount;
    }
  }
  return sums;
}

export interface AccountFlow {
  /** Saldo tepat sebelum periode dimulai. */
  opening: number;
  in: number;
  out: number;
  /** Saldo Awal + Uang Masuk − Uang Keluar (§3.5). */
  closing: number;
}

export interface CashFlowInput {
  transactions: readonly CashTransaction[];
  payments: readonly CashPayment[];
  purchases: readonly PurchaseRow[];
  entries: readonly CashEntry[];
  /**
   * Uang Masuk penjualan & pembayaran hutang SEBELUM periode, sudah dijumlahkan oleh database dengan aturan `cashIn` yang
   * sama (`db/laporan-data.ts`, Log Q-439). Ada = `transactions`/`payments` cukup berisi transaksi yang menyentuh periode dan hutang
   * yang masih bersisa, tidak perlu seluruh riwayat sejak awal. Tidak ada = dihitung dari `transactions`/`payments` (berisi semua).
   */
  openingIn?: CashIn;
  /**
   * Catatan kas & Pembelian Barang SEBELUM periode, sudah dijumlahkan database dengan aturan `cashEntrySums` /
   * `purchaseOut` yang sama (Log Q-439). Ada = `entries`/`purchases` cukup berisi periode ini saja.
   */
  openingEntries?: { in: Record<Account, number>; out: Record<Account, number> };
  /** Uang Masuk penjualan & pembayaran hutang DI periode, sudah dijumlahkan database (Log Q-439); tidak ada = dari `transactions`. */
  periodIn?: CashIn;
  openingPurchases?: Record<Account, number>;
}

/** Uang Masuk / Keluar satu akun dari jumlah satu rentang (penjualan, catatan kas, Pembelian Barang akun ini). */
function flowOf(
  account: Account,
  sales: CashIn,
  entries: { in: Record<Account, number>; out: Record<Account, number> },
  purchases: number,
): { in: number; out: number } {
  // Biaya QRIS (MDR) mengurangi Saldo QRIS (§3.5)
  const mdr = account === 'QRIS' ? sales.mdr : 0;
  return {
    in: sales.sales[account] + sales.debtPayments[account] + entries.in[account],
    out: entries.out[account] + purchases + mdr,
  };
}

/**
 * Arus Kas per akun (dua kartu "Kas Tunai (uang di laci)" dan "Saldo QRIS", Q-194 h) + Piutang per akhir periode.
 * Saldo Awal = seluruh uang masuk − keluar sebelum periode, jadi Saldo Akhir periode ini selalu sama dengan Saldo Awal
 * periode berikutnya (tidak ada angka yang disimpan terpisah, tidak bisa berselisih).
 */
export function cashFlow(input: CashFlowInput, from: Date, to: Date): { accounts: Record<Account, AccountFlow>; receivable: number } {
  const beginning = new Date(0);
  const accounts = {} as Record<Account, AccountFlow>;
  // Uang Masuk penjualan dihitung sekali per rentang (dulu sekali per akun per rentang: 4× membaca semua transaksi)
  const salesBefore = input.openingIn ?? cashIn(input.transactions, input.payments, beginning, from);
  const salesNow = input.periodIn ?? cashIn(input.transactions, input.payments, from, to);
  const entriesBefore = input.openingEntries ?? cashEntrySums(input.entries, beginning, from);
  const entriesNow = cashEntrySums(input.entries, from, to);
  for (const account of ['TUNAI', 'QRIS'] as const) {
    // Pembelian Barang dari akun yang dicatat di setiap Barang Masuk (Log Q-319)
    const purchasesBefore = input.openingPurchases ? input.openingPurchases[account] : purchaseOut(input.purchases, beginning, from, account);
    const before = flowOf(account, salesBefore, entriesBefore, purchasesBefore);
    const now = flowOf(account, salesNow, entriesNow, purchaseOut(input.purchases, from, to, account));
    const opening = before.in - before.out;
    accounts[account] = { opening, in: now.in, out: now.out, closing: opening + now.in - now.out };
  }
  return { accounts, receivable: receivableAt(input.transactions, input.payments, to) };
}
