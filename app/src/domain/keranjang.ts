/**
 * Keranjang Catat Transaksi (Fitur 2 §2.1): isi keranjang, total di bar keranjang, dan draf yang tersimpan di HP.
 * Stok belum berkurang di sini; stok baru berkurang saat transaksi disimpan (§2 prinsip utama).
 */
import type { CalcMode, PricePackage, PriceSettings } from './harga-paket';
import { itemPrice, transactionTotals, type ItemPrice, type TransactionTotals } from './harga-item';
import { formatAngka, formatBerat } from './jumlah';
import type { Product } from './produk';

export interface CartItem {
  productId: string;
  /** Jumlah beli: pcs, atau gram untuk produk berat. */
  qty: number;
  /** Cara hitung harga item ini (E.2); diisi cara hitung bawaan toko saat item masuk keranjang. */
  mode: CalcMode;
  /**
   * "Tentukan harga sendiri" (Isi Jumlah T-03): harga akhir item yang diketik kasir. Kosong = harga hitungan. Sudah
   * disiapkan di format draf sekarang supaya draf yang tersimpan di HP tetap terbaca saat T-03 dibuat.
   */
  customPrice?: number;
}

/** Draf keranjang di HP (model data F `cart_draft`); pelanggan menyusul di T-06. */
export interface CartDraft {
  items: CartItem[];
  /** Diskon tambahan (Keranjang T-05, §2.5) dalam rupiah; kosong = tanpa diskon. Ikut tersimpan di draf. */
  extraDiscount?: number;
  /** Pelanggan terpilih (T-06, §2.4); kosong = Pembeli Tanpa Nama. Ikut tersimpan di draf. */
  customerId?: string;
  /** Waktu terakhir isi keranjang berubah (ISO), untuk mengenali draf dari hari sebelumnya. */
  updatedAt: string;
}

export const EMPTY_CART: CartDraft = { items: [], updatedAt: '' };

/**
 * Jumlah sekali tekan kartu produk, sementara sampai Isi Jumlah (T-03) dibuat: 1 pcs, atau ¼ kg untuk produk berat
 * (pecahan terkecil di Keypad Jumlah, supaya produk berat yang stoknya tinggal sedikit tetap bisa dicoba).
 */
export const tapStep = (product: Pick<Product, 'unit'>) => (product.unit === 'kg' ? 250 : 1);

/** "1 pcs" / "¼ kg" / "1¼ kg". */
export const formatQty = (product: Pick<Product, 'unit'>, qty: number) => (product.unit === 'kg' ? formatBerat(qty) : `${formatAngka(qty)} pcs`);

/**
 * Simpan item dari Isi Jumlah (T-03): produk yang sudah ada diganti isinya (jumlah, cara hitung, harga sendiri), bukan
 * baris baru (§2.1, satu produk = satu baris); produk baru ditambahkan di akhir.
 */
export function upsertItem(cart: CartDraft, item: CartItem, now: Date): CartDraft {
  const exists = cart.items.some((i) => i.productId === item.productId);
  const items = exists ? cart.items.map((i) => (i.productId === item.productId ? item : i)) : [...cart.items, item];
  // Isi draf lain (Diskon tambahan) tetap
  return { ...cart, items, updatedAt: now.toISOString() };
}

/** [Hapus dari Keranjang] (Isi Jumlah mode ubah): langsung dihapus tanpa konfirmasi, mudah ditambahkan lagi (§2.2). */
export function removeItem(cart: CartDraft, productId: string, now: Date): CartDraft {
  return { ...cart, items: cart.items.filter((i) => i.productId !== productId), updatedAt: now.toISOString() };
}

/** Diskon tambahan dari panel Keranjang (§2.5); 0 = diskon dihapus. */
/** Pilih pelanggan (null = Tanpa nama). Isi draf lain tetap. */
export function setCustomer(cart: CartDraft, customerId: string | null, now: Date): CartDraft {
  const next: CartDraft = { ...cart, updatedAt: now.toISOString() };
  if (customerId) next.customerId = customerId;
  else delete next.customerId;
  return next;
}

