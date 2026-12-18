import { useCallback, useSyncExternalStore } from 'react';

import { getPref, prefKeys, removePref, setPref } from '@/db/prefs';

/**
 * Petunjuk yang muncul sekali saja di HP ini (misalnya tooltip "Ketuk gram…", C.2).
 * Semua kolom yang memakai kunci sama ikut berubah begitu petunjuk ditutup.
 */
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

const prefKey = (key: string) => `hint.${key}.seen`;

export function useOnceHint(key: string) {
  const seen = useSyncExternalStore(subscribe, () => getPref(prefKey(key)) === '1');
  const dismiss = useCallback(() => {
    setPref(prefKey(key), '1');
    notify();
  }, [key]);
  return { seen, dismiss };
}

/** Untuk layar pratinjau: tampilkan petunjuk lagi seperti HP baru. */
export function resetOnceHint(key: string) {
  removePref(prefKey(key));
  notify();
}

/**
 * Untuk pratinjau: semua petunjuk "sekali saja" muncul lagi seperti aplikasi baru dibuka pertama kali. Dipanggil setiap
 * kali mode tampilan diganti di layar pratinjau (pemilik 04/11/2026), supaya tooltip Modern bisa dicek ulang tanpa
 * menghapus data aplikasi. Data lain (produk, pengaturan) tidak disentuh.
 */
export function resetAllOnceHints() {
  const keys = prefKeys().filter((prefKey) => prefKey.startsWith('hint.') && prefKey.endsWith('.seen'));
  if (!keys.length) return;
  keys.forEach(removePref);
  notify();
}

/**
 * Pengaturan Toko → Tampilan → "Petunjuk penggunaan" (Q-17, pemilik setuju 28/10/2026), untuk mode Klasik:
 * - 'setiap'  : setiap kali kolom dibuka (bawaan; untuk minggu-minggu awal user awam)
 * - 'halaman' : sekali per kunjungan halaman
 * - 'mati'    : tidak ditampilkan (kasir sudah mahir)
 * Mode Modern tetap sekali saja per HP.
 */
export type HintFrequency = 'setiap' | 'halaman' | 'mati';
const HINT_SETTING_KEY = 'setting.petunjuk';

export function useHintFrequency(): [HintFrequency, (hintFrequency: HintFrequency) => void] {
  const value = useSyncExternalStore(subscribe, () => getPref(HINT_SETTING_KEY));
  const frequency: HintFrequency = value === 'halaman' || value === 'mati' ? value : 'setiap';
  const setFrequency = useCallback((hintFrequency: HintFrequency) => {
    setPref(HINT_SETTING_KEY, hintFrequency);
    notify();
  }, []);
  return [frequency, setFrequency];
}
