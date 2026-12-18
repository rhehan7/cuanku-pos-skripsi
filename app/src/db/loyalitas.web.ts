/** Versi web (pratinjau di browser saja) dari loyalitas.ts: periode & transaksi di prefs (localStorage), aturan sama. */
import * as Crypto from 'expo-crypto';

import type { LoyaltyTx } from '@/domain/loyalitas';
import { periodProblem, periodStatus, type LoyaltyPeriod, type PeriodProblem, activeEditProblem, canDeletePeriod, canEditPeriod, type ActiveEditProblem } from '@/domain/loyalitas-periode';
import { listDebts } from './hutang';
import { getPref, setPref } from './prefs';

const read = <T>(key: string): T[] => {
  try {
    const raw = getPref(key);
    return raw ? (JSON.parse(raw) as T[]) : [];
  } catch {
    return [];
  }
};

/** Semua periode tersimpan, termasuk yang diarsip (Log Q-320): dipakai saat menulis ulang daftar supaya arsip tidak hilang. */
const storedPeriods = () => read<LoyaltyPeriod & { archivedAt?: string }>('db.loyaltyPeriods');

// Periode yang diarsip (dihapus user) tidak ikut, sama dengan versi HP
export const listPeriods = (): LoyaltyPeriod[] => storedPeriods().filter((period) => !period.archivedAt).sort((a, b) => a.start.localeCompare(b.start));

export function createPeriod(name: string, start: string, end: string): { ok: true; period: LoyaltyPeriod } | { ok: false; problem: PeriodProblem | 'NAMA_KOSONG' } {
  if (!name.trim()) return { ok: false, problem: 'NAMA_KOSONG' };
  const problem = periodProblem({ start, end }, listPeriods());
  if (problem) return { ok: false, problem };
  const period = { id: Crypto.randomUUID(), name: name.trim(), start, end };
  setPref('db.loyaltyPeriods', JSON.stringify([...storedPeriods(), period]));
  return { ok: true, period };
}

/** Ubah periode terakhir yang Belum Dimulai (sama dengan versi HP). */
export function updatePeriod(id: string, name: string, start: string, end: string): { ok: true } | { ok: false; problem: PeriodProblem | ActiveEditProblem | 'NAMA_KOSONG' | 'TIDAK_BISA_DIUBAH' } {
  if (!name.trim()) return { ok: false, problem: 'NAMA_KOSONG' };
  const all = listPeriods();
  const current = all.find((saved) => saved.id === id);
  // Periode terakhir yang Belum Dimulai atau Aktif (Log Q-318); Aktif: Tanggal Mulai terkunci, Selesai paling cepat hari ini
  const today = new Date();
  if (!current || !canEditPeriod(current, all, today)) return { ok: false, problem: 'TIDAK_BISA_DIUBAH' };
  const problem = (periodStatus(current, today) === 'AKTIF' ? activeEditProblem(current, { start, end }, today) : null) ?? periodProblem({ start, end }, all, id);
  if (problem) return { ok: false, problem };
  setPref('db.loyaltyPeriods', JSON.stringify(storedPeriods().map((period) => (period.id === id ? { ...period, name: name.trim(), start, end } : period))));
  return { ok: true };
}

/** Hapus periode (Log Q-320, sama dengan versi HP): diarsip, hanya periode terakhir yang Belum Dimulai. */
export function archivePeriod(id: string): boolean {
  const all = listPeriods();
  const current = all.find((saved) => saved.id === id);
  if (!current || !canDeletePeriod(current, all, new Date())) return false;
  const now = new Date().toISOString();
  setPref('db.loyaltyPeriods', JSON.stringify(storedPeriods().map((period) => (period.id === id ? { ...period, archivedAt: now } : period))));
  return true;
}

// Web (pratinjau, data kecil): semua transaksi dibaca; rumus domain menyaring sendiri. Parameter sama dengan versi HP
export function loyaltyTransactions(_period?: unknown, _customerId?: string | null): LoyaltyTx[] {
  return read<{
    id: string;
    number: string;
    customerId: string | null;
    createdAt: string;
    status: LoyaltyTx['status'];
    paymentMethod: LoyaltyTx['paymentMethod'];
    paymentStatus: LoyaltyTx['paymentStatus'];
    paidOffAt: string | null;
    total: number;
    profit: number;
  }>('db.transactions').map((t) => ({ ...t, createdAt: new Date(t.createdAt), paidOffAt: t.paidOffAt ? new Date(t.paidOffAt) : null }));
}

export const debtsByCustomer = (): Map<string, number> => new Map(listDebts().map((debt) => [debt.customerId, debt.remaining]));
