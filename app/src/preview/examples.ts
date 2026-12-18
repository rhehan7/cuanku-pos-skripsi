/**
 * Data contoh pratinjau (Log Q-340, Q-378): dipindah dari halaman aplikasi supaya tidak ikut paket build UAT/pilot.
 * Dipakai halaman aplikasi lewat `preview?.…` (lihat `build/preview.ts`).
 */
import { saveCart } from '@/db/keranjang';
import { loadPriceSettings } from '@/db/pengaturan';
import { listProducts } from '@/db/produk';
import { ALL_FEATURES, type DashboardFeatures } from '@/domain/dashboard';
import type { CalcMode } from '@/domain/harga-paket';
import { itemPrice } from '@/domain/harga-item';
import { tapStep, type CartDraft, type CartItem } from '@/domain/keranjang';
import { sortByName, type Product, type ProductUnit } from '@/domain/produk';
import type { PendingPurchase } from '@/domain/sesuaikan-stok';
import type { ShoppingPlace } from '@/domain/produk-hapus';
import type { TodayData } from '@/components/TodaySummary';

/** P-05: kategori tambahan supaya daftar lebih dari 8 dan kolom cari muncul (Log Q-51). */
export const CONTOH_KATEGORI = ['Bumbu Dapur', 'Roti & Kue', 'Susu & Olahan', 'Perlengkapan Mandi', 'Obat-obatan', 'Alat Tulis', 'Es Krim', 'Gas & Air Galon'];

/** U-01 keadaan contoh (brief 5.1): semua fitur aktif; belum ada transaksi; kartu Hutang ada/tidak; Laporan mati. */
export type DashboardExample = 'normal' | 'kosong' | 'laporanMati' | 'hutangMatiAda' | 'hutangMatiLunas';
export const DASHBOARD_EXAMPLES: Record<DashboardExample, { label: string; description: string; features: DashboardFeatures; data: TodayData }> = {
  normal: {
    label: 'Semua fitur aktif (data HP ini)',
    description: 'Penjualan, jumlah transaksi, hutang, dan stok menipis dari data sungguhan di HP ini.',
    features: ALL_FEATURES,
    data: { sales: 1250000, transactions: 37, lowStock: 4, outOfStock: 0, unpaidDebt: 412000 },
  },
  kosong: {
    label: 'Belum ada transaksi hari ini',
    description: 'Toko baru buka.',
    features: ALL_FEATURES,
    data: { sales: 0, transactions: 0, lowStock: 0, outOfStock: 0, unpaidDebt: 0 },
  },
  laporanMati: {
    label: 'Laporan dimatikan (CMS)',
    description: 'Menu Laporan hilang; ringkasan tidak membuka laporan.',
    features: { ...ALL_FEATURES, laporan: false },
    data: { sales: 1250000, transactions: 37, lowStock: 4, outOfStock: 0, unpaidDebt: 412000 },
  },
  hutangMatiAda: {
    label: 'Hutang dimatikan, masih ada hutang',
    description: 'Menu Hutang tetap ada sampai semua hutang lama lunas.',
    features: { ...ALL_FEATURES, hutang: false },
    data: { sales: 1250000, transactions: 37, lowStock: 4, outOfStock: 0, unpaidDebt: 15000 },
  },
  hutangMatiLunas: {
    label: 'Hutang dimatikan, semua lunas',
    description: 'Menu Hutang hilang.',
    features: { ...ALL_FEATURES, hutang: false },
    data: { sales: 1250000, transactions: 37, lowStock: 0, outOfStock: 0, unpaidDebt: 0 },
  },
};

/** P-01 keadaan contoh: `hp` = data sungguhan di HP ini, selainnya produk contoh di layar saja. */
export type ProductExample = 'hp' | 'berisi' | 'aman' | 'kosong' | 'rencanaMati' | 'belanja';

/** Contoh produk: mencakup ketiga status dan stok berat dengan pecahan (§1.1). */
const CONTOH: Product[] = [
  { id: '1', name: 'Air Mineral 600 ml', category: 'Minuman', unit: 'pcs', price: 3500, stock: 48, minStock: 12, barcode: '8992760221028' },
  { id: '2', name: 'Beras Pandan Wangi', category: 'Sembako', unit: 'kg', price: 14000, stock: 23500, minStock: 10000 },
  { id: '3', name: 'Chitato Sapi Panggang 68 g', category: 'Makanan Ringan', unit: 'pcs', price: 11000, stock: 12, minStock: 4 },
  { id: '4', name: 'Gula Pasir', category: 'Sembako', unit: 'kg', price: 17000, stock: 4000, minStock: 10000 },
  { id: '5', name: 'Indomie Goreng', category: 'Sembako', unit: 'pcs', price: 3500, stock: 0, minStock: 20, barcode: '089686010947' },
  { id: '6', name: 'Kopi ABC Susu', category: 'Minuman', unit: 'pcs', price: 2000, stock: 25, minStock: 10, barcode: '8991002101234' },
  { id: '7', name: 'Kopi Kapal Api Mix', category: 'Minuman', unit: 'pcs', price: 1500, stock: 3, minStock: 10 },
  { id: '8', name: 'Minyak Goreng 1 Liter', category: 'Sembako', unit: 'pcs', price: 21000, stock: 6, minStock: 5 },
  { id: '9', name: 'Rokok Filter 12', category: 'Rokok', unit: 'pcs', price: 26000, stock: 15, minStock: 5 },
  { id: '10', name: 'Sabun Cuci Piring 400 ml', category: 'Kebutuhan Rumah', unit: 'pcs', price: 9500, stock: 2, minStock: 4 },
  { id: '11', name: 'Teh Botol 450 ml', category: 'Minuman', unit: 'pcs', price: 5000, stock: 24, minStock: 12 },
  { id: '12', name: 'Telur Ayam', category: 'Sembako', unit: 'kg', price: 28000, stock: 4200, minStock: 5000 },
  { id: '13', name: 'Tepung Terigu', category: 'Sembako', unit: 'kg', price: 12500, stock: 750, minStock: 2000 },
];

