/**
 * Pesanan yang isinya sedang ada di keranjang (Log Q-285): sedang DIUBAH ([Ubah Pesanan] → [Simpan Perubahan]) atau
 * sedang DIBAYAR ([Bayar Sekarang] / [Lanjut Bayar] → transaksi tersimpan). Tanda ini hanya untuk HP ini (penyimpanan
 * kecil), bukan data toko. Kunci penyimpanan tetap nama lama dari masa pratinjau, supaya tanda yang sudah ada di HP terbaca.
 */
import { itemPrice } from '@/domain/harga-item';
import type { CartItem } from '@/domain/keranjang';
import { itemsAtNotaPrice, mergeOrderItems, type Order } from '@/domain/pesanan';
import { loadPriceSettings } from './pengaturan';
import { getPref, removePref, setPref } from './prefs';
import { getOrder } from './pesanan';
import { getProduct } from './produk';

const PAYING_KEY = 'pratinjau.pesanan.dibayar';
const EDITING_KEY = 'pratinjau.pesanan.diubah';

/** Pesanan yang sedang diubah lewat keranjang (masih belum dibayar), atau null. */
export function editingOrderId(): string | null {
  const id = getPref(EDITING_KEY);
  return id && getOrder(id) ? id : null;
}

export function setEditingOrder(id: string | null): void {
  if (id) setPref(EDITING_KEY, id);
  else removePref(EDITING_KEY);
}

export function payingOrderId(): string | null {
  return getPref(PAYING_KEY);
}

export function setPayingOrder(id: string): void {
  setPref(PAYING_KEY, id);
}

/**
 * Tanda pesanan sedang diubah / dibayar dilepas: keranjang dikosongkan (pesanan tetap seperti semula), perubahannya sudah
 * disimpan, atau transaksinya sudah tersimpan (pesanan sudah ditandai DIBAYAR di simpan penjualan).
 */
export function stopPayingOrder(): void {
  removePref(PAYING_KEY);
  removePref(EDITING_KEY);
}

/** ID pesanan yang isinya sedang ada di keranjang (diubah / dibayar), atau null. */
export function orderCartId(): string | null {
  return getPref(EDITING_KEY) ?? payingOrderId();
}

/**
 * Keluar dari Catat Transaksi / Pembayaran tanpa menyimpan perubahan atau tanpa membayar (pemilik 19/11/2026): tanda
 * dilepas (keranjang dikosongkan pemanggil), pesanan tetap seperti semula. Tanpa ini, isi pesanan tertinggal di keranjang:
 * [Ubah Pesanan] / [Bayar Sekarang] berikutnya ditolak dan [Simpan Pesanan] bisa membuat pesanan kembar. Mengembalikan
 * nomor pesanannya (untuk pesan ke user), atau null bila keranjang bukan dari pesanan.
 */
export function abandonOrderCart(): string | null {
  const id = orderCartId();
  if (!id) return null;
  removePref(EDITING_KEY);
  removePref(PAYING_KEY);
  return getOrder(id)?.number ?? null;
}

/** Harga akhir satu baris keranjang dengan harga produk sekarang; null = produknya sudah dihapus. */
function itemPriceNow(item: CartItem): number | null {
  const product = getProduct(item.productId);
  return product ? itemPrice(item, product.unit, product.price, product.packages ?? [], loadPriceSettings()).final : null;
}

/** Barang pesanan `previous` + barang baru, satu baris per produk (lihat `mergeOrderItems`). */
const merge = (previous: readonly CartItem[], added: readonly CartItem[]) => mergeOrderItems(previous, added, (item) => itemPriceNow(item) ?? item.customPrice ?? 0);

/**
 * Isi pesanan yang siap masuk keranjang ([Ubah Pesanan], [Bayar Sekarang]): harga sesuai notanya, satu baris per produk.
 * `added` = barang baru yang digabungkan ke pesanan ini.
 */
export const orderCartItems = (order: Order, added: readonly CartItem[] = []): CartItem[] => merge(merge(itemsAtNotaPrice(order, itemPriceNow), []), added);
