import { createContext, useContext } from 'react';

/**
 * Menutup keypad form saat kontrol lain ditekan (pemilik 03/11/2026: keypad tetap terbuka saat memilih Alasan di
 * Sesuaikan Stok). Area kosong form sudah menutup keypad (KeypadFormScroll), tetapi tombol, pilihan, dan kolom pilihan
 * menangkap tekanannya sendiri, jadi mereka memanggil fungsi ini lebih dulu. Di luar form ber-keypad: tidak berbuat apa-apa.
 * File terpisah dari KeypadForm supaya komponen dasar (AppButton, Segmented, …) bisa memakainya tanpa impor melingkar.
 */
export const KeypadCloseContext = createContext<() => void>(() => {});

export const useCloseKeypad = () => useContext(KeypadCloseContext);
