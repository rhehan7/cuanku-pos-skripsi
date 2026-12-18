/**
 * Jenis bersama Backup & Restore untuk versi HP (cadangan.ts) dan browser (cadangan.web.ts), supaya layar memakai satu
 * bentuk hasil yang sama di kedua tempat.
 */
import type { BackupKind, BackupManifest } from '@/domain/backup';

/**
 * Kunci penyimpanan di HP ini (bukan isi cadangan, tidak ikut file .cuanku): dipakai cadangan.ts / cadangan.web.ts dan
 * riwayat-cadangan.ts. `LAST_MANUAL_KEY` = waktu backup manual terakhir sebelum riwayat ada (Log Q-403); sekarang hanya
 * dibaca sebagai catatan lama.
 */
export const LAST_MANUAL_KEY = 'cadangan.terakhir';
export const LAST_AUTO_KEY = 'cadangan.otomatis-terakhir';

/** Memori HP tidak cukup (pesan untuk user ada di `message`, dari `backupSpaceProblem`). */
export class BackupSpaceError extends Error {}

/** Hasil membaca file cadangan yang dipilih user, sebelum dialog konfirmasi restore. */
export type OpenedBackup =
  // `discard`: dialog dibatalkan → salinan database di memori ditutup (Log Q-446; tanpa ini setiap pilih–batal menumpuk memori)
  | { ok: true; manifest: BackupManifest; restore: () => Promise<void>; discard: () => void }
  | { ok: false; problem: 'BUKAN_CADANGAN' | 'RUSAK' | 'VERSI_BARU'; detail?: string }
  | { ok: false; problem: 'MEMORI'; message: string; detail?: string };

// `detail` = keterangan teknis langkah yang gagal (mis. "integrity_check: …"), untuk mencari penyebab: dicatat di catatan
// kesalahan, dan hanya ditampilkan di mode pengembangan (temuan pemilik 20/11/2026, Log Q-344)

/** File yang dipilih user untuk restore: nama + cara membaca isinya (izin bacanya ikut pemilih file, Log Q-344). */
export interface PickedFile {
  name: string;
  bytes: () => Promise<Uint8Array>;
}

/** Cadangan otomatis / pengaman yang tersimpan di HP (daftar di halaman Backup & Restore). */
export interface KeptBackup {
  name: string;
  uri: string;
  kind: BackupKind;
  /** ISO, dibaca dari nama file. */
  createdAt: string;
}
