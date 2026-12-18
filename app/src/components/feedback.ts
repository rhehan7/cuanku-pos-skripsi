import * as Haptics from 'expo-haptics';

import { getPref, setPref } from '@/db/prefs';
import type { UiMode } from '@/theme/tokens';

/**
 * Tingkat getar saat menekan (Pengaturan Toko → Tampilan di HP ini, pemilik 18/11/2026, Log Q-290). HP bergetar setiap
 * kali jari menyentuh bagian yang menjalankan aksi (tombol, kartu, kolom, pilihan, keypad, tutup lembar, dll.), supaya
 * user awam tahu sentuhannya kena: "belum getar = belum kena". Bagian yang hanya informasi tidak bergetar.
 */
export type VibrationLevel = 'mati' | 'lemah' | 'sedang' | 'kuat';
const KEY = 'setting.getar';
const LEVELS: readonly VibrationLevel[] = ['mati', 'lemah', 'sedang', 'kuat'];
const STYLE = {
  lemah: Haptics.ImpactFeedbackStyle.Light,
  sedang: Haptics.ImpactFeedbackStyle.Medium,
  kuat: Haptics.ImpactFeedbackStyle.Heavy,
} as const;

// Dibaca sekali lalu disimpan di memori: getar dipanggil di setiap sentuhan, jadi tidak membaca penyimpanan setiap kali
let saved: VibrationLevel | null | undefined;

/**
 * Tingkat bawaan per tampilan (pemilik 21/11/2026, Log Q-361): Klasik Kuat (user awam perlu getar yang jelas terasa,
 * sebelumnya Sedang), Modern Mati (sebelumnya Lemah). Dipakai bila belum pernah dipilih, dan disetel ulang setiap kali
 * tampilan diganti di Pengaturan Toko.
 */
export const defaultVibration = (mode: UiMode): VibrationLevel => (mode === 'klasik' ? 'kuat' : 'mati');

/** Tingkat yang berlaku: yang dipilih user, atau bawaan tampilannya bila belum pernah dipilih. */
export function vibrationLevel(mode: UiMode): VibrationLevel {
  if (saved === undefined) {
    const stored = getPref(KEY);
    saved = stored && (LEVELS as readonly string[]).includes(stored) ? (stored as VibrationLevel) : null;
  }
  return saved ?? defaultVibration(mode);
}

/** Baca ulang tingkat getar dari penyimpanan (sesudah restore cadangan mengganti pengaturannya, Fitur 6). */
export function reloadVibrationLevel(): void {
  saved = undefined;
}

export function setVibrationLevel(level: VibrationLevel): void {
  setPref(KEY, level);
  saved = level;
}

/** Getar singkat saat bagian yang menjalankan aksi disentuh (sesuai tingkat di Pengaturan Toko). */
export function pressFeedback(mode: UiMode, level: VibrationLevel = vibrationLevel(mode)) {
  if (level === 'mati') return;
  Haptics.impactAsync(STYLE[level]).catch(() => {});
}

/**
 * Jeda sebelum baris daftar dianggap "ditekan" (ms), untuk kartu/baris di dalam daftar yang digulir: jari yang mulai
 * menggulir tidak membuat HP bergetar (getar = ada aksi). Sama dengan jeda ketuk bawaan Android (±100 ms).
 */
export const LIST_PRESS_DELAY = 100;
