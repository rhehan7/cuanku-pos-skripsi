/**
 * Memilih file cadangan untuk restore (Fitur 6) di HP: pemilih file bawaan Android lewat `File.pickFileAsync`
 * (expo-file-system, sudah terpasang). File yang dipilih langsung boleh dibaca aplikasi.
 *
 * Kenapa bukan expo-document-picker: pustaka itu menyalin file ke folder sementara di luar folder yang boleh dibaca
 * aplikasi di Expo Go, sehingga membacanya ditolak ("Missing 'READ' permission", temuan pemilik 20/11/2026, Log Q-344).
 * Semua jenis file boleh dipilih: file .cuanku tidak punya jenis MIME baku, dan yang diterima dari WhatsApp / Google Drive
 * sering bertanda "application/octet-stream"; isi file tetap diperiksa (bukan cadangan → dijelaskan).
 */
import { File } from 'expo-file-system';

import type { PickedFile } from './cadangan.shared';

/** File yang dipilih (nama + cara membaca isinya), atau null bila user membatalkan. */
export async function pickBackupFile(): Promise<PickedFile | null> {
  const picked = await File.pickFileAsync({ mimeTypes: '*/*' });
  if (picked.canceled || !picked.result) return null;
  const file = picked.result;
  return { name: file.name, bytes: () => file.bytes() };
}
