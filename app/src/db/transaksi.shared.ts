/**
 * Bagian simpan transaksi yang sama untuk versi HP (transaksi.ts) dan versi web (transaksi.web.ts). File terpisah karena
 * versi web tidak boleh memuat transaksi.ts (memuat SQLite).
 */
import type { EditOriginal, EditProduct } from '@/domain/edit-transaksi';
import type { StoredProduct } from '@/domain/produk-edit';
import type { PaymentInput } from '@/domain/simpan-transaksi';
import type { SavedTransaction } from './transaksi-baca.shared';
import { loadMdrPercent } from './pengaturan';

/** Isian Pembayaran; pelanggan selalu diambil dari draf keranjang (yang dipilih di Keranjang/Pembayaran). */
export type SalePayment = { method: 'TUNAI'; received: number } | { method: 'QRIS' } | { method: 'HUTANG'; paidNow: number; paidWith: 'TUNAI' | 'QRIS' };

export type SaveSaleResult =
  | { ok: true; id: string; number: string; total: number; change: number | null; remaining: number }
  /** Stok produk berkurang di halaman lain sejak masuk keranjang (§2.2: stok tidak boleh minus). */
  | { ok: false; reason: 'stock'; productName: string }
  /** Keranjang kosong, atau ada produk yang sudah dihapus sejak masuk keranjang. */
  | { ok: false; reason: 'cart' }
  | { ok: false; reason: 'payment'; message: string };

/** Hasil simpan Edit Transaksi (T-14). */
export type SaveEditResult =
  /** `revived`: produk yang sudah dihapus tetapi muncul lagi karena stoknya kembali (lihat reviveProducts). */
  | { ok: true; total: number; revived: string[] }
  /** Transaksi tidak ada lagi atau sudah dibatalkan (mis. dibatalkan di halaman lain). */
  | { ok: false; reason: 'gone' }
  | { ok: false; reason: 'empty' | 'customer' | 'customer-gone' | 'unchanged' }
  | { ok: false; reason: 'stock' | 'missing'; productName: string };

/** Hasil Batalkan Transaksi; null = sudah dibatalkan sebelumnya / tidak ada. `revived`: lihat SaveEditResult. */
export type CancelSaleResult = { revived: string[] } | null;

/** Pesan produk terhapus yang muncul lagi karena stoknya kembali; kosong bila tidak ada. */
export const revivedNote = (revived: readonly string[]): string => (revived.length ? ` ${revived.join(', ')} yang sudah dihapus muncul lagi di Kelola Produk & Stok.` : '');

/** Transaksi tersimpan → bentuk yang dibaca `composeEdit` (sama untuk HP dan web). */
export function editOriginal(tx: SavedTransaction): EditOriginal {
  return {
    paymentMethod: tx.paymentMethod,
    customerId: tx.customer?.id ?? null,
    extraDiscount: tx.extraDiscount,
    roundingMode: tx.roundingMode,
    roundingDirection: tx.roundingDirection,
    total: tx.total,
    cashReceived: tx.cashReceived,
    paymentStatus: tx.paymentStatus,
    paidOffAt: tx.paidOffAt,
    items: tx.items,
    paid: tx.payments.reduce((sum, payment) => (payment.status === 'VALID' ? sum + payment.amount : sum), 0),
  };
}

/** Produk aktif terbaru → bentuk yang dibaca `composeEdit`. */
export const editProduct = (product: StoredProduct | null): EditProduct | null =>
  product ? { id: product.id, name: product.name, unit: product.unit, price: product.price, pkgs: product.packages ?? [], stock: { stock: product.stock, value: product.inventoryValue } } : null;

/** Isi transaksi sebelum/sesudah untuk jejak riwayat edit (JSON). */
export const editSnapshot = (saved: { total: number; customerId: string | null; extraDiscount: number; items: readonly { productId: string; productName: string; qty: number; finalPrice: number; hpp: number }[] }) =>
  JSON.stringify({ total: saved.total, customerId: saved.customerId, extraDiscount: saved.extraDiscount, items: saved.items.map(({ productId, productName, qty, finalPrice, hpp }) => ({ productId, productName, qty, finalPrice, hpp })) });

/** Persentase MDR QRIS dari Pengaturan Toko, dibaca saat transaksi disimpan (nilai terbaru, bukan saat aplikasi dibuka). */
export const mdrPercent = (): number => loadMdrPercent();

/** Isian Pembayaran + pelanggan draf → isian logika domain. */
export const paymentInput = (pay: SalePayment, customerId: string | undefined): PaymentInput =>
  pay.method === 'HUTANG' ? { ...pay, customerId: customerId ?? null } : pay;
