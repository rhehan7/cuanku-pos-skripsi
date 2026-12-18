/**
 * Bagian pembayaran dan nomor transaksi yang dikunci saat transaksi disimpan (T-09; Fitur 2 §2.6, §2.7, model data F
 * `transactions` + `debt_payments`). Murni tanpa UI dan database; angka item/HPP/keuntungan ada di `transaksi.ts`.
 * Lapisan database memanggilnya di dalam satu transaksi database (atomic) bersama `buildTransaction`.
 */
import type { PriceSettings } from './harga-paket';
import type { CartDraft } from './keranjang';
import { cashPayment, debtPayment, mdrFee } from './pembayaran';
import type { StoredProduct } from './produk-edit';
import { StockShortError, type StockValue } from './stok-transaksi';
import { buildTransaction, type SaleLine, type TransactionRecord } from './transaksi';
import { twoDigits as two } from './tanggal';

export type PaymentMethod = 'TUNAI' | 'QRIS' | 'HUTANG';
/** Akun Uang Masuk (§2.6): Tunai → Kas Tunai (laci), QRIS → Saldo QRIS (aplikasi merchant). */
export type PaidWith = 'TUNAI' | 'QRIS';

/** Isian halaman Pembayaran (T-08) yang dibawa ke simpan. */
export type PaymentInput =
  | { method: 'TUNAI'; received: number }
  | { method: 'QRIS' }
  | { method: 'HUTANG'; customerId: string | null; paidNow: number; paidWith: PaidWith };

/** Uang muka transaksi Hutang = baris pertama `debt_payments` (kind DP), menempel pada transaksi asal (§2.12). */
export interface DownPayment {
  amount: number;
  method: PaidWith;
  /** Biaya MDR bila DP dibayar QRIS, dihitung dari nominal DP (§2.6). */
  mdrFee: number;
}

/** Kolom pembayaran di `transactions` beserta dampaknya ke Arus Kas dan Piutang. Semua uang rupiah bulat. */
export interface PaymentRecord {
  paymentMethod: PaymentMethod;
  /** Tunai saja: Uang Diterima dan Kembalian (untuk nota). QRIS/Hutang: null. */
  cashReceived: number | null;
  changeAmount: number | null;
  /** Biaya MDR transaksi QRIS. MDR uang muka QRIS disimpan di `downPayment`, bukan di sini, supaya tidak terhitung dua kali di Laporan. */
  mdrFee: number;
  paymentStatus: 'LUNAS' | 'BELUM_LUNAS';
  /** Waktu lunas: Tunai/QRIS = saat disimpan; Hutang = null sampai sisanya 0 (§2.12). */
  paidOffAt: Date | null;
  downPayment: DownPayment | null;
  /** Uang Masuk per akun, kategori Penjualan (§2.7). Tunai sebesar Total (kembalian tidak ikut masuk laci). */
  cashIn: Record<PaidWith, number>;
  /** Sisa hutang yang tercatat sebagai Piutang (Hutang); selain Hutang 0. */
  receivable: number;
}

/** Isian pembayaran tidak sah. Halaman Pembayaran sudah mencegahnya; ini penjaga terakhir sebelum menulis database. */
export class PaymentInvalidError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PaymentInvalidError';
  }
}

/**
 * Susun kolom pembayaran dari isian Pembayaran. `mdrPercent`: persentase MDR QRIS dari Pengaturan Toko (boleh 0).
 * Isian tidak sah (uang Tunai kurang, Hutang tanpa pelanggan, uang muka ≥ Total) → PaymentInvalidError.
 */
export function buildPayment(total: number, input: PaymentInput, mdrPercent: number, now: Date): PaymentRecord {
  const none = { TUNAI: 0, QRIS: 0 };
  if (input.method === 'TUNAI') {
    const cash = cashPayment(total, input.received);
    if (cash.change === null) throw new PaymentInvalidError('Uang diterima kurang dari Total');
    return {
      paymentMethod: 'TUNAI',
      cashReceived: input.received,
      changeAmount: cash.change,
      mdrFee: 0,
      paymentStatus: 'LUNAS',
      paidOffAt: now,
      downPayment: null,
      cashIn: { ...none, TUNAI: total },
      receivable: 0,
    };
  }
  if (input.method === 'QRIS') {
    // Pembeli membayar tepat sebesar Total; saldo QRIS bertambah Total, MDR dicatat terpisah sebagai pengeluaran (§2.6)
    return {
      paymentMethod: 'QRIS',
      cashReceived: null,
      changeAmount: null,
      mdrFee: mdrFee(total, mdrPercent),
      paymentStatus: 'LUNAS',
      paidOffAt: now,
      downPayment: null,
      cashIn: { ...none, QRIS: total },
      receivable: 0,
    };
  }
  if (!input.customerId) throw new PaymentInvalidError('Hutang wajib memakai nama pelanggan');
  const paid = Math.max(0, input.paidNow);
  const debt = debtPayment(total, paid);
  if (!debt.valid) throw new PaymentInvalidError('Uang muka harus kurang dari Total');
  // Uang muka 0 = seluruh Total jadi hutang, tanpa baris pembayaran
  const downPayment = paid > 0 ? { amount: paid, method: input.paidWith, mdrFee: input.paidWith === 'QRIS' ? mdrFee(paid, mdrPercent) : 0 } : null;
  return {
    paymentMethod: 'HUTANG',
    cashReceived: null,
    changeAmount: null,
    mdrFee: 0,
    paymentStatus: 'BELUM_LUNAS',
    paidOffAt: null,
    downPayment,
    cashIn: { ...none, [input.paidWith]: paid },
    receivable: debt.remaining,
  };
}

