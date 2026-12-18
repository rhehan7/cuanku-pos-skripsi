import type { ReactNode } from 'react';

import { ownerPin } from '@/build/edition';

export interface OwnerPin {
  /** Aksi sensitif: PIN dulu bila perlu, lalu `run`. */
  guard: (reason: string, run: () => void, options?: { always?: boolean }) => void;
  /** Buat PIN baru (6 angka + ulangi), lalu `onNewPin`. */
  create: (onNewPin: (pin: string) => Promise<void> | void) => void;
  /** Ganti PIN: PIN lama, lalu PIN baru + ulangi, lalu `onNewPin`. */
  change: (onNewPin: (pin: string) => Promise<void> | void) => void;
  /** Lembar PIN; ditaruh sebagai anak terakhir akar halaman. */
  element: ReactNode;
}

// Edisi skripsi (Log Q-412): tanpa PIN pemilik, jadi aksi penting langsung jalan dan tidak ada lembar PIN.
// Satu objek tetap supaya halaman pemakainya tidak menggambar ulang tanpa perlu.
const NO_PIN: OwnerPin = {
  guard: (_reason, run) => run(),
  create: () => {},
  change: () => {},
  element: null,
};
const useNoOwnerPin = (): OwnerPin => NO_PIN;

/**
 * Gerbang PIN pemilik untuk aksi sensitif (Log Q-102, Q-172), cara pakai di `OwnerPinGate.tsx`. Dipilih sekali saat
 * aplikasi dimuat (bukan per render, jadi aturan hook tetap terpenuhi): edisi lengkap = gerbang PIN, edisi skripsi = tanpa PIN.
 */
export const useOwnerPin: () => OwnerPin = ownerPin ? ownerPin.useOwnerPinGate : useNoOwnerPin;
