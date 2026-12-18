/**
 * Keterangan HP dan aplikasi ini: ID instalasi, nama HP, versi aplikasi. Dipakai di kedua edisi (database, backup, laporan
 * kesalahan), jadi dipisah dari `cms.ts` yang hanya ada di edisi lengkap (Log Q-412).
 */
import Constants from 'expo-constants';
import * as Crypto from 'expo-crypto';
import { Platform } from 'react-native';

import { getPref, setPref } from '@/db/prefs';

/** ID acak instalasi aplikasi ini; tetap sama selama aplikasi tidak dihapus (aktivasi ulang tidak memakai kuota). */
export function installationId(): string {
  // Nama kunci lama tetap dipakai (sudah tersimpan di HP sejak edisi lengkap; diganti = ID baru, Log Q-412)
  const key = 'cms.installation-id';
  let id = getPref(key);
  if (!id) {
    id = Crypto.randomUUID();
    setPref(key, id);
  }
  return id;
}

/** Nama HP yang tampil di daftar HP di CMS, mis. "Xiaomi M2010J19SG". */
export function deviceModel(): string {
  if (Platform.OS === 'web') return 'Browser (pratinjau)';
  const platformInfo = Platform.constants as { Manufacturer?: string; Brand?: string; Model?: string };
  const brand = platformInfo.Manufacturer || platformInfo.Brand || '';
  const model = platformInfo.Model || Platform.OS;
  return brand && !model.toLowerCase().startsWith(brand.toLowerCase()) ? `${capitalize(brand)} ${model}` : model;
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Versi aplikasi (app.json `version`); null bila tidak diketahui. */
export const appVersion = (): string | null => Constants.expoConfig?.version ?? null;
