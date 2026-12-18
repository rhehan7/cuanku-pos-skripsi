/**
 * Hapus Produk (Fitur 1 §1.7): penghapusan berupa arsip. Produk hanya bisa dihapus bila stoknya 0 dan tidak sedang
 * dipakai di alur belanja; selain itu dialog "Produk Belum Bisa Dihapus" menyebut setiap alasannya beserta jalan keluarnya
 * dan tombol pintas ke halaman tempat masalahnya diselesaikan (Log Q-48).
 */
import { formatStock, type ProductUnit } from './produk';

/** Tempat produk masih dipakai di alur belanja (Fitur 4: Rencana Belanja, Sedang Belanja, Riwayat Belanja). */
export type ShoppingPlace = 'rencana' | 'sedang' | 'riwayat';

export interface DeleteCheck {
  unit: ProductUnit;
  /** pcs, atau gram untuk produk berat. */
  stock: number;
  shopping: readonly ShoppingPlace[];
}

/** Satu alasan belum bisa dihapus; `kind` menentukan tombol pintasnya. */
export interface DeleteBlocker {
  kind: 'stok' | ShoppingPlace;
  text: string;
}

const SHOPPING_REASON: Record<ShoppingPlace, string> = {
  rencana: 'Produk masih ada di Rencana Belanja. Keluarkan dulu dari Rencana Belanja.',
  sedang: 'Produk sedang dibelanjakan (Sedang Belanja). Selesaikan belanjanya dulu.',
  riwayat: 'Produk ada di Riwayat Belanja yang belum disesuaikan. Sesuaikan belanja itu dulu.',
};

/** Alasan produk belum bisa dihapus, urut seperti spesifikasi (stok dulu); kosong = boleh dihapus. */
export function deleteBlockers(check: DeleteCheck): DeleteBlocker[] {
  const reasons: DeleteBlocker[] = [];
  // Sisa stok dikeluarkan lewat Sesuaikan Stok supaya nilainya tercatat sebagai kerugian persediaan (§1.7)
  if (check.stock > 0) reasons.push({ kind: 'stok', text: `Stok masih ${formatStock(check)}. Kosongkan lewat Sesuaikan Stok terlebih dahulu.` });
  for (const place of ['rencana', 'sedang', 'riwayat'] as const) {
    if (check.shopping.includes(place)) reasons.push({ kind: place, text: SHOPPING_REASON[place] });
  }
  return reasons;
}
