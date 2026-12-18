/**
 * Draf keranjang Catat Transaksi di HP (model data F `cart_draft`, spesifikasi §2.1): satu draf, hanya di HP ini, jadi
 * disimpan di penyimpanan kecil (prefs: SQLite kv-store di HP, localStorage di pratinjau web), bukan tabel. Tetap ada
 * walau halaman/aplikasi ditutup atau HP mati; dihapus saat transaksi tersimpan atau [Kosongkan].
 */
import { getPref, removePref, setPref } from './prefs';
import { parseCart, type CartDraft, type CartItem } from '@/domain/keranjang';
import type { StoredProduct } from '@/domain/produk-edit';
import type { Customer } from '@/domain/pelanggan';
import { getCustomer } from './pelanggan';
import { getProduct } from './produk';

const KEY = 'transaksi.keranjang';

export function loadCart(): CartDraft {
  return parseCart(getPref(KEY));
}

export function saveCart(cart: CartDraft): void {
  if (cart.items.length) setPref(KEY, JSON.stringify(cart));
  else removePref(KEY);
}

/** Satu baris Keranjang (T-05) beserta data produk terbaru: harga, harga paket, stok, dan Nilai Persediaan. */
export interface CartViewLine {
  item: CartItem;
  product: StoredProduct;
}

export interface CartView {
  cart: CartDraft;
  lines: CartViewLine[];
  /** Item yang produknya sudah dihapus (diarsip) sejak masuk keranjang; tidak dihitung dan tidak bisa dijual. */
  missing: string[];
  /** Pelanggan terpilih (T-06); null = Tanpa nama, juga bila pelanggannya sudah tidak ada. */
  customer: Customer | null;
}

/**
 * Isi Keranjang untuk halaman T-05: draf + produk terbaru setiap item (dibaca ulang setiap halaman tampil, jadi harga
 * dan stok yang diubah di halaman lain langsung terlihat). Hanya membaca; membuang item yang produknya sudah dihapus
 * dilakukan lewat aksi user ([Keluarkan dari keranjang]) supaya tidak ada perubahan diam-diam.
 */
export function loadCartView(): CartView {
  const cart = loadCart();
  const lines: CartViewLine[] = [];
  const missing: string[] = [];
  for (const item of cart.items) {
    const product = getProduct(item.productId);
    if (product) lines.push({ item, product });
    else missing.push(item.productId);
  }
  return { cart, lines, missing, customer: cart.customerId ? getCustomer(cart.customerId) : null };
}
