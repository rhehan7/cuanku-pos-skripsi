import { useState } from 'react';

import { RAISE } from '@/theme/raised';
import { useAppTheme } from '@/theme/ThemeContext';

/**
 * Tombol berdampingan sama tinggi (pemilik 31/10/2026 dan 04/11/2026, bug HP): tinggi teks label setiap tombol diukur saat
 * tampil (`track(key)` → `onLabelLayout`), lalu semua diberi tinggi minimum = teks tertinggi + jarak atas-bawah + bingkai
 * (+ sisi timbul Klasik). Tinggi teks tidak dipengaruhi tinggi tombol, jadi hasilnya stabil. Sengaja tidak memakai cara
 * "regangkan setinggi wadah" (flex): di HP cara itu membuat tombol tertahan 56 dp dan label 2 baris terpotong, sedangkan
 * di browser tidak.
 */
export function useEqualButtons() {
  const { t } = useAppTheme();
  const [heights, setHeights] = useState<Record<string, number>>({});
  const tallest = Math.max(0, ...Object.values(heights));
  const minHeight = tallest ? Math.ceil(tallest) + 2 * t.space.sm + 2 * t.border.button + RAISE : undefined;
  // Perbedaan < 0,5 dp diabaikan supaya pembulatan ukuran tidak memicu gambar ulang terus-menerus
  const track = (key: string) => (height: number) => setHeights((current) => (Math.abs((current[key] ?? 0) - height) < 0.5 ? current : { ...current, [key]: height }));
  return { minHeight, track };
}
