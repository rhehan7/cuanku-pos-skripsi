import { useNavigation } from 'expo-router';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { autoBackupEnabledSince, isAutoBackupOn, lastEveningBackupAt } from '@/db/cadangan-otomatis';
import { backgroundProblems, missedLastNight, type BackgroundProblem, type BackgroundStatus } from '@/domain/backup-malam';
import { driveState, googleDriveAvailable } from '@/sync/google-drive';
import { backgroundStatusAvailable, readBackgroundStatus } from '@/system/background';
import { sameData } from '@/domain/data';
import { useFocusData } from './useFocusData';

/** Keadaan backup malam untuk halaman Backup & Restore dan pita Dashboard (Log Q-420). */
export interface NightBackupHealth {
  status: BackgroundStatus;
  /** Pengaturan HP yang menghalangi (urut dari yang terpenting). */
  problems: BackgroundProblem[];
  /** Salinan malam kemarin tidak dibuat (HP mati, tanpa internet, atau HP membatasi Cuanku). */
  isMissed: boolean;
  /** Waktu salinan malam terakhir (ISO; teks supaya perbandingan "isi sama" useFocusData tetap tepat); belum pernah → null. */
  lastEveningAt: string | null;
}

/** null = backup otomatis mati, atau bukan build native (web / Expo Go: pengaturan HP tidak bisa dibaca). */
function readNightBackupHealth(): NightBackupHealth | null {
  if (!isAutoBackupOn()) return null;
  const status = readBackgroundStatus();
  if (!status) return null;
  const lastEvening = lastEveningBackupAt();
  return {
    status,
    problems: backgroundProblems(status, googleDriveAvailable && !!driveState().account),
    isMissed: missedLastNight(true, autoBackupEnabledSince(), lastEvening, new Date()),
    lastEveningAt: lastEvening?.toISOString() ?? null,
  };
}

/** Jeda pemeriksaan ulang (ms). Membaca pengaturan HP sangat ringan (tanpa internet / database besar). */
const LIVE_CHECK_MS = 2000;
/** Paling lama pemantauan sesudah kembali dari Pengaturan HP (ms); berhenti lebih awal begitu statusnya berubah. */
const LIVE_WINDOW_MS = 30_000;

// Dipasang saat tombol [Izinkan] / [Buka] ditekan (user pergi ke Pengaturan HP). Saat kembali ke aplikasi, status dipantau
// sebentar karena Android bisa baru menyimpan pilihan sesaat sesudah Cuanku tampil lagi. Satu untuk seluruh aplikasi.
let isWatchArmed = false;

/** Dipanggil tombol yang membuka Pengaturan HP untuk izin backup malam (lihat NightBackupStatus). */
export function watchPermissionChange(): void {
  isWatchArmed = true;
}

/**
 * Status izin backup malam (pemilik 30/11/2026 "perlu live checking dan live update"; dibuat lebih hemat 01/12/2026: "di
 * halaman 'backup & restore' itu kan sudah ada yang menyimpan status nilai izin, nah ketika ada perubahan ... barulah
 * dilempar ke dashboard"):
 * - dibaca SEKALI saat halaman tampil dan sekali saat kembali ke aplikasi, di halaman mana pun (Dashboard ikut mendapat
 *   nilai terbaru saat tampil lagi, tanpa pemeriksaan berulang);
 * - pemantauan tiap 2 detik HANYA sesudah tombol [Izinkan] / [Buka] ditekan, saat kembali dari Pengaturan HP, dan berhenti
 *   begitu statusnya berubah (paling lama 30 detik), pindah halaman, atau aplikasi ditinggalkan.
 * Android tidak memberi tahu aplikasi saat izin diubah, jadi pemberitahuan langsung (tanpa membaca) tidak mungkin. Tidak ada
 * pemeriksaan di Expo Go / browser.
 */
export function useNightBackupHealth(): [NightBackupHealth | null, () => void] {
  const [health, reload] = useFocusData(readNightBackupHealth);
  const navigation = useNavigation();
  useEffect(() => {
    if (!backgroundStatusAvailable) return;
    let timer: ReturnType<typeof setInterval> | null = null;
    let windowEnd: ReturnType<typeof setTimeout> | null = null;
    const stop = () => {
      if (timer) clearInterval(timer);
      if (windowEnd) clearTimeout(windowEnd);
      timer = null;
      windowEnd = null;
    };
    const watch = () => {
      stop();
      const before = reload();
      timer = setInterval(() => {
        // Berhenti begitu pilihan user sudah terbaca
        if (!sameData(before, reload())) stop();
      }, LIVE_CHECK_MS);
      windowEnd = setTimeout(stop, LIVE_WINDOW_MS);
    };
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') {
        stop();
        return;
      }
      if (!navigation.isFocused()) return;
      if (isWatchArmed) {
        isWatchArmed = false;
        watch();
      } else {
        reload();
      }
    });
    const removeBlur = navigation.addListener('blur', stop);
    return () => {
      stop();
      removeBlur();
      subscription.remove();
    };
  }, [navigation, reload]);
  return [health, reload];
}
