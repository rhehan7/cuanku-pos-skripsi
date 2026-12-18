/**
 * Versi web (pratinjau browser) pemilih file cadangan: kolom file bawaan browser (`<input type="file">`), tanpa pustaka.
 */
import type { PickedFile } from './cadangan.shared';

export function pickBackupFile(): Promise<PickedFile | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.onchange = () => {
      const file = input.files?.[0];
      resolve(file ? { name: file.name, bytes: async () => new Uint8Array(await file.arrayBuffer()) } : null);
    };
    // Dibatalkan di jendela pilih file: tidak ada yang perlu dijelaskan (user sendiri yang menutup)
    input.oncancel = () => resolve(null);
    input.click();
  });
}
