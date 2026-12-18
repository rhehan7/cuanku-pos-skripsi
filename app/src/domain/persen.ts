/**
 * Keypad persen untuk Persentase MDR QRIS (spesifikasi C.3 pengecualian, D): angka dengan koma,
 * maksimal 2 angka di belakang koma, rentang 0–100. Murni tanpa UI.
 */
import { emptyEntry, type DigitKey, type JumlahEntry } from './jumlah';

export type PersenKey = DigitKey | ',' | 'hapus' | 'kosongkan';
export type PersenEntry = JumlahEntry;
export const emptyPersen: PersenEntry = emptyEntry;

const MAX_DECIMALS = 2;

export type PersenReject = 'komaSudahAda' | 'maksDesimal' | 'lebih100';

export interface PersenKeyResult {
  entry: PersenEntry;
  rejected?: PersenReject;
}

const ok = (text: string): PersenKeyResult => ({ entry: { text, replace: false } });

/** Isi field → nilai persen (mis. "0,3" → 0.3). Kosong = 0. */
export function persenValue(text: string): number {
  if (text === '') return 0;
  return Number(text.replace(',', '.')) || 0;
}

/** Proses satu tekanan tombol. */
export function applyPersenKey(entry: PersenEntry, key: PersenKey): PersenKeyResult {
  if (key === 'kosongkan') return { entry: emptyPersen };
  if (entry.replace) {
    if (key === 'hapus') return { entry: emptyPersen };
    return applyPersenKey(emptyPersen, key);
  }
  const t = entry.text;
  if (key === 'hapus') return ok(t.slice(0, -1));
  if (key === ',') {
    if (t.includes(',')) return { entry, rejected: 'komaSudahAda' };
    return ok((t === '' ? '0' : t) + ',');
  }
  const [, dec] = t.split(',');
  if (dec !== undefined && dec.length >= MAX_DECIMALS) return { entry, rejected: 'maksDesimal' };
  const next = t === '0' ? key : t + key;
  if (persenValue(next) > 100) return { entry, rejected: 'lebih100' };
  return ok(next);
}

/** Pesan tombol ditolak (Q-06): singkat + contoh (pola Q-20a). */
export function persenRejectMessage(reason: PersenReject): string {
  switch (reason) {
    case 'komaSudahAda':
      return 'Koma sudah ada. Contoh: 0,7 untuk 0,7%.';
    case 'maksDesimal':
      return 'Paling banyak 2 angka di belakang koma. Contoh: 0,75%.';
    case 'lebih100':
      return 'Persen paling besar 100.';
  }
}
