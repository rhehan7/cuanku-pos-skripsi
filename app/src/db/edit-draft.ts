/**
 * Draf Edit Transaksi (T-14, Log Q-174): isi transaksi yang sedang diedit, bentuknya sama dengan draf keranjang supaya
 * Isi Jumlah dan halaman pilih produk bisa dipakai ulang. Disimpan terpisah dari keranjang Catat Transaksi (yang mungkin
 * sedang berisi) di penyimpanan kecil yang sama (prefs: SQLite di HP, localStorage di pratinjau web). Hanya satu
 * transaksi diedit pada satu waktu; dihapus saat disimpan atau tidak jadi diedit.
 */
import { draftFromTransaction } from '@/domain/edit-transaksi';
import { parseCart, type CartDraft } from '@/domain/keranjang';
import { getPref, removePref, setPref } from './prefs';
import type { SavedTransaction } from './transaksi-baca.shared';

const KEY = 'transaksi.edit';

/** Draf edit transaksi `txId`; null bila tidak ada (atau draf milik transaksi lain). */
export function loadEditCart(txId: string): CartDraft | null {
  try {
    const raw = getPref(KEY);
    if (!raw) return null;
    const stored = JSON.parse(raw) as { txId?: string; cart?: unknown };
    return stored.txId === txId ? parseCart(JSON.stringify(stored.cart ?? {})) : null;
  } catch {
    return null;
  }
}

export function saveEditCart(txId: string, cart: CartDraft): void {
  setPref(KEY, JSON.stringify({ txId, cart }));
}

export function clearEditCart(): void {
  removePref(KEY);
}

/** Draf transaksi ini bila sudah ada (mis. kembali dari Isi Jumlah), atau draf baru dari isi tersimpan. */
export function startEdit(tx: SavedTransaction): CartDraft {
  const existing = loadEditCart(tx.id);
  if (existing) return existing;
  const cart = draftFromTransaction({ items: tx.items, customerId: tx.customer?.id ?? null, extraDiscount: tx.extraDiscount }, new Date());
  saveEditCart(tx.id, cart);
  return cart;
}

/** Jumlah tiap produk di transaksi tersimpan: stok yang "sudah dipegang" transaksi ini, ikut tersedia saat diedit. */
export const heldQty = (tx: Pick<SavedTransaction, 'items'> | null, productId: string) => tx?.items.find((item) => item.productId === productId)?.qty ?? 0;
