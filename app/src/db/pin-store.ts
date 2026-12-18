/**
 * Tempat rahasia PIN pemilik di HP (Log Q-179 a): **expo-secure-store**, yaitu penyimpanan terenkripsi dengan kunci di
 * Android Keystore (perangkat keras), terpisah dari database aplikasi. Sidik PIN, garam, hitungan salah, dan kunci
 * sementara tidak ikut tersalin bila database / cadangan aplikasi disalin, dan tidak bisa diubah tanpa membongkar HP.
 *
 * Data lama: PIN yang dibuat sebelum lapisan ini (disimpan di `prefs`) dipindahkan sekali ke sini lalu dihapus dari
 * `prefs`, jadi PIN pemilik tetap berlaku tanpa dibuat ulang (aturan data lama tetap aman).
 *
 * Penghapusan: expo-secure-store hanya punya hapus async; nilai dikosongkan dulu secara langsung (dibaca sebagai "tidak
 * ada") lalu dihapus di latar, supaya PIN yang dimatikan langsung tidak berlaku.
 */
import * as SecureStore from 'expo-secure-store';

import { getPref, prefKeys, removePref } from './prefs';

let migrated = false;
function migrate() {
  if (migrated) return;
  migrated = true;
  for (const key of prefKeys().filter((prefKey) => prefKey.startsWith('pin.'))) {
    const value = getPref(key);
    if (value !== null && !SecureStore.getItem(key)) SecureStore.setItem(key, value);
    removePref(key);
  }
}

export function secureGet(key: string): string | null {
  migrate();
  return SecureStore.getItem(key) || null;
}

export function secureSet(key: string, value: string): void {
  migrate();
  SecureStore.setItem(key, value);
}

export function secureRemove(key: string): void {
  migrate();
  SecureStore.setItem(key, '');
  SecureStore.deleteItemAsync(key).catch(() => {});
}
