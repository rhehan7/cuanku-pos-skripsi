/** Bentuk data catatan kas yang sama untuk versi HP (SQLite) dan versi web (pratinjau). */
import type { CashEntry, CashEntryField } from '@/domain/catatan-kas';

/** Catatan kas yang tersimpan, untuk Laporan dan halaman Rincian. */
export interface CashEntryRow extends CashEntry {
  id: string;
  note: string;
  createdAt: Date;
}

/** Gagal: kolom yang bermasalah + kalimat untuk user (ditampilkan di bawah kolom itu). */
export type SaveCashEntryResult = { ok: true; id: string } | { ok: false; field: CashEntryField; message: string };
