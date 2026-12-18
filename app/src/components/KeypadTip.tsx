import { createContext, type ReactNode } from 'react';

/** Tooltip satuan yang digambar mengambang oleh form (FloatingTip), bukan oleh kolomnya sendiri. */
export interface KeypadTip {
  content: ReactNode;
  onDismiss: () => void;
  /** Titik yang ditunjuk panah (koordinat jendela): tengah-bawah tombol satuan yang ditunjuk. */
  anchor: { x: number; y: number };
}

/**
 * Disediakan form ber-keypad (KeypadFormScroll, Isi Jumlah T-03). Letak tooltip satuan kg/gram:
 * - `float` (Isi Jumlah di semua ukuran layar; form lain di layar kecil, tinggi < 720 dp): kolom mengirim isi tooltip +
 *   titik yang ditunjuk lewat `setTip`, form menggambarnya mengambang di bawah [kg | gram] (pemilik 04/11/2026; sebelumnya
 *   di panel keypad, Q-19 / K-03 v9).
 * - selain itu: kolom menggambar tooltip sendiri di atas labelnya (panah panjang ke [kg | gram]).
 */
export interface KeypadTipSpace {
  setTip: (tip: KeypadTip | null) => void;
  float: boolean;
  /** Bertambah saat isi halaman digulir selama tooltip tampil, supaya kolom mengukur ulang posisi tombol satuan. */
  scrollTick: number;
}

export const KeypadTipContext = createContext<KeypadTipSpace | null>(null);