/** Awalan nomor transaksi hari itu menurut jam HP: "TRX-261009-" untuk 9 Oktober 2026 (§2.7). */
export function transactionNumberPrefix(date: Date): string {
  return `TRX-${two(date.getFullYear() % 100)}${two(date.getMonth() + 1)}${two(date.getDate())}-`;
}

/**
 * Nomor transaksi berikutnya (TRX-YYMMDD-NNNN). `numbersToday`: nomor yang sudah ada dengan awalan hari itu (termasuk
 * yang dibatalkan, karena tetap ada di database). Urutan = nomor terbesar + 1, bukan jumlah baris: bila jam HP pernah
 * mundur atau ada nomor yang terlewat, nomor baru tetap tidak kembar (Log Q-101 T-09). Lebih dari 9999 sehari → 5 digit.
 */
export function nextTransactionNumber(date: Date, numbersToday: readonly string[]): string {
  const prefix = transactionNumberPrefix(date);
  let max = 0;
  for (const existingNumber of numbersToday) {
    // Hanya nomor berawalan hari itu yang ekornya angka murni; yang lain diabaikan
    if (!existingNumber.startsWith(prefix)) continue;
    const tail = existingNumber.slice(prefix.length);
    if (/^\d+$/.test(tail)) max = Math.max(max, Number(tail));
  }
  return prefix + String(max + 1).padStart(4, '0');
}

/**
 * Jam HP mundur (Log Q-101, T-09): waktu sekarang lebih awal dari transaksi terakhir yang tersimpan. Tanggal transaksi,
 * nomor, dan laporan harian memakai jam HP, jadi kasir diingatkan memeriksa jam sebelum menyimpan. Belum ada transaksi → false.
 */
export function clockBehind(now: Date, lastSavedAt: Date | null): boolean {
  return lastSavedAt !== null && now.getTime() < lastSavedAt.getTime();
}

/** Hasil menyusun transaksi sebelum ditulis: angka + pembayaran + nomor, atau alasan ditolak (belum ada yang ditulis). */
export type ComposedSale =
  | { ok: true; record: TransactionRecord; stockAfter: Map<string, StockValue>; payment: PaymentRecord; number: string }
  | { ok: false; reason: 'stock'; productId: string }
  | { ok: false; reason: 'payment'; message: string };

/**
 * Susun transaksi lengkap dari isi keranjang (dipakai versi HP dan versi web, supaya aturannya satu): angka item/HPP
 * (`buildTransaction`), pembayaran (`buildPayment`), dan nomor berikutnya dari `numbersToday`. Stok kurang / pembayaran
 * tidak sah → ditolak dengan alasannya; kesalahan lain dilempar.
 */
export function composeSale(args: {
  lines: readonly SaleLine[];
  extraDiscount: number;
  settings: PriceSettings;
  stock: ReadonlyMap<string, StockValue>;
  payment: PaymentInput;
  mdrPercent: number;
  now: Date;
  numbersToday: readonly string[];
}): ComposedSale {
  try {
    const { record, stockAfter } = buildTransaction(args.lines, args.extraDiscount, args.settings, args.stock);
    const payment = buildPayment(record.total, args.payment, args.mdrPercent, args.now);
    return { ok: true, record, stockAfter, payment, number: nextTransactionNumber(args.now, args.numbersToday) };
  } catch (error) {
    if (error instanceof StockShortError) return { ok: false, reason: 'stock', productId: error.productId };
    if (error instanceof PaymentInvalidError) return { ok: false, reason: 'payment', message: error.message };
    throw error;
  }
}

/**
 * Baris jual dari draf keranjang + produk terbarunya (`find`: baca produk aktif). Keranjang kosong, atau ada produk yang
 * sudah dihapus sejak masuk keranjang → null (tidak bisa disimpan; Keranjang menampilkannya).
 */
export function cartSaleLines(cart: CartDraft, find: (productId: string) => StoredProduct | null): { lines: SaleLine[]; stock: Map<string, StockValue>; names: Map<string, string> } | null {
  if (!cart.items.length) return null;
  const lines: SaleLine[] = [];
  const stock = new Map<string, StockValue>();
  const names = new Map<string, string>();
  for (const item of cart.items) {
    const itemProduct = find(item.productId);
    if (!itemProduct) return null;
    lines.push({ item, product: { id: itemProduct.id, name: itemProduct.name, unit: itemProduct.unit, price: itemProduct.price }, pkgs: itemProduct.packages ?? [] });
    stock.set(itemProduct.id, { stock: itemProduct.stock, value: itemProduct.inventoryValue });
    names.set(itemProduct.id, itemProduct.name);
  }
  return { lines, stock, names };
}
