/** Versi web (pratinjau di browser saja) dari catatan-kas.ts: data di prefs (localStorage), aturan sama dengan versi HP. */
import * as Crypto from 'expo-crypto';

import { getPref, setPref } from '@/db/prefs';
import type { Account } from '@/domain/arus-kas';
import { cashEntryProblem, otherAccount, transferProblem, type CashEntry, type CashEntryInput } from '@/domain/catatan-kas';
import type { CashEntryRow, SaveCashEntryResult } from './catatan-kas.shared';

export type { CashEntryRow, SaveCashEntryResult } from './catatan-kas.shared';

const KEY = 'db.cashEntries';

interface Stored extends Omit<CashEntryRow, 'date' | 'createdAt'> {
  date: string;
  createdAt: string;
}

function stored(): Stored[] {
  try {
    const raw = getPref(KEY);
    return raw ? (JSON.parse(raw) as Stored[]) : [];
  } catch {
    return [];
  }
}

const toRow = (storedEntry: Stored): CashEntryRow => ({ ...storedEntry, date: new Date(storedEntry.date), createdAt: new Date(storedEntry.createdAt) });
const dayStart = (day: Date) => new Date(day.getFullYear(), day.getMonth(), day.getDate());

export function cashEntriesBefore(end: Date): CashEntryRow[] {
  return stored().map(toRow).filter((entry) => entry.date < end);
}

export function cashEntriesBetween(from: Date, to: Date): CashEntryRow[] {
  return stored()
    .map(toRow)
    .filter((entry) => entry.date >= from && entry.date < to)
    .sort((a, b) => b.date.getTime() - a.date.getTime() || b.createdAt.getTime() - a.createdAt.getTime());
}

function insert(entry: Omit<Stored, 'id' | 'createdAt' | 'status'>): string {
  const id = Crypto.randomUUID();
  setPref(KEY, JSON.stringify([...stored(), { ...entry, id, status: 'VALID', createdAt: new Date().toISOString() }]));
  return id;
}

export function addCashEntry(input: CashEntryInput & { account: Account }): SaveCashEntryResult {
  const problem = cashEntryProblem(input, new Date());
  if (problem) return { ok: false, ...problem };
  const id = insert({ kind: input.kind, category: input.category as CashEntry['category'], account: input.account, amount: input.amount, date: dayStart(input.date as Date).toISOString(), note: input.note.trim() });
  return { ok: true, id };
}

export function addTransfer(input: { from: Account; amount: number; date: Date | null; note: string }): SaveCashEntryResult {
  const problem = transferProblem(input, new Date());
  if (problem) return { ok: false, ...problem };
  const id = insert({ kind: 'PINDAH', category: null, account: input.from, toAccount: otherAccount(input.from), amount: input.amount, date: dayStart(input.date as Date).toISOString(), note: input.note.trim() });
  return { ok: true, id };
}

export function cancelCashEntry(id: string): boolean {
  const all = stored();
  const target = all.find((entry) => entry.id === id && entry.status === 'VALID');
  if (!target) return false;
  target.status = 'DIBATALKAN';
  setPref(KEY, JSON.stringify(all));
  return true;
}
