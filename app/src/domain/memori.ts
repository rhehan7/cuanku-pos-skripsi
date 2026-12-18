/**
 * Peringatan sisa memori HP (pengaman vital, pemilik setuju 05/11/2026, Log Q-101 f): memori yang hampir penuh membuat
 * penyimpanan data bisa gagal. Ditampilkan di Dashboard supaya pemilik sempat mengosongkan memori sebelum terjadi.
 * Murni tanpa UI.
 */

const MB = 1024 * 1024;
/** Di bawah ini: peringatan (kuning). */
export const LOW_STORAGE_BYTES = 300 * MB;
/** Di bawah ini: sangat penuh (merah). */
export const CRITICAL_STORAGE_BYTES = 100 * MB;

/** "180 MB" / "1,2 GB" untuk dibaca user awam (tanpa desimal di MB). */
export function formatStorage(bytes: number): string {
  if (bytes >= 1024 * MB) return `${(bytes / (1024 * MB)).toFixed(1).replace('.', ',')} GB`;
  return `${Math.max(0, Math.floor(bytes / MB))} MB`;
}

export interface StorageWarning {
  tone: 'warning' | 'error';
  title: string;
  message: string;
}

/** null = memori cukup, atau sisa memori tidak bisa dibaca (mis. versi web). */
export function storageWarning(freeBytes: number | null): StorageWarning | null {
  if (freeBytes === null || freeBytes >= LOW_STORAGE_BYTES) return null;
  const left = formatStorage(freeBytes);
  if (freeBytes < CRITICAL_STORAGE_BYTES) {
    return {
      tone: 'error',
      title: 'Memori HP sangat penuh',
      message: `Sisa memori ${left}. Penyimpanan data bisa gagal. Segera hapus foto, video, atau aplikasi yang tidak dipakai.`,
    };
  }
  return {
    tone: 'warning',
    title: 'Memori HP hampir penuh',
    message: `Sisa memori ${left}. Data baru bisa gagal tersimpan. Hapus foto, video, atau aplikasi yang tidak dipakai.`,
  };
}
