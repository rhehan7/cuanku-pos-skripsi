/** Versi web (pratinjau di browser saja) dari pesanan.ts: data di prefs (localStorage), aturan sama dengan versi HP. */
import type { Order } from '@/domain/pesanan';
import { getPref, removePref, setPref } from './prefs';

const KEY = 'db.orders';

type Status = 'MENUNGGU' | 'DIBAYAR' | 'DIBATALKAN';
interface Stored extends Order {
  status: Status;
  transactionId?: string | null;
}

function stored(): Stored[] {
  try {
    const list = JSON.parse(getPref(KEY) ?? '[]') as Stored[];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}
const write = (list: Stored[]) => setPref(KEY, JSON.stringify(list));

// Pindahan sekali dari penyimpanan pratinjau (sama dengan versi HP)
function importPreviewOrders(): void {
  const raw = getPref('pratinjau.pesanan');
  if (!raw) return;
  try {
    const old = JSON.parse(raw) as Order[];
    if (Array.isArray(old)) write([...stored(), ...old.map((order) => ({ ...order, status: 'MENUNGGU' as const }))]);
  } catch {
    // Data pratinjau rusak: diabaikan
  }
  removePref('pratinjau.pesanan');
}

const open = () => {
  importPreviewOrders();
  return stored().filter((order) => order.status === 'MENUNGGU');
};

export function listOrders(): Order[] {
  return open().sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}

export function getOrder(id: string): Order | null {
  return open().find((debt) => debt.id === id) ?? null;
}

export function countOpenOrders(): number {
  return open().length;
}

export function orderNumbersWithPrefix(prefix: string): string[] {
  return stored()
    .map((order) => order.number)
    .filter((number) => number.startsWith(prefix));
}

export function saveOrder(order: Order): void {
  const list = stored();
  const index = list.findIndex((saved) => saved.id === order.id);
  const now = new Date().toISOString();
  if (index < 0) write([...list, { ...order, status: 'MENUNGGU', updatedAt: now }]);
  else if (list[index].status === 'MENUNGGU') {
    list[index] = { ...list[index], ...order, number: list[index].number, createdAt: list[index].createdAt, updatedAt: now };
    write(list);
  }
}

export function cancelOrder(id: string): void {
  write(stored().map((order) => (order.id === id && order.status === 'MENUNGGU' ? { ...order, status: 'DIBATALKAN', updatedAt: new Date().toISOString() } : order)));
}

/** Pesanan dibayar oleh transaksi `transactionId` (dipanggil dari simpan penjualan versi web). */
export function markOrderPaid(id: string, transactionId: string): void {
  write(stored().map((order) => (order.id === id && order.status === 'MENUNGGU' ? { ...order, status: 'DIBAYAR', transactionId, updatedAt: new Date().toISOString() } : order)));
}
