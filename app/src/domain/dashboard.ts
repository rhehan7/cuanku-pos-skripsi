/**
 * Isi Dashboard (spesifikasi B.2, Peta CMS): menu mana yang tampil menurut fitur yang aktif di CMS.
 * Murni tanpa UI.
 */
import type { ShoppingPlace } from './produk-hapus';

export type MenuId =
  | 'transaksi'
  | 'pesanan'
  | 'produk'
  | 'hutang'
  | 'rencana'
  | 'laporan'
  | 'loyalitas'
  | 'backup'
  | 'pengaturan';

/** Fitur yang bisa dimatikan lewat CMS. Kelola Produk & Stok dan Catat Transaksi selalu aktif (inti). */
export interface DashboardFeatures {
  laporan: boolean;
  rencana: boolean;
  loyalitas: boolean;
  hutang: boolean;
  /** Pesanan lewat WhatsApp (Log Q-294). */
  pesanan: boolean;
  backup: boolean;
  /** Menu Pengaturan Toko tersedia. */
  pengaturan: boolean;
}

export const ALL_FEATURES: DashboardFeatures = {
  laporan: true,
  rencana: true,
  loyalitas: true,
  hutang: true,
  pesanan: true,
  backup: true,
  pengaturan: true,
};

/**
 * Urutan menu: yang paling sering dipakai lebih dulu (Catat Transaksi = aksi utama, lalu stok dan hutang),
 * Pengaturan Toko paling akhir.
 */
// Rencana Belanja sebelum Hutang (pemilik 19/11/2026, Log Q-295): bertukar posisi (dan warna tile)
const ORDER: MenuId[] = ['transaksi', 'pesanan', 'produk', 'rencana', 'hutang', 'laporan', 'loyalitas', 'backup', 'pengaturan'];

/**
 * Menu yang tampil. `unpaidDebt` = total hutang yang belum lunas (Rupiah): menu Hutang tetap tampil walau
 * fitur Hutang dimatikan selama masih ada hutang belum lunas, supaya hutang lama tetap bisa dilunasi; setelah
 * semua lunas menu ikut hilang (Peta CMS, §2.12).
 */
export function dashboardMenus(features: DashboardFeatures, unpaidDebt: number, openOrders = 0): MenuId[] {
  return ORDER.filter((id) => {
    switch (id) {
      case 'transaksi':
      case 'produk':
        return true;
      case 'hutang':
        return features.hutang || unpaidDebt > 0;
      // Sama dengan Hutang: tetap tampil selama masih ada pesanan belum dibayar, supaya bisa dibayar / dibatalkan (Log Q-294)
      case 'pesanan':
        return features.pesanan || openOrders > 0;
      default:
        return features[id];
    }
  });
}

/**
 * Keterangan tile Rencana Belanja (pemilik 20/11/2026, Log Q-326): banyak produk di setiap tab, satu baris per tab yang
 * berisi, urut seperti tabnya: "2 direncanakan" (Rencana), "3 sedang dibeli" (Sedang Belanja), "1 belum masuk stok"
 * (Riwayat). Dihitung per produk dari tanda yang sama dengan tab Stok Menipis (`shoppingPlaceMap`); semua kosong →
 * tanpa keterangan (Log Q-397).
 */
export function shoppingTileCaption(places: Record<string, readonly ShoppingPlace[]>): string | undefined {
  const count = (place: ShoppingPlace) => Object.values(places).filter((list) => list.includes(place)).length;
  const [planned, shopping, pending] = [count('rencana'), count('sedang'), count('riwayat')];
  const lines = [planned > 0 && `${planned} direncanakan`, shopping > 0 && `${shopping} sedang dibeli`, pending > 0 && `${pending} belum masuk stok`].filter(Boolean);
  return lines.length ? lines.join('\n') : undefined;
}

/**
 * Keterangan tile Kelola Produk & Stok (pemilik 19/11/2026, Log Q-302): "n stok menipis" lalu "n stok habis" di baris
 * berikutnya; tanpa keduanya (termasuk belum ada produk) tanpa keterangan (Log Q-397, menggantikan "Stok aman").
 */
export function productTileCaption(data: { lowStock: number; outOfStock: number }): string | undefined {
  const lines = [data.lowStock > 0 && `${data.lowStock} stok menipis`, data.outOfStock > 0 && `${data.outOfStock} stok habis`].filter(Boolean);
  return lines.length ? lines.join('\n') : undefined;
}
