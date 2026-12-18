/**
 * Bagian bersama useTextLines.ts (Android/iOS) dan useTextLines.web.ts. File terpisah karena di web impor
 * './useTextLines' mengarah ke useTextLines.web.ts sendiri (akhiran .web dipilih lebih dulu), jadi tidak bisa saling impor.
 */

/** Hasil ukur teks yang sudah tampil: jumlah baris, ujung kanan baris terpanjang (dari kiri kotak teks), tinggi baris 1. */
export interface TextLines {
  count: number;
  right: number;
  firstLineHeight: number;
}

export const sameLines = (a: TextLines | null, b: TextLines) =>
  !!a && a.count === b.count && a.right === b.right && a.firstLineHeight === b.firstLineHeight;
