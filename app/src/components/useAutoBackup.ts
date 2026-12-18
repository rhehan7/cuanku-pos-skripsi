import { useEffect } from 'react';
import { AppState } from 'react-native';

import { backupStoreName, runAutoBackupIfDue } from '@/db/cadangan-otomatis';
import { cleanTempFiles } from '@/db/file-sementara';
import type { AutoBackupEvent } from '@/domain/backup';
import { uploadPendingBackup } from '@/sync/google-drive';
import { recordMissedNight, syncEveningBackupTask } from '@/system/evening-backup-task';

const START_DELAY_MS = 2000;

/**
 * Pemicu cadangan otomatis harian (Fitur 6.1 tahap 1), dipasang sekali di akar aplikasi: saat aplikasi dibuka dan saat
 * kembali aktif (mis. HP dibuka keesokan harinya tanpa menutup aplikasi). Saat dibuka, dijalankan 2 detik kemudian, setelah
 * layar pertama selesai digambar, supaya membuka aplikasi tidak terasa lambat (InteractionManager sudah tidak ada di React
 * Native versi ini). Cek "sudah ada hari ini?" ada di `runAutoBackupIfDue`, jadi pemicu yang berulang tidak membuat
 * cadangan ganda. Sesudahnya cadangan otomatis terbaru diunggah ke Google Drive bila terhubung (tahap 2, Log Q-380); yang gagal
 * (mis. tanpa internet) otomatis dicoba lagi pada pemicu berikutnya.
 *
 * Pemicu ketiga (pemilik 30/11/2026, Log Q-418): saat aplikasi ditinggalkan (pindah aplikasi, tombol Beranda, layar dimatikan)
 * mulai pukul 20.55, salinan hari ini diperbarui sekali (Log Q-419) supaya penjualan sampai tutup toko ikut tersalin malam itu juga. Bukan tugas
 * terjadwal saat aplikasi tertutup: Android (terutama HP Xiaomi/MIUI) sering menghentikan tugas seperti itu tanpa memberi tahu,
 * sehingga user mengira datanya aman padahal tidak. Saat ditinggalkan, aplikasi masih hidup beberapa saat, cukup untuk menulis
 * salinan (lewat file sementara, jadi aman bila terputus) dan mencoba mengunggahnya. Saat aplikasi tertutup, tugas latar Android
 * yang membuat salinan malam (`system/evening-backup-task.ts`, Log Q-420).
 */
export function useAutoBackup(): void {
  useEffect(() => {
    const run = async (trigger: AutoBackupEvent) => {
      // Nama toko dibaca saat dipakai (nama di nota / nama dari CMS), sama dengan tugas latar
      const storeName = backupStoreName();
      await runAutoBackupIfDue(storeName, trigger);
      await uploadPendingBackup(storeName);
    };
    const timer = setTimeout(() => {
      // Sekalian saat aplikasi dibuka: buang file sementara lama di cache (Log Q-404), setelah layar pertama selesai digambar
      cleanTempFiles();
      // Tugas latar backup malam (Log Q-420) dipastikan terdaftar bila backup otomatis menyala (mis. sesudah HP diganti /
      // aplikasi dipasang ulang, atau data dipulihkan dengan sakelar menyala)
      void syncEveningBackupTask();
      // Dicatat sebelum salinan pagi dibuat (Log Q-475): laporan kesalahan berisi keadaan izin HP semalam
      recordMissedNight();
      void run('buka');
    }, START_DELAY_MS);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void run('buka');
      else if (state === 'background') void run('tinggal');
    });
    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, []);
}

/** Pemasang `useAutoBackup` di akar aplikasi (di dalam StoreLinkProvider); tidak menggambar apa pun. */
export function AutoBackupTrigger(): null {
  useAutoBackup();
  return null;
}
