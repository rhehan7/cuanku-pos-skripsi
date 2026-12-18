/**
 * Tipe bersama data Rencana Belanja (Fitur 4) untuk versi HP (`belanja.ts`, SQLite) dan pratinjau web (`belanja.web.ts`).
 * Rencana, Sedang Belanja, dan Riwayat tidak mengubah stok; stok hanya berubah lewat Sesuaikan Stok → Barang Masuk (§4.0).
 */
import type { ProductUnit } from '@/domain/produk';

/** Satu produk di Rencana Belanja aktif (satu produk = satu baris, §4.1). */
export interface PlanItem {
  id: string;
  productId: string;
  name: string;
  unit: ProductUnit;
  /** pcs / gram. */
  target: number;
  /** Harga Beli Terakhir sekarang (Rupiah per pcs / per kg), untuk Estimasi Biaya. */
  lastPrice: number | null;
  /** Perkiraan Harga Beli dari user (Rupiah per pcs / per kg), hanya untuk produk tanpa Harga Beli Terakhir (Log Q-225). */
  estimatedPrice: number | null;
  stock: number;
  minStock: number;
}

/** Satu produk di Sedang Belanja atau Riwayat Belanja (§4.5, §4.6). */
export interface ShoppingItem {
  id: string;
  sessionId: string;
  productId: string;
  name: string;
  unit: ProductUnit;
  target: number;
  got: number;
  gotManual: boolean;
  /** Total Biaya Pembelian produk ini (Rupiah); null = belum diisi (tanpa Harga Beli Terakhir). */
  cost: number | null;
  costManual: boolean;
  /** Harga Beli Terakhir saat belanja dimulai. */
  lastPrice: number | null;
  /** Perkiraan Harga Beli yang dibawa dari Rencana (Log Q-324); dipakai hanya bila Harga Beli Terakhir belum ada. */
  estimatedPrice: number | null;
  /** Ditandai [Tidak dapat] (Log Q-208). */
  notObtained: boolean;
  /** Riwayat: sudah masuk stok lewat Barang Masuk yang masih Valid (dihitung dari riwayat stok, bukan disimpan). */
  inStock: boolean;
}

export interface ShoppingSession {
  id: string;
  status: 'SEDANG' | 'SELESAI' | 'DIBATALKAN';
  startedAt: string;
  finishedAt: string | null;
  /** Tempat belanja yang diisi saat Mulai Belanja (pratinjau Log Q-230); null = tidak diisi. */
  place: string | null;
  items: ShoppingItem[];
}

/** Perubahan satu kartu Sedang Belanja / Riwayat ([Simpan] kartu). */
export interface ShoppingItemPatch {
  target?: number;
  got: number;
  gotManual: boolean;
  cost: number | null;
  costManual: boolean;
}

/** Hasil [Masukkan semua ke stok] (Log Q-219): semua tersimpan, atau tidak ada yang berubah beserta alasannya. */
export type BulkStockResult = { ok: true; count: number } | { ok: false; message: string };

/**
 * [Mulai Belanja] (Log Q-237): produk Rencana yang dicentang (`planIds`) dan barang [Tidak dapat] dari kelompok berjalan
 * lain yang dipindah (`moveItemIds`), ke kelompok baru (`sessionId` null, dengan `place`) atau ke kelompok berjalan.
 */
export interface StartShoppingInput {
  planIds: readonly string[];
  moveItemIds?: readonly string[];
  sessionId?: string | null;
  place?: string | null;
}

/** Hasil [Mulai Belanja]: id kelompok tujuan (untuk langsung dibuka di tab Sedang Belanja). */
export type StartShoppingResult = { ok: true; sessionId: string } | { ok: false; message: string };

/** Hasil aksi yang bisa ditolak karena data berubah di halaman lain (jangan pernah diam: selalu ada pesan). */
export type ShoppingActionResult = { ok: true } | { ok: false; message: string };
