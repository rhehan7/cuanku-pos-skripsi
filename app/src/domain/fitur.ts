/**
 * Pengaturan fitur dari CMS Web (Peta CMS) dan dampaknya di aplikasi: menu Dashboard dan bagian Pengaturan Toko.
 * Murni tanpa UI. Kunci sama dengan enum `feature_key` di server (cms/src/lib/features.ts).
 */
import type { DashboardFeatures } from './dashboard';

export const CMS_FEATURE_KEYS = [
  'laporan',
  'rencana_belanja',
  'loyalitas',
  'hutang',
  'pesanan',
  'qris',
  'menu_pembulatan',
  'menu_cara_hitung_grosir',
  'menu_nota_printer',
  'menu_tampilan',
] as const;
export type CmsFeatureKey = (typeof CMS_FEATURE_KEYS)[number];
export type CmsFeatures = Record<CmsFeatureKey, boolean>;

/** Nama fitur untuk user (sama dengan nama menu yang mereka lihat). */
export const CMS_FEATURE_LABEL: Record<CmsFeatureKey, string> = {
  laporan: 'Laporan',
  rencana_belanja: 'Rencana Belanja',
  loyalitas: 'Loyalitas',
  hutang: 'Hutang',
  pesanan: 'Pesanan',
  qris: 'Pembayaran QRIS',
  menu_pembulatan: 'Pengaturan pembulatan harga',
  menu_cara_hitung_grosir: 'Pengaturan cara hitung grosir',
  menu_nota_printer: 'Pengaturan nota dan printer',
  menu_tampilan: 'Pilihan Tampilan',
};

/** Paling banyak sekian fitur disebut namanya; lebih dari itu cukup jumlahnya (toast tetap singkat). */
const MAX_NAMED = 2;

/**
 * Pemberitahuan U-04 saat pengaturan fitur dari CMS berubah: menyebut apa yang berubah, supaya menu yang hilang
 * atau muncul tidak membingungkan, mis. "Pengaturan fitur diperbarui: Laporan tidak tersedia lagi."
 */
export function pesanFiturBerubah(before: CmsFeatures, after: CmsFeatures): string {
  const changed = CMS_FEATURE_KEYS.filter((key) => before[key] !== after[key]);
  const head = 'Pengaturan fitur diperbarui';
  if (changed.length === 0) return `${head}.`;
  if (changed.length > MAX_NAMED) return `${head}: ${changed.length} fitur berubah. Lihat menu yang tersedia di Dashboard.`;
  const parts = changed.map((feature) => `${CMS_FEATURE_LABEL[feature]} ${after[feature] ? 'sekarang tersedia' : 'tidak tersedia lagi'}`);
  return `${head}: ${parts.join(', ')}.`;
}

/** Toko baru: semua fitur aktif. */
export const ALL_CMS_FEATURES = Object.fromEntries(CMS_FEATURE_KEYS.map((key) => [key, true])) as CmsFeatures;

/**
 * Baca pengaturan fitur kiriman server. Kunci yang tidak dikirim dianggap aktif (sama dengan server: fitur tanpa
 * baris = aktif); kunci yang tidak dikenal aplikasi versi ini diabaikan.
 */
export function parseCmsFeatures(raw: unknown): CmsFeatures {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return Object.fromEntries(CMS_FEATURE_KEYS.map((key) => [key, obj[key] !== false])) as CmsFeatures;
}

/** Menu Dashboard. Backup & Restore dan Pengaturan Toko belum diatur CMS, jadi selalu tersedia. */
export function toDashboardFeatures(features: CmsFeatures): DashboardFeatures {
  return {
    laporan: features.laporan,
    rencana: features.rencana_belanja,
    loyalitas: features.loyalitas,
    hutang: features.hutang,
    pesanan: features.pesanan,
    backup: true,
    pengaturan: true,
  };
}

export interface SettingsMenus {
  tampilan: boolean;
  pembulatan: boolean;
  grosir: boolean;
  notaPrinter: boolean;
  /** Gambar QRIS + MDR: tanpa cara bayar QRIS tidak ada yang perlu diatur. */
  qris: boolean;
}

/** Bagian Pengaturan Toko yang tampil. Pengaturan yang disembunyikan tetap berlaku dengan nilai terakhir. */
export function settingsMenus(features: CmsFeatures): SettingsMenus {
  return {
    tampilan: features.menu_tampilan,
    pembulatan: features.menu_pembulatan,
    grosir: features.menu_cara_hitung_grosir,
    notaPrinter: features.menu_nota_printer,
    qris: features.qris,
  };
}

const SETTINGS_LABEL: Record<keyof SettingsMenus, string> = {
  tampilan: 'Tampilan',
  pembulatan: 'Pembulatan harga',
  grosir: 'Cara hitung harga grosir',
  notaPrinter: 'Nota dan printer',
  qris: 'QRIS',
};

/** Nama bagian Pengaturan Toko yang dimatikan tim Cuanku, untuk dijelaskan ke user (bukan hilang diam-diam). */
export function hiddenSettings(features: CmsFeatures): string[] {
  const menus = settingsMenus(features);
  return (Object.keys(SETTINGS_LABEL) as (keyof SettingsMenus)[]).filter((menu) => !menus[menu]).map((menu) => SETTINGS_LABEL[menu]);
}
