/**
 * Tugas latar backup malam (pemilik 30/11/2026, Log Q-420, jam Q-422): saat aplikasi tertutup, Android membangunkan Cuanku
 * kira-kira tiap 15 menit (WorkManager lewat expo-background-task; jam pastinya ditentukan Android, dan hanya saat HP
 * tersambung internet: syarat bawaan pustaka). Pustaka tidak bisa diberi jam tetap, jadi diperiksa sesering yang diizinkan
 * Android (15 menit) supaya salinan malam dibuat sekitar 20.55–21.10, bukan sampai satu jam sesudahnya (pemilik 30/11/2026). Setiap kali dibangunkan: bila backup otomatis menyala, sudah pukul 20.55, dan salinan malam
 * ini belum ada → salinan dibuat lalu diunggah ke Google Drive (bila terhubung). Selain itu langsung selesai (hemat baterai).
 *
 * Aturannya sama dengan pemicu "aplikasi ditinggalkan" (`autoBackupDue`, pemicu `latar`), jadi salinan malam tidak pernah dobel.
 * Definisi tugas dijalankan saat file ini dimuat, dan file ini dimuat pertama oleh titik masuk aplikasi (`index.ts`): Android
 * bisa menjalankan kode ini tanpa layar, dan saat itu hanya titik masuk yang dimuat (halaman Expo Router tidak).
 */
import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';

import { autoBackupEnabledSince, backupStoreName, isAutoBackupOn, lastEveningBackupAt, runAutoBackupIfDue } from '@/db/cadangan-otomatis';
import { logAppError } from '@/db/catatan-kesalahan';
import { getPref, setPref } from '@/db/prefs';
import { eveningMark } from '@/domain/backup';
import { missedNightReport, missedLastNight } from '@/domain/backup-malam';
import { uploadPendingBackup } from '@/sync/google-drive';
import { readBackgroundStatus } from './background';

const TASK_NAME = 'cuanku-backup-malam';
/** Malam terakhir yang sudah dicatat sebagai terlewat (ISO pukul 20.55 malam itu), supaya dicatat sekali saja. */
const MISSED_LOGGED_KEY = 'cadangan.malam-terlewat-dicatat';
/**
 * Jeda minimum antar-pemeriksaan (menit; 15 = paling sering yang diizinkan Android). Pemeriksaan di luar jam malam hanya
 * membaca beberapa pengaturan lalu selesai, jadi hampir tidak memakai baterai.
 */
const CHECK_INTERVAL_MINUTES = 15;

TaskManager.defineTask(TASK_NAME, async () => {
  try {
    const storeName = backupStoreName();
    await runAutoBackupIfDue(storeName, 'latar');
    // Juga mengunggah salinan yang tertunda (mis. dibuat saat aplikasi ditinggalkan tanpa internet)
    await uploadPendingBackup(storeName);
    return BackgroundTask.BackgroundTaskResult.Success;
  } catch (error) {
    logAppError('lainnya', error, 'tugas latar backup malam');
    return BackgroundTask.BackgroundTaskResult.Failed;
  }
});

/**
 * Daftarkan tugas latar bila backup otomatis menyala, batalkan bila mati. Dipanggil saat aplikasi dibuka dan saat sakelar
 * diubah. Pendaftaran dengan jeda pemeriksaan lama (mis. 60 menit dari versi sebelumnya) dibatalkan lalu didaftarkan ulang:
 * pustaka hanya menyimpan opsi baru tanpa mengganti jadwal yang sedang menunggu (temuan di HP pemilik 30/11/2026).
 */
export async function syncEveningBackupTask(): Promise<void> {
  try {
    const registered = (await TaskManager.getRegisteredTasksAsync()).find((task) => task.taskName === TASK_NAME);
    if (!isAutoBackupOn()) {
      if (registered) await BackgroundTask.unregisterTaskAsync(TASK_NAME);
      return;
    }
    const interval = (registered?.options as { minimumInterval?: number } | undefined)?.minimumInterval;
    if (registered && interval === CHECK_INTERVAL_MINUTES) return;
    if (registered) await BackgroundTask.unregisterTaskAsync(TASK_NAME);
    await BackgroundTask.registerTaskAsync(TASK_NAME, { minimumInterval: CHECK_INTERVAL_MINUTES });
  } catch (error) {
    logAppError('lainnya', error, 'daftar tugas latar backup malam');
  }
}

/**
 * Cadangan malam yang terlewat dicatat di laporan kesalahan, sekali per malam (pemilik 04/12/2026, Log Q-475). Tugas latar
 * yang dihentikan Android tidak meninggalkan kesalahan apa pun, jadi tanpa catatan ini [Kirim laporan kesalahan] tidak
 * berisi apa-apa tentang masalah ini. Isinya keadaan izin HP saat aplikasi dibuka, untuk menelusuri penyebabnya.
 */
export function recordMissedNight(now = new Date()): void {
  try {
    const status = readBackgroundStatus();
    const lastEvening = lastEveningBackupAt();
    if (!status || !missedLastNight(isAutoBackupOn(), autoBackupEnabledSince(), lastEvening, now)) return;
    const night = eveningMark(now, -1).toISOString();
    if (getPref(MISSED_LOGGED_KEY) === night) return;
    setPref(MISSED_LOGGED_KEY, night);
    logAppError('lainnya', new Error(missedNightReport(status, lastEvening, eveningMark(now, -1))), 'cadangan malam terlewat');
  } catch {
    // Mencatat tidak boleh mengganggu pembukaan aplikasi
  }
}
