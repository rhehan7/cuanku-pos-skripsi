/**
 * Backup malam terjadwal (pemilik 30/11/2026, Log Q-420): apakah salinan malam semalam berjalan, dan pengaturan HP mana
 * yang menghalangi tugas latar. Murni tanpa UI/native.
 *
 * Android tidak memberi tahu bila tugas latar dihentikan (mis. HP Xiaomi/MIUI tanpa izin "Mulai otomatis"), jadi kegagalan
 * baru bisa diketahui keesokan harinya: salinan malam kemarin tidak ada. Izin "Mulai otomatis" juga tidak bisa dibaca
 * aplikasi, jadi buktinya = waktu backup malam terakhir.
 */
import { eveningMark } from './backup';

/** Keadaan HP yang dibaca modul native (`src/system/background.ts`); null di web / Expo Go. */
export interface BackgroundStatus {
  /** Optimasi baterai Android dimatikan untuk Cuanku ("Tanpa batasan"). */
  isBatteryUnrestricted: boolean;
  /** User memilih "Batasi aktivitas latar" untuk Cuanku (Android 9+). */
  isBackgroundRestricted: boolean;
  /** Penghemat Data menyala dan Cuanku tidak dikecualikan: unggahan lewat data seluler saat aplikasi tertutup ditahan. */
  isDataSaverBlocking: boolean;
  /** Merek HP (Build.MANUFACTURER), mis. "Xiaomi". */
  manufacturer: string;
}

/**
 * Merek yang punya pengaturan "Mulai otomatis" sendiri (bawaannya mati untuk aplikasi dari APK). Hanya untuk menampilkan
 * baris dan tombol pengaturannya; aplikasi tidak bisa membaca statusnya.
 */
const AUTOSTART_BRANDS = ['xiaomi', 'redmi', 'poco', 'oppo', 'realme', 'oneplus', 'vivo', 'iqoo', 'huawei', 'honor', 'infinix', 'tecno', 'itel'];

export const hasAutostartSetting = (manufacturer: string) => AUTOSTART_BRANDS.includes(manufacturer.trim().toLowerCase());

export type BackgroundProblem = 'baterai' | 'data';

/**
 * Pengaturan HP yang menghalangi backup malam, urut dari yang terpenting. Penghemat Data hanya dihitung bila Google Drive
 * terhubung (tanpa Drive tidak ada yang diunggah).
 */
export function backgroundProblems(status: BackgroundStatus, isDriveConnected: boolean): BackgroundProblem[] {
  const problems: BackgroundProblem[] = [];
  if (!status.isBatteryUnrestricted || status.isBackgroundRestricted) problems.push('baterai');
  if (isDriveConnected && status.isDataSaverBlocking) problems.push('data');
  return problems;
}

/**
 * Waktu salinan malam terakhir dari dua catatan (pemilik 13/12/2026, Log Q-542): tanda khusus salinan malam, dan waktu
 * backup otomatis terakhir bila backup itu dibuat mulai pukul 20.55 di harinya. Aturan `autoBackupDue` menjamin backup
 * otomatis mulai 20.55 selalu salinan malam (salinan pagi hanya dibuat sebelum 20.55), jadi waktunya sendiri sudah bukti.
 * Perlu karena di HP UAT 12/12/2026 salinan malam 21.08 dari tugas latar tercatat di Riwayat backup, tetapi tandanya tidak
 * tersimpan, sehingga pita "Tadi malam backup otomatis tidak berjalan" muncul padahal backupnya ada.
 */
export function latestEveningBackup(savedEvening: Date | null, lastAuto: Date | null): Date | null {
  const autoEvening = lastAuto && lastAuto >= eveningMark(lastAuto) ? lastAuto : null;
  if (!savedEvening) return autoEvening;
  if (!autoEvening) return savedEvening;
  return autoEvening > savedEvening ? autoEvening : savedEvening;
}

/**
 * Salinan malam kemarin terlewat: backup otomatis sudah menyala sebelum pukul 20.55 kemarin, tetapi salinan malam terakhir
 * (dari tugas latar atau saat aplikasi ditinggalkan) dibuat sebelum pukul 20.55 kemarin. Mulai pukul 20.55 hari ini yang
 * dinilai tetap malam kemarin, sampai besok (malam ini masih berjalan).
 */
export function missedLastNight(isEnabled: boolean, enabledSince: Date | null, lastEveningAt: Date | null, now: Date): boolean {
  const lastNight = eveningMark(now, -1);
  if (!isEnabled || !enabledSince || enabledSince > lastNight) return false;
  // Waktu di masa depan = jam HP pernah salah (lihat autoBackupDue): bukan bukti backup semalam berjalan
  return !lastEveningAt || lastEveningAt > now || lastEveningAt < lastNight;
}

const yesNo = (value: boolean) => (value ? 'ya' : 'tidak');

/**
 * Isi laporan kesalahan untuk cadangan malam yang terlewat (Log Q-475): malam yang terlewat, salinan malam terakhir, dan
 * keadaan izin HP, supaya tim Cuanku bisa menebak penyebabnya dari laporan saja. Dibatasi pencatat sampai 300 huruf.
 */
export function missedNightReport(status: BackgroundStatus, lastEveningAt: Date | null, night: Date): string {
  return (
    `Cadangan malam ${night.toISOString()} tidak dibuat. ` +
    `Salinan malam terakhir: ${lastEveningAt ? lastEveningAt.toISOString() : 'belum pernah'}. ` +
    `Baterai tanpa batasan: ${yesNo(status.isBatteryUnrestricted)}; aktivitas latar dibatasi: ${yesNo(status.isBackgroundRestricted)}; ` +
    `Penghemat Data menahan: ${yesNo(status.isDataSaverBlocking)}; merek HP: ${status.manufacturer}.`
  );
}
