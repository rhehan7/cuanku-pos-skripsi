/**
 * Penyimpanan foto di HP (Log Q-104): file WebP di folder aplikasi `foto/`, bukan di dalam SQLite; database hanya
 * menyimpan alamat filenya (`products.photo_uri`, pengaturan QRIS). Nama file = UUID, jadi foto baru tidak menimpa foto
 * lama yang mungkin masih tampil. Backup (nanti) wajib ikut menyalin folder ini.
 */
import * as Crypto from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';

import { pickAndProcess, storeProcessed, type CropArea, type PhotoKind, type PhotoSource, type PickResult } from './foto.shared';

export { cropRaw, pickProblem, pickRaw, rotateRaw, type CropArea, type PhotoKind, type PhotoSource, type PickResult, type RawPhoto } from './foto.shared';

function photoDir(): Directory {
  const dir = new Directory(Paths.document, 'foto');
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return dir;
}

/** Hasil olahan (file sementara di cache) dipindah ke folder foto aplikasi supaya tidak terhapus saat cache dibersihkan. */
function persist(uri: string): string {
  const dest = new File(photoDir(), `${Crypto.randomUUID()}.webp`);
  new File(uri).moveSync(dest);
  return dest.uri;
}

export const pickPhoto = (kind: PhotoKind, source: PhotoSource): Promise<PickResult> => pickAndProcess(kind, source, { base64: false, persist });

/**
 * [Selesai] di layar potong (Log Q-385): bagian yang terlihat di kotak → foto produk di folder foto. Alamat foto baru (belum
 * tersimpan di produk sampai form disimpan, sama dengan foto dari kamera/galeri).
 */
export const storeCroppedPhoto = (uri: string, area: CropArea): Promise<string> => storeProcessed('produk', uri, { base64: false, persist }, area);

/** Hapus file foto yang tidak dipakai lagi (diganti / dibuang / form dibatalkan). Gagal menghapus tidak mengganggu user. */
export function deletePhoto(uri: string | null | undefined): void {
  if (!uri) return;
  try {
    const photoFile = new File(uri);
    if (photoFile.exists) photoFile.delete();
  } catch {
    // File sudah tidak ada / alamat lama: cukup diabaikan
  }
}
