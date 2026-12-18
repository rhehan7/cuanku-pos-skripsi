/**
 * Hapus latar foto produk (Log Q-274): pembungkus modul native `CuankuBackgroundRemoval`
 * (app/modules/cuanku-background-removal, Kotlin, ML Kit Subject Segmentation). Modul itu hanya ada di development build;
 * di Expo Go dan browser `backgroundRemovalAvailable` = false dan setiap fungsi mengembalikan keadaan TIDAK_TERSEDIA
 * (dijelaskan ke user, bukan error).
 */
import { requireOptionalNativeModule, type NativeModule } from 'expo';

import {
  backgroundRemovalErrorCode,
  backgroundRemovalMessage,
  type BackgroundRemovalErrorCode,
} from '@/domain/hapus-latar';

declare class NativeBackgroundRemoval extends NativeModule {
  prepare(): Promise<'SIAP' | 'MENGUNDUH'>;
  removeBackground(uri: string): Promise<string>;
}

const native = requireOptionalNativeModule<NativeBackgroundRemoval>('CuankuBackgroundRemoval');

/** false di Expo Go / browser (modul native belum ada). */
export const backgroundRemovalAvailable = native !== null;

/**
 * Minta Google Play services mengunduh model lebih awal (mis. saat Tambah/Edit Produk dibuka), supaya saat [Hapus latar]
 * ditekan modelnya sudah siap. Diam bila gagal: ini hanya persiapan, kegagalannya dijelaskan saat tombol ditekan.
 */
export async function prepareBackgroundRemoval(): Promise<void> {
  if (!native) return;
  try {
    await native.prepare();
  } catch {
    // Persiapan saja; removeBackground() menjelaskan alasannya bila tetap belum bisa
  }
}

export type BackgroundRemovalResult = { ok: true; uri: string } | { ok: false; code: BackgroundRemovalErrorCode; message: string };

/** Foto dengan latar putih (file baru); foto asli tidak diubah. Gagal → kode + pesan untuk user. */
export async function removeBackground(uri: string): Promise<BackgroundRemovalResult> {
  if (!native) return { ok: false, code: 'TIDAK_TERSEDIA', message: backgroundRemovalMessage('TIDAK_TERSEDIA') };
  try {
    return { ok: true, uri: await native.removeBackground(uri) };
  } catch (error) {
    const code = backgroundRemovalErrorCode(error);
    return { ok: false, code, message: backgroundRemovalMessage(code) };
  }
}
