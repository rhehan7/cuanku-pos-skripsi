import { lineRatio } from '@/theme/tokens';

/**
 * Lebar satu huruf Atkinson Hyperlegible Next tebal ÷ ukuran hurufnya. Diukur 23/11/2026: angka (sama lebar) ±0,58,
 * kata seperti "Uang" ±0,60; 0,62 memberi cadangan (nilai yang sudah dipakai tombol samping keypad sejak Log Q-165).
 */
const LABEL_CHAR_WIDTH = 0.62;
/** Lebih kecil dari ini tidak lagi nyaman dibaca; tombol tetap bisa ditekan dan berlabel lengkap untuk pembaca layar. */
const LABEL_MIN_SIZE = 11;

export interface LabelFit {
  fontSize: number;
  lineHeight: number;
}

/**
 * Ukuran huruf label tombol kecil (tombol cepat nominal di Pembayaran, kolom samping keypad), Log Q-371:
 * - nominal ("100.000") selalu **satu baris utuh**: angka uang yang terpatah ("100.00 / 0") mudah salah dibaca, jadi
 *   hurufnya dikecilkan secukupnya sampai muat;
 * - tulisan ("Uang Pas") boleh dua baris, dipatah di antara kata, dengan jarak baris rapat (lineRatio.tile 1,35: tetap di
 *   atas tinggi asli font 1,30 supaya huruf baris kedua tidak terpotong di Android) dan harus muat di tinggi tombol.
 * `systemScale` = pembesaran huruf sistem Android yang benar-benar dipakai (sudah dibatasi `fontLimit`): ukuran tampil =
 * fontSize × pembesaran itu, jadi tanpa faktor ini nominal tetap terpatah saat Ukuran font Android diperbesar.
 * `box.height` = tinggi ruang tulisan; `Infinity` bila tombol boleh ikut meninggi.
 */
export function fitButtonLabel(label: string, box: { width: number; height: number }, baseSize: number, systemScale: number): LabelFit {
  const numeric = /\d/.test(label);
  const words = label.split(/\s+/);
  const longestRun = numeric ? label.length : Math.max(...words.map((word) => word.length));
  const lines = numeric ? 1 : Math.min(2, words.length);
  const ratio = numeric ? lineRatio.amount : lineRatio.tile;
  const byWidth = box.width / (longestRun * LABEL_CHAR_WIDTH * systemScale);
  const byHeight = box.height / (lines * ratio * systemScale);
  const fontSize = Math.max(LABEL_MIN_SIZE, Math.floor(Math.min(baseSize, byWidth, byHeight)));
  return { fontSize, lineHeight: Math.round(fontSize * ratio) };
}
