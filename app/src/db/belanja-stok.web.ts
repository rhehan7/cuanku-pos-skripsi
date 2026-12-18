/**
 * Versi web (pratinjau di browser saja) dari belanja-stok.ts: aturan "belum masuk stok" yang sama, dari localStorage
 * (Log Q-219: satu sumber kebenaran untuk Riwayat Belanja, Sesuaikan Stok, dan Hapus Produk).
 */
import type { ShoppingPlace } from '@/domain/produk-hapus';
import { getPref } from './prefs';

const read = <T>(key: string, fallback: T): T => {
  try {
    const raw = getPref(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
};

interface Item {
  id: string;
  sessionId: string;
  productId: string;
  notObtained: boolean;
}

/** Item tertunda: belanja Selesai, didapat, tanpa Barang Masuk Valid yang merujuknya. */
function pendingIds(): Set<string> {
  const sessions = new Map(read<{ id: string; status: string }[]>('db.shoppingSessions', []).map((session) => [session.id, session.status]));
  const stocked = new Set(
    read<{ shoppingItemId: string | null; status?: string }[]>('db.stockAdjustments', [])
      .filter((a) => a.shoppingItemId && a.status !== 'DIBATALKAN')
      .map((a) => a.shoppingItemId as string),
  );
  return new Set(
    read<Item[]>('db.shoppingItems', [])
      .filter((i) => sessions.get(i.sessionId) === 'SELESAI' && !i.notObtained && !stocked.has(i.id))
      .map((i) => i.id),
  );
}

export function shoppingPlacesFor(productId: string): ShoppingPlace[] {
  const out: ShoppingPlace[] = [];
  const sessions = new Map(read<{ id: string; status: string }[]>('db.shoppingSessions', []).map((session) => [session.id, session.status]));
  const items = read<Item[]>('db.shoppingItems', []).filter((i) => i.productId === productId);
  const pending = pendingIds();
  if (read<{ productId: string; archivedAt?: string }[]>('db.shoppingPlan', []).some((planItem) => planItem.productId === productId && !planItem.archivedAt)) out.push('rencana');
  if (items.some((i) => sessions.get(i.sessionId) === 'SEDANG')) out.push('sedang');
  if (items.some((i) => pending.has(i.id))) out.push('riwayat');
  return out;
}

export const shoppingItemPending = (itemId: string): boolean => pendingIds().has(itemId);

/** Nama belanja tempat satu produk sedang dibelanjakan / belum masuk stok (sama dengan versi HP, Log Q-312). */
export function shoppingGroupsFor(productId: string): { sedang: (string | null)[]; riwayat: (string | null)[] } {
  const sessions = new Map(read<{ id: string; status: string; place?: string | null }[]>('db.shoppingSessions', []).map((session) => [session.id, session]));
  const pending = pendingIds();
  const sedang = new Set<string | null>();
  const riwayat = new Set<string | null>();
  for (const item of read<Item[]>('db.shoppingItems', [])) {
    if (item.productId !== productId) continue;
    const session = sessions.get(item.sessionId);
    if (session?.status === 'SEDANG') sedang.add(session.place ?? null);
    if (pending.has(item.id)) riwayat.add(session?.place ?? null);
  }
  return { sedang: [...sedang], riwayat: [...riwayat] };
}

/** Tempat semua produk di alur belanja sekaligus (sama dengan versi HP, Log Q-305). */
export function shoppingPlaceMap(): Record<string, ShoppingPlace[]> {
  const out: Record<string, ShoppingPlace[]> = {};
  const add = (productId: string, place: ShoppingPlace) => {
    const list = (out[productId] ??= []);
    if (!list.includes(place)) list.push(place);
  };
  const sessions = new Map(read<{ id: string; status: string }[]>('db.shoppingSessions', []).map((session) => [session.id, session.status]));
  const pending = pendingIds();
  for (const planRow of read<{ productId: string; archivedAt?: string }[]>('db.shoppingPlan', [])) if (!planRow.archivedAt) add(planRow.productId, 'rencana');
  for (const item of read<Item[]>('db.shoppingItems', [])) {
    if (sessions.get(item.sessionId) === 'SEDANG') add(item.productId, 'sedang');
    if (pending.has(item.id)) add(item.productId, 'riwayat');
  }
  return out;
}

