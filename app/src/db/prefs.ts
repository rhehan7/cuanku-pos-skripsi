/**
 * Preferensi kecil di HP (key-value), disimpan di SQLite lewat `expo-sqlite/kv-store`
 * (jalan di Expo Go). Untuk hal ringan seperti "tooltip sudah pernah dilihat"; data toko
 * tetap di tabel SQLite masing-masing (src/db).
 */
import Storage from 'expo-sqlite/kv-store';

export function getPref(key: string): string | null {
  return Storage.getItemSync(key);
}

export function setPref(key: string, value: string): void {
  Storage.setItemSync(key, value);
}

export function removePref(key: string): void {
  Storage.removeItemSync(key);
}

/** Semua kunci preferensi yang tersimpan (mis. untuk mengatur ulang semua tanda "petunjuk sudah dilihat"). */
export function prefKeys(): string[] {
  return Storage.getAllKeysSync();
}