export function setExtraDiscount(cart: CartDraft, amount: number, now: Date): CartDraft {
  const next: CartDraft = { ...cart, updatedAt: now.toISOString() };
  if (amount > 0) next.extraDiscount = amount;
  else delete next.extraDiscount;
  return next;
}

export interface CartLine {
  item: CartItem;
  product: Pick<Product, 'id' | 'unit' | 'price'>;
  pkgs: readonly PricePackage[];
}

export interface CartTotals extends TransactionTotals {
  /** Banyaknya baris produk ("3 item"); jumlah pcs dan kg tidak dijumlahkan karena satuannya berbeda. */
  lines: number;
  /** Harga setiap baris, urutannya sama dengan `lines` masukan (harga hitungan, harga akhir, diskon item). */
  prices: ItemPrice[];
}

/**
 * Angka keranjang dengan rumus yang sama persis dengan transaksi yang nanti disimpan (`harga-item.ts`, E.3–E.4): harga
 * tiap item (cara hitung, harga paket, pembulatan Per item, harga sendiri) → Subtotal → Diskon tambahan → pembulatan
 * Per total → TOTAL. Bar keranjang Catat Transaksi dan Keranjang memakai fungsi ini, jadi angkanya selalu sama.
 */
export function cartTotals(lines: readonly CartLine[], settings: PriceSettings, extraDiscount = 0): CartTotals {
  const prices = lines.map((line) => itemPrice(line.item, line.product.unit, line.product.price, line.pkgs, settings));
  return { lines: lines.length, prices, ...transactionTotals(prices, extraDiscount, settings) };
}

/**
 * Label kecil di baris Keranjang untuk item yang cara hitungnya bukan bawaan toko (§2.3), mis. "✓ grosir untuk semua".
 * Cara hitung bawaan tidak diberi label supaya Keranjang tetap ringkas.
 */
export function modeLabel(mode: CalcMode, defaultMode: CalcMode): string | null {
  if (mode === defaultMode) return null;
  return mode === 'semua' ? '✓ grosir untuk semua' : '✓ harga paket + sisanya eceran';
}

/** Tanggal kalender di HP (bukan UTC), supaya draf yang dibuat jam 23.30 tetap dianggap "kemarin" keesokan paginya. */
const localDay = (date: Date) => `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;

/** Draf berisi dari hari sebelumnya → tanya dulu Lanjutkan atau Kosongkan (§2.1). */
export function isEarlierDayDraft(cart: CartDraft, now: Date): boolean {
  if (!cart.items.length || !cart.updatedAt) return false;
  const saved = new Date(cart.updatedAt);
  return !Number.isNaN(saved.getTime()) && localDay(saved) !== localDay(now) && saved < now;
}

/**
 * Baca draf yang tersimpan sebagai teks JSON. Isi yang rusak atau dari versi lain tidak boleh membuat halaman gagal
 * dibuka: baris yang tidak sah dibuang, teks yang tidak bisa dibaca = keranjang kosong.
 */
export function parseCart(text: string | null): CartDraft {
  if (!text) return EMPTY_CART;
  try {
    const raw = JSON.parse(text) as Partial<CartDraft>;
    const items = (Array.isArray(raw.items) ? raw.items : []).filter(
      (i): i is CartItem =>
        !!i &&
        typeof i.productId === 'string' &&
        Number.isInteger(i.qty) &&
        i.qty > 0 &&
        (i.mode === 'sisa' || i.mode === 'semua') &&
        (i.customPrice === undefined || (Number.isInteger(i.customPrice) && i.customPrice >= 0)),
    );
    const updatedAt = typeof raw.updatedAt === 'string' ? raw.updatedAt : '';
    const cart: CartDraft = { items, updatedAt };
    // Diskon tambahan yang tidak sah (bukan bilangan bulat positif) dianggap tanpa diskon
    const discount = raw.extraDiscount;
    if (typeof discount === 'number' && Number.isInteger(discount) && discount > 0) cart.extraDiscount = discount;
    // Pelanggan yang tidak sah (bukan teks ID) dianggap Tanpa nama
    if (typeof raw.customerId === 'string' && raw.customerId) cart.customerId = raw.customerId;
    return cart;
  } catch {
    return EMPTY_CART;
  }
}
