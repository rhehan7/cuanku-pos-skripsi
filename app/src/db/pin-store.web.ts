/**
 * Versi web (pratinjau di browser saja) dari pin-store.ts: browser tidak punya Android Keystore, jadi memakai `prefs`
 * (localStorage). Hanya untuk mencoba alur di laptop; perlindungan sebenarnya ada di HP.
 */
import { getPref, removePref, setPref } from './prefs';

export const secureGet = (key: string): string | null => getPref(key) || null;
export const secureSet = (key: string, value: string): void => setPref(key, value);
export const secureRemove = (key: string): void => removePref(key);
