/**
 * Riwayat backup di HP ini (Log Q-403): catatan tempat setiap salinan cadangan disimpan/dikirim, dan status "Backup terakhir"
 * untuk tile Dashboard & halaman Backup & Restore. Aturannya di `domain/backup-riwayat.ts`.
 *
 * Disimpan di pengaturan HP (kunci tanpa awalan "setting.", jadi tidak ikut file cadangan): riwayat milik HP ini, bukan data
 * toko. Hanya catatan: membuang catatan lama tidak menghapus file cadangannya.
 */
import { addRecord, parseHistory, type BackupPlace, type BackupRecord } from '@/domain/backup-riwayat';
import { LAST_AUTO_KEY, LAST_MANUAL_KEY } from './cadangan.shared';
import { getPref, setPref } from './prefs';

const HISTORY_KEY = 'cadangan.riwayat';

/**
 * Catatan terbaru dulu (paling banyak 30). Belum ada riwayat tetapi pernah backup manual sebelum fitur ini ada → satu
 * catatan lama "lewat menu Bagikan" (tujuannya tidak tercatat dulu), supaya "Backup terakhir" tidak tiba-tiba hilang.
 */
export function readBackupHistory(): BackupRecord[] {
  const records = parseHistory(getPref(HISTORY_KEY));
  if (records.length) return records;
  const legacy = getPref(LAST_MANUAL_KEY);
  return legacy ? [{ at: legacy, place: 'lainnya', isAuto: false }] : [];
}

/** Satu salinan cadangan baru saja disimpan/dikirim ke `place`. */
export function recordBackup(place: BackupPlace, isAuto: boolean, at = new Date()): void {
  setPref(HISTORY_KEY, JSON.stringify(addRecord(readBackupHistory(), { at: at.toISOString(), place, isAuto })));
}

/**
 * Bahan status backup (tile Dashboard dan halaman Backup & Restore wajib sama): riwayat + ada-tidaknya backup otomatis di HP
 * ini (salinan yang hanya di HP, Log Q-400). Dibaca lewat useFocusData, jadi bentuknya data biasa.
 */
export function readBackupSafety(): { records: BackupRecord[]; hasAutoBackupOnPhone: boolean } {
  return { records: readBackupHistory(), hasAutoBackupOnPhone: getPref(LAST_AUTO_KEY) !== null };
}
