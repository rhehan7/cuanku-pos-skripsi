/**
 * Cadangan otomatis harian tahap 1 (Fitur 6, spesifikasi 6.1 "Jadwal", Log Q-222 no.3): sakelar di Pengaturan Toko, bawaan
 * MATI; bila menyala, salinan dibuat di HP sekali tiap malam saat aplikasi ditinggalkan mulai pukul 20.55, atau saat aplikasi
 * dibuka bila salinan malam kemarin terlewat (Log Q-418, Q-419, Q-421, aturan di `autoBackupDue`). Tanpa tugas latar yang
 * terus berjalan (aturan hemat). Satu salinan per hari, 3 hari terakhir disimpan (cadangan.ts membuang sisanya).
 * Versi web (pratinjau browser) tidak membuat file: lihat cadangan-otomatis.web.ts.
 */
import { autoBackupDue, type AutoBackupEvent } from '@/domain/backup';
import { latestEveningBackup } from '@/domain/backup-malam';
import { notaStoreName } from '@/domain/nota';
import { savedCmsStoreName } from '@/sync/StoreLink';
import { createBackup, lastAutoBackupAt, pruneAutoBackups } from './cadangan';
import { logAppError } from './catatan-kesalahan';
import { loadNotaSettings } from './pengaturan';
import { getPref, removePref, setPref } from './prefs';

// Diawali "setting." supaya ikut dicadangkan dan dipulihkan bersama pengaturan toko lain (backup-isi.ts)
const KEY = 'setting.cadangan-otomatis';

// Milik HP ini (tanpa awalan "setting.", tidak ikut file cadangan): sejak kapan sakelar menyala, dan waktu salinan malam
// terakhir (Log Q-420), untuk menilai "semalam backup berjalan atau tidak"
const ENABLED_SINCE_KEY = 'cadangan.otomatis-sejak';
const LAST_EVENING_KEY = 'cadangan.malam-terakhir';

export const isAutoBackupOn = (): boolean => getPref(KEY) === '1';

export function setAutoBackupOn(isOn: boolean): void {
  if (isOn) {
    setPref(KEY, '1');
    setPref(ENABLED_SINCE_KEY, new Date().toISOString());
  } else {
    removePref(KEY);
    removePref(ENABLED_SINCE_KEY);
  }
}

/**
 * Sejak kapan backup otomatis menyala; null bila mati. Sakelar yang menyala sebelum catatan ini ada dianggap baru menyala
 * sekarang (dicatat saat pertama dibaca), supaya pemberitahuan "semalam tidak berjalan" tidak muncul untuk malam sebelum
 * fitur backup malam ada.
 */
export function autoBackupEnabledSince(): Date | null {
  if (!isAutoBackupOn()) return null;
  const saved = getPref(ENABLED_SINCE_KEY);
  if (saved) return new Date(saved);
  const now = new Date();
  setPref(ENABLED_SINCE_KEY, now.toISOString());
  return now;
}

/**
 * Waktu salinan malam terakhir (dari tugas latar atau saat aplikasi ditinggalkan); belum pernah → null. Juga dinilai dari
 * waktu backup otomatis terakhir (Log Q-542), supaya salinan malam yang tercatat di Riwayat backup tidak pernah dianggap
 * "tidak berjalan" walau tanda khususnya tidak tersimpan.
 */
export function lastEveningBackupAt(): Date | null {
  const saved = getPref(LAST_EVENING_KEY);
  return latestEveningBackup(saved ? new Date(saved) : null, lastAutoBackupAt());
}

/** Nama toko untuk nama folder Google Drive & isi cadangan: nama di nota, atau nama toko dari CMS (sama di semua pemicu). */
export const backupStoreName = (): string => notaStoreName(loadNotaSettings().name, savedCmsStoreName());

// Penjaga supaya dua pemicu yang hampir bersamaan (aplikasi dibuka + kembali aktif) tidak membuat dua cadangan
let isRunning = false;

/**
 * Buat cadangan otomatis bila sakelarnya menyala dan hari ini belum ada. Gagal (mis. memori HP penuh) tidak mengganggu user:
 * dicatat di catatan galat dan dicoba lagi saat aplikasi dibuka berikutnya. Hasil: true bila cadangan dibuat.
 */
export async function runAutoBackupIfDue(storeName: string | null, trigger: AutoBackupEvent = 'buka', now = new Date()): Promise<boolean> {
  if (isRunning || !autoBackupDue(isAutoBackupOn(), lastAutoBackupAt(), now, trigger)) return false;
  isRunning = true;
  try {
    await createBackup('otomatis', storeName);
    // Tanda salinan malam ditulis langsung sesudah file backup jadi, sebelum membuang salinan lama (Log Q-542): dulu urutannya
    // terbalik, dan tugas latar yang terhenti saat membuang file lama meninggalkan backup tanpa tanda malam
    if (trigger !== 'buka') setPref(LAST_EVENING_KEY, now.toISOString());
  } catch (error) {
    logAppError('lainnya', error, 'cadangan otomatis');
    isRunning = false;
    return false;
  }
  // Langkah terakhir dan boleh gagal: backup hari ini sudah tersimpan utuh, salinan lama dibuang lagi pada backup berikutnya
  try {
    pruneAutoBackups();
  } catch (error) {
    logAppError('lainnya', error, 'membuang cadangan otomatis lama');
  } finally {
    isRunning = false;
  }
  return true;
}
