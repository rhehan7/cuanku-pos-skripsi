/**
 * Pengaturan HP untuk backup malam saat aplikasi tertutup (Log Q-420): pembungkus modul native `CuankuSystem`
 * (app/modules/cuanku-system, Kotlin). Modul ini hanya ada di build native; di Expo Go dan browser semua fungsi mengembalikan
 * null, dan bagian status izin di halaman Backup & Restore tidak ditampilkan.
 */
import { requireOptionalNativeModule, type NativeModule } from 'expo';

import type { BackgroundStatus } from '@/domain/backup-malam';

/** Halaman pengaturan yang terbuka; null = tidak ada yang bisa dibuka di HP ini. */
export type OpenedSettings = 'autostart' | 'baterai' | 'data' | 'aplikasi' | null;

declare class NativeSystem extends NativeModule {
  backgroundStatus(): BackgroundStatus;
  requestBatteryUnrestricted(): OpenedSettings;
  openAutostartSettings(): OpenedSettings;
  openDataSaverSettings(): OpenedSettings;
}

const native = requireOptionalNativeModule<NativeSystem>('CuankuSystem');

/** false di Expo Go / browser: pengaturan HP tidak bisa dibaca, bagian status izin tidak ditampilkan. */
export const backgroundStatusAvailable = native !== null;

/** Keadaan baterai / latar / Penghemat Data saat ini (dibaca setiap dipanggil: user bisa mengubahnya kapan saja). */
export const readBackgroundStatus = (): BackgroundStatus | null => native?.backgroundStatus() ?? null;

export const requestBatteryUnrestricted = (): OpenedSettings => native?.requestBatteryUnrestricted() ?? null;
export const openAutostartSettings = (): OpenedSettings => native?.openAutostartSettings() ?? null;
export const openDataSaverSettings = (): OpenedSettings => native?.openDataSaverSettings() ?? null;
