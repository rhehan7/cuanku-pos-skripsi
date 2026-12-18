import { Paths } from 'expo-file-system';

/**
 * Sisa memori HP dalam byte (Log Q-101 f), lewat `expo-file-system`. null bila tidak bisa dibaca; pembacaan yang gagal
 * tidak boleh mengganggu Dashboard.
 */
export function readFreeStorage(): number | null {
  try {
    const bytes = Paths.availableDiskSpace;
    return Number.isFinite(bytes) && bytes > 0 ? bytes : null;
  } catch {
    return null;
  }
}
