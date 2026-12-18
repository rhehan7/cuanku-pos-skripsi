import { useState } from 'react';
import type { LayoutChangeEvent } from 'react-native';

import { useTextLines } from './useTextLines';

/**
 * Tombol di samping teks yang bisa turun beberapa baris: diletakkan sejajar BARIS PERTAMA teks, bukan di tengah seluruh teks
 * (pemilik 01/12/2026: [Buka] di samping "Mulai otomatis: …"). Satu baris: tetap di tengah seperti biasa.
 *
 * Caranya: baris teks pertama dan tinggi tombol diukur; tombol digeser naik setengah selisihnya sehingga titik tengahnya sama
 * dengan baris pertama. Teks tidak digeser, jadi jarak antarbaris daftar tetap rapat (pemilik 01/12/2026: baris Baterai dan
 * Mulai otomatis sempat merenggang saat teksnya yang digeser turun). Bagian tombol yang naik melewati batas baris tidak bisa
 * ditekan di Android (sentuhan hanya diterima di dalam induknya), tetapi tulisan tombolnya tetap di dalam baris.
 * Pakai: `textProps` di AppText teks, `onControlLayout` + `controlStyle` di pembungkus tombol, `rowStyle` di baris.
 */
export function useFirstLineAlign() {
  const { lines, textProps } = useTextLines();
  const [controlHeight, setControlHeight] = useState(0);
  const onControlLayout = (event: LayoutChangeEvent) => {
    const height = Math.round(event.nativeEvent.layout.height);
    setControlHeight((prev) => (prev === height ? prev : height));
  };
  const isMultiline = !!lines && lines.count > 1 && controlHeight > 0;
  const lineHeight = lines?.firstLineHeight ?? 0;
  return {
    textProps,
    onControlLayout,
    rowStyle: { alignItems: isMultiline ? ('flex-start' as const) : ('center' as const) },
    controlStyle: isMultiline ? { marginTop: (lineHeight - controlHeight) / 2 } : null,
  };
}
