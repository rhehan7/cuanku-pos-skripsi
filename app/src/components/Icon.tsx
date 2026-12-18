import createIconSet from '@expo/vector-icons/createIconSet';
import type { ComponentProps } from 'react';

import { ICON_GLYPHS } from './iconGlyphs';

/**
 * Set ikon Log 2.5: MaterialCommunityIcons, versi ringkas (Log Q-362). Font dan peta nama hanya berisi ikon yang dipakai
 * aplikasi (±150 dari 7.448), dibuat oleh `tools/ikon-ringkas.py`: kode JS ±185 KB lebih kecil dan APK ±1,3 MB lebih
 * kecil. Nama ikon yang belum ada di peta ditolak typecheck → jalankan ulang skripnya saat memakai ikon baru.
 */
export const ICON_FONT = 'CuankuIcons';
// Dimuat lebih dulu bersama font lain di _layout (useFonts), supaya ikon tidak kosong sesaat saat halaman pertama tampil
export const ICON_FONT_FILE = require('../../assets/fonts/cuanku-icons.ttf');

const CuankuIcons = createIconSet(ICON_GLYPHS, ICON_FONT, ICON_FONT_FILE);

export type IconName = keyof typeof ICON_GLYPHS;

/**
 * Jarak gambar ikon MaterialCommunityIcons ke tepi kotak 24 dp-nya (mis. arrow-left, close, trash-can-outline: ±4 dp).
 * Dipakai untuk menjajarkan gambar ikon (bukan kotaknya) dengan tepi isi halaman (pemilik 08/11/2026, Log Q-119).
 */
export const ICON_INSET = 4;

export function Icon(props: ComponentProps<typeof CuankuIcons>) {
  return <CuankuIcons {...props} />;
}