export const PRODUCT_EXAMPLES = {
  products: CONTOH,
  /** "Semua stok aman": stok setiap produk dinaikkan di atas stok minimum. */
  safe: CONTOH.map((p) => ({ ...p, stock: Math.max(p.stock, p.minStock + (p.unit === 'kg' ? 2000 : 5)) })),
  /**
   * Alur belanja untuk mencoba Hapus Produk (P-07): tempat belanja produk contoh. Sabun = Sedang Belanja, Kopi Kapal Api =
   * Riwayat, Minyak Goreng = keduanya (belanja lalu belum disesuaikan + belanja baru berjalan), Beras = semua alasan; ketiga
   * yang pertama stoknya 0 supaya alasannya tampil sendiri.
   */
  shopping: CONTOH.map((p) => (['10', '7', '8'].includes(p.id) ? { ...p, stock: 0 } : p)),
  shoppingPlaces: { '10': ['sedang'], '7': ['riwayat'], '8': ['sedang', 'riwayat'], '2': ['rencana', 'sedang', 'riwayat'] } as Record<string, ShoppingPlace[]>,
};

/**
 * T-05: keranjang contoh dari 3 produk pertama yang berstok, supaya semua keadaan baris terlihat: cara hitung bukan bawaan
 * (label "✓ …"), harga sendiri lebih murah (harga dicoret), dan baris biasa.
 */
export function exampleCart(): CartDraft {
  const settings = loadPriceSettings();
  const other = settings.defaultMode === 'sisa' ? 'semua' : 'sisa';
  const picked = sortByName(listProducts()).filter((p) => p.stock > 0).slice(0, 3);
  const items = picked.map<CartItem>((p, i) => {
    const qty = Math.min(p.stock, p.unit === 'kg' ? 600 : 13);
    const item: CartItem = { productId: p.id, qty, mode: i === 0 ? other : settings.defaultMode };
    if (i !== 1) return item;
    const calc = itemPrice(item, p.unit, p.price, [], settings).calc;
    return calc > 500 ? { ...item, customPrice: calc - 500 } : item;
  });
  return { items, updatedAt: new Date().toISOString() };
}

/**
 * T-01 "draf kemarin": isi keranjang yang ada (atau 2 produk pertama yang berstok) ditandai tersimpan kemarin jam 20.00,
 * supaya dialog Lanjutkan / Kosongkan muncul.
 */
export function yesterdayDraft(cart: CartDraft, mode: CalcMode): CartDraft {
  const at = new Date();
  at.setDate(at.getDate() - 1);
  at.setHours(20, 0, 0, 0);
  const items = cart.items.length
    ? cart.items
    : sortByName(listProducts())
        .filter((p) => p.stock >= tapStep(p))
        .slice(0, 2)
        .map((p) => ({ productId: p.id, qty: tapStep(p), mode }));
  const draft = { items, updatedAt: at.toISOString() };
  saveCart(draft);
  return draft;
}

/**
 * Belanja contoh khusus Pratinjau (P-08/P-10/P-11, `contoh=1` / `riwayat=1`): supaya dialog dan mode Riwayat bisa dilihat
 * tanpa belanja sungguhan. Di luar Pratinjau, belanja tertunda dibaca dari Riwayat Belanja (`pendingPurchases`, Fitur 4).
 */
export function examplePurchases(unit: ProductUnit): PendingPurchase[] {
  const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
  return unit === 'kg'
    ? [
        { id: 'contoh-1', date: daysAgo(3), qty: 8000, totalCost: 112000 },
        { id: 'contoh-2', date: daysAgo(1), qty: 5000, totalCost: 70000 },
      ]
    : [
        { id: 'contoh-1', date: daysAgo(3), qty: 50, totalCost: 95000 },
        { id: 'contoh-2', date: daysAgo(1), qty: 24, totalCost: 45600 },
      ];
}
