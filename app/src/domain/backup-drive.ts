/**
 * Cadangan otomatis ke Google Drive milik toko (Fitur 6 tahap 2; pemilik 27/11/2026: "gw setuju semua untuk rekomendasi
 * Q-380"). Murni tanpa UI/native/jaringan:
 * - setiap cadangan otomatis harian (tahap 1) diunggah saat ada internet (Wi-Fi atau data seluler); gagal → dicoba lagi
 *   saat aplikasi dibuka berikutnya;
 * - di Drive disimpan cadangan otomatis 7 hari terakhir (seminggu, satu per hari: salinan malam yang lebih baru menggantikan
 *   salinan pagi hari yang sama, Log Q-418), yang lebih lama dihapus supaya ruang Drive gratis tidak penuh;
 * - folder "Cuanku PoS – {nama toko}" dibuat otomatis; memulihkan lewat [Pilih File Cadangan] (pemilih file Android bisa
 *   membuka Google Drive), tanpa daftar khusus di aplikasi.
 */
import { olderThanNewestDays, parseBackupFileName } from './backup';

/** Jumlah hari cadangan otomatis yang disimpan di Drive (Q-380 (3)); satu file per hari. */
export const DRIVE_KEEP = 7;

/** Nama folder di Drive (Q-380 (5)). Tanpa nama toko → "Cuanku PoS". Karakter yang tidak boleh di nama folder dibuang. */
export function driveFolderName(storeName: string | null | undefined): string {
  const name = (storeName ?? '').replace(/[\\/:*?"<>|]/g, '').replace(/\s+/g, ' ').trim();
  return name ? `Cuanku PoS – ${name}` : 'Cuanku PoS';
}

/**
 * Cadangan otomatis yang perlu diunggah: yang terbaru di HP, bila belum pernah diunggah (nama file = penanda, karena nama
 * memuat tanggal & jam). null = tidak ada yang perlu diunggah.
 */
export function pendingUpload(localAutoBackups: readonly string[], lastUploadedName: string | null): string | null {
  const newest = [...localAutoBackups]
    .map((name) => parseBackupFileName(name))
    .filter((parsed): parsed is NonNullable<typeof parsed> => parsed !== null && parsed.kind === 'otomatis')
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  return newest && newest.name !== lastUploadedName ? newest.name : null;
}

/**
 * File cadangan otomatis di folder Drive yang dihapus sesudah unggahan berhasil: yang lebih lama di hari yang sama, dan hari di
 * luar `DRIVE_KEEP` hari terbaru. Hanya file berpola nama cadangan otomatis Cuanku (file lain yang user taruh sendiri di folder
 * itu tidak disentuh).
 */
export function driveFilesToDelete<T extends { id: string; name: string }>(files: readonly T[]): T[] {
  const newestFirst = files
    .map((file) => ({ file, parsed: parseBackupFileName(file.name) }))
    .filter((entry): entry is { file: T; parsed: NonNullable<ReturnType<typeof parseBackupFileName>> } => entry.parsed?.kind === 'otomatis')
    .sort((a, b) => b.parsed.createdAt.localeCompare(a.parsed.createdAt));
  return olderThanNewestDays(newestFirst, (entry) => entry.parsed.createdAt, DRIVE_KEEP).map((entry) => entry.file);
}
