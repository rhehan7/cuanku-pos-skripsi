import { useRef } from 'react';

/**
 * Ketukan kedua dalam selang ini diabaikan. Satu sentuhan bisa terbaca dua kali (HP lambat, jari bergetar), padahal aksi
 * tombol tidak boleh terjadi dua kali (temuan 05/11/2026):
 * - [Sesuaikan Stok] menyimpan Barang Masuk dua kali (stok dan Uang Keluar dobel);
 * - ← Kembali di header mundur dua halaman sekaligus.
 */
export const REPEAT_GUARD_MS = 700;

/** Pembungkus aksi tombol: `guard(fn)` menjalankan `fn` kecuali tombol yang sama baru saja ditekan. */
export function useRepeatGuard() {
  const last = useRef(0);
  return (action?: () => void) => {
    const now = Date.now();
    if (now - last.current < REPEAT_GUARD_MS) return;
    last.current = now;
    action?.();
  };
}
