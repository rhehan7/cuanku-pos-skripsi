import { toModernBackupWords } from '@/domain/backup-words';
import { useAppTheme } from '@/theme/ThemeContext';
import type { UiMode } from '@/theme/tokens';

const keepKlasikWords = (text: string) => text;

/** Pengubah istilah untuk mode tertentu, mis. mode yang baru terbaca sesudah memulihkan cadangan (Log Q-477). */
export const backupWordsFor = (mode: UiMode): ((text: string) => string) => (mode === 'modern' ? toModernBackupWords : keepKlasikWords);

/**
 * Pengubah istilah cadangan sesuai mode tampilan (Log Q-470): Klasik "cadangan", Modern "backup". Dipakai untuk teks layar
 * fitur Cadangkan & Pulihkan saja (bukan teks buatan user seperti nama produk), dan tidak untuk catatan kesalahan.
 */
export function useBackupWords(): (text: string) => string {
  const { mode } = useAppTheme();
  return backupWordsFor(mode);
}
