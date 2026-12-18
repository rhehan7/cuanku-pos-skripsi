/**
 * Catatan kas di HP (SQLite, migrasi 8; Fitur 3 §3.6, Log Q-194, Q-196): Catat Pengeluaran, Catat Pemasukan, Pindah
 * Uang. Aturan isian di `domain/catatan-kas.ts` (diperiksa ulang di sini sebelum disimpan). Catatan tidak pernah dihapus:
 * salah catat → dibatalkan (status DIBATALKAN), keluar dari semua angka Laporan tetapi tetap tersimpan.
 */
import * as Crypto from 'expo-crypto';

import type { Account } from '@/domain/arus-kas';
import { cashEntryProblem, otherAccount, transferProblem, type CashEntry, type CashEntryInput } from '@/domain/catatan-kas';
import { getDb, stamp } from './database';
import type { CashEntryRow, SaveCashEntryResult } from './catatan-kas.shared';

export type { CashEntryRow, SaveCashEntryResult } from './catatan-kas.shared';

/** Awal hari (jam HP) dari tanggal yang dipilih: catatan dihitung di hari itu, tidak bergantung jam menyimpan. */
const dayStart = (day: Date) => new Date(day.getFullYear(), day.getMonth(), day.getDate());

interface DbRow {
  id: string;
  kind: CashEntry['kind'];
  category: CashEntry['category'];
  account: Account;
  to_account: Account | null;
  amount: number;
  entry_date: string;
  note: string;
  status: CashEntry['status'];
  created_at: string;
}

const toRow = (row: DbRow): CashEntryRow => ({
  id: row.id,
  kind: row.kind,
  category: row.category,
  account: row.account,
  toAccount: row.to_account ?? undefined,
  amount: row.amount,
  date: new Date(row.entry_date),
  note: row.note,
  status: row.status,
  createdAt: new Date(row.created_at),
});

const COLUMNS = 'id, kind, category, account, to_account, amount, entry_date, note, status, created_at';

/** Semua catatan (sah & dibatalkan) bertanggal sebelum `end`: Arus Kas butuh catatan lama untuk Saldo Awal. */
export function cashEntriesBefore(end: Date): CashEntryRow[] {
  return getDb().getAllSync<DbRow>(`SELECT ${COLUMNS} FROM cash_entries WHERE entry_date < ?`, [end.toISOString()]).map(toRow);
}

/** Catatan periode [from, to) untuk halaman Rincian, terbaru di atas. */
export function cashEntriesBetween(from: Date, to: Date): CashEntryRow[] {
  return getDb()
    .getAllSync<DbRow>(`SELECT ${COLUMNS} FROM cash_entries WHERE entry_date >= ? AND entry_date < ? ORDER BY entry_date DESC, created_at DESC`, [
      from.toISOString(),
      to.toISOString(),
    ])
    .map(toRow);
}

function insert(entry: { kind: CashEntry['kind']; category: string | null; account: Account; toAccount: Account | null; amount: number; date: Date; note: string }): string {
  const { now, deviceId } = stamp();
  const id = Crypto.randomUUID();
  getDb().runSync(
    `INSERT INTO cash_entries (id, kind, category, account, to_account, amount, entry_date, note, created_at, updated_at, device_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, entry.kind, entry.category, entry.account, entry.toAccount, entry.amount, dayStart(entry.date).toISOString(), entry.note.trim(), now, now, deviceId],
  );
  return id;
}

/** Simpan Catat Pengeluaran / Catat Pemasukan (diperiksa ulang dengan aturan form yang sama). */
export function addCashEntry(input: CashEntryInput & { account: Account }): SaveCashEntryResult {
  const problem = cashEntryProblem(input, new Date());
  if (problem) return { ok: false, ...problem };
  const id = insert({ kind: input.kind, category: input.category, account: input.account, toAccount: null, amount: input.amount, date: input.date as Date, note: input.note });
  return { ok: true, id };
}

/** Simpan Pindah Uang dari `from` ke akun yang lain (Q-196). */
export function addTransfer(input: { from: Account; amount: number; date: Date | null; note: string }): SaveCashEntryResult {
  const problem = transferProblem(input, new Date());
  if (problem) return { ok: false, ...problem };
  const id = insert({ kind: 'PINDAH', category: null, account: input.from, toAccount: otherAccount(input.from), amount: input.amount, date: input.date as Date, note: input.note });
  return { ok: true, id };
}

/** Batalkan catatan (salah catat): tetap tersimpan, keluar dari semua angka. false = tidak ada / sudah dibatalkan. */
export function cancelCashEntry(id: string, actor: string | null = null): boolean {
  const { now, deviceId } = stamp();
  const update = getDb().runSync("UPDATE cash_entries SET status = 'DIBATALKAN', cancelled_at = ?, actor = ?, updated_at = ?, device_id = ? WHERE id = ? AND status = 'VALID'", [
    now,
    actor,
    now,
    deviceId,
    id,
  ]);
  return update.changes > 0;
}
