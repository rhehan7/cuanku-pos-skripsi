/**
 * Versi web (pratinjau browser) cadangan otomatis: sakelarnya tetap tersimpan supaya Pengaturan Toko bisa dicoba, tetapi
 * tidak ada file yang dibuat (browser tidak punya folder aplikasi; cadangan web dibuat bersama layar Backup & Restore).
 */
import { getPref, removePref, setPref } from './prefs';

const KEY = 'setting.cadangan-otomatis';

export const isAutoBackupOn = (): boolean => getPref(KEY) === '1';

export function setAutoBackupOn(isOn: boolean): void {
  if (isOn) setPref(KEY, '1');
  else removePref(KEY);
}

export async function runAutoBackupIfDue(): Promise<boolean> {
  return false;
}

// Pasangan fungsi versi HP (Log Q-420); di web tidak ada backup malam
export const autoBackupEnabledSince = (): Date | null => null;
export const lastEveningBackupAt = (): Date | null => null;
export const backupStoreName = (): string => '';
