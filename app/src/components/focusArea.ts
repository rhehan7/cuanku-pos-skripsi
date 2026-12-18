import type { ComponentRef } from 'react';
import type { View } from 'react-native';

type AreaRef = ComponentRef<typeof View>;

/**
 * Bagian layar yang harus terlihat utuh di atas keyboard HP selama kolom teks diketik: seluruh kolom (label, bingkai,
 * keterangan di bawahnya), bukan hanya kotak teks di dalamnya. Diisi `Field` saat kolom aktif, dibaca formulir
 * (`useKeypadForm`) saat keyboard muncul untuk menggulir. Dulu yang diukur hanya kotak teks, sehingga bingkai bawah kolom
 * masih terpotong keyboard (pemilik 03/12/2026, Log Q-462).
 */
let focusedArea: AreaRef | null = null;

export function setFocusArea(area: AreaRef | null) {
  focusedArea = area;
}

/** Kosongkan hanya bila yang terdaftar memang kolom ini (kolom lain bisa sudah aktif lebih dulu saat ini dipanggil). */
export function clearFocusArea(area: AreaRef | null) {
  if (focusedArea === area) focusedArea = null;
}

export function getFocusArea(): AreaRef | null {
  return focusedArea;
}
