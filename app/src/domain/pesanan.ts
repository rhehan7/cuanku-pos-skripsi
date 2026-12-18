/**
 * Pesanan (pratinjau, ide pemilik 18/11/2026, Log Q-285): pelanggan memesan lewat WhatsApp, kasir membuat nota pesanan
 * sebelum pelanggan membayar. Pesanan = isi keranjang yang disimpan atas nama pelanggan: belum dibayar, stok belum
 * berkurang, belum dihitung penjualan. Saat dibayar, isinya masuk keranjang lalu disimpan lewat Pembayaran seperti biasa.
 */
import type { CartItem } from './keranjang';
import { twoDigits as two } from './tanggal';

/** Satu baris nota pesanan: harga dicatat saat pesanan dibuat (yang dikirim ke pelanggan). */
export interface OrderLine {
  name: string;
  /** Jumlah yang sudah diformat, mis. "2 pcs", "½ kg". */
  qtyText: string;
  /** Harga akhir baris (Rp). */
  amount: number;
}

export interface Order {
  id: string;
  /** Nomor tampilan "PSN-YYMMDD-NN" (terpisah dari ID, siap sinkronisasi). */
  number: string;
  customerId: string;
  customerName: string;
  /** Isi keranjang saat dipesan, dipakai lagi saat dibayar. */
  items: CartItem[];
  extraDiscount?: number;
  lines: OrderLine[];
  total: number;
  createdAt: string;
  /** Terakhir diubah (pesanan ditambah/dikurangi lewat [Ubah Pesanan]). */
  updatedAt?: string;
}


/**
 * Gabungan isi pesanan lama + barang baru (pelanggan yang sama memesan lagi sebelum membayar, pemilik 19/11/2026). Satu
 * produk selalu satu baris (§2.1): jumlahnya dijumlahkan, cara hitung baris pertama dipakai. Bila salah satunya memakai harga
 * sendiri, harga gabungannya = jumlah harga kedua bagian, jadi harga yang sudah disepakati tetap. Dulu baris seperti itu
 * dibiarkan dua, sehingga mengubah jumlahnya menggandakan barang dan stok bisa salah (audit 07/12/2026, A6). Urutan: barang
 * pesanan lama dulu. `priceOf` = harga akhir satu baris.
 */
export function mergeOrderItems(previous: readonly CartItem[], added: readonly CartItem[], priceOf: (item: CartItem) => number): CartItem[] {
  const merged: CartItem[] = [];
  for (const item of [...previous, ...added]) {
    const index = merged.findIndex((other) => other.productId === item.productId);
    if (index < 0) {
      merged.push({ ...item });
      continue;
    }
    const same = merged[index];
    const hasOwnPrice = same.customPrice !== undefined || item.customPrice !== undefined;
    merged[index] = { ...same, qty: same.qty + item.qty, ...(hasOwnPrice ? { customPrice: priceOf(same) + priceOf(item) } : {}) };
  }
  return merged;
}

/**
 * Isi pesanan dengan harga yang tertulis di notanya ("Harga mengikuti nota ini", audit 07/12/2026, A2): barang yang harganya
 * sekarang berbeda (harga jual / harga paket diubah sesudah nota dikirim) memakai harga nota sebagai harga sendiri; yang masih
 * sama dibiarkan. `priceNow` = harga baris itu sekarang, null = produknya sudah dihapus. Baris nota berpasangan dengan isi
 * pesanan menurut urutannya (disimpan bersama); pesanan lama yang jumlah barisnya berbeda memakai harga sekarang.
 */
export function itemsAtNotaPrice(order: Pick<Order, 'items' | 'lines'>, priceNow: (item: CartItem) => number | null): CartItem[] {
  if (order.lines.length !== order.items.length) return order.items.map((item) => ({ ...item }));
  return order.items.map((item, index) => {
    const agreed = order.lines[index].amount;
    const now = priceNow(item);
    return now === null || now === agreed ? { ...item } : { ...item, customPrice: agreed };
  });
}

/** Awalan nomor pesanan hari itu menurut jam HP: "PSN-YYMMDD-". */
export const orderNumberPrefix = (now: Date) => `PSN-${two(now.getFullYear() % 100)}${two(now.getMonth() + 1)}${two(now.getDate())}-`;

/**
 * Nomor pesanan berikutnya hari itu: PSN-YYMMDD-01, -02, … dari SEMUA nomor yang sudah dipakai hari itu (termasuk
 * pesanan yang sudah dibayar / dibatalkan), supaya nomor tidak pernah terpakai dua kali.
 */
export function nextOrderNumber(now: Date, usedNumbers: readonly string[]): string {
  const prefix = orderNumberPrefix(now);
  const used = usedNumbers.filter((number) => number.startsWith(prefix)).map((number) => Number(number.slice(prefix.length)) || 0);
  return prefix + two(Math.max(0, ...used) + 1);
}

/**
 * Teks yang ikut terkirim bersama gambar nota pesanan di chat WhatsApp pelanggan (Log Q-384), bunyi dari pemilik
 * (27/11/2026): "Halo Pa/Bu Dewi Lestari, ini nota belanja yang dipesan di Toko Mashuri ya. Terima kasih!". Tanpa nama toko →
 * tanpa "di …".
 */
export function orderShareCaption(order: Pick<Order, 'customerName'>, storeName: string | null): string {
  const at = storeName ? ` di ${storeName}` : '';
  return `Halo Pa/Bu ${order.customerName}, ini nota belanja yang dipesan${at} ya. Terima kasih!`;
}
