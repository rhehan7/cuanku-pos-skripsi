/**
 * Pembersih file sementara di cache aplikasi (pemilik 28/11/2026, Log Q-404). Saat dicoba di HP, cache Cuanku PoS 45,8 MB:
 * salinan foto yang dipilih/difoto (ImagePicker), hasil potongan (ImageManipulator), gambar nota yang dibagikan
 * (react-native-view-shot), hasil Hapus latar, dan file backup manual yang sudah dikirim. Semua itu hanya dipakai sesaat:
 * foto produk yang disimpan sudah dipindah ke folder foto aplikasi (db/foto.ts), dan file yang dikirim ke WhatsApp/Drive sudah
 * disalin oleh aplikasi tujuannya.
 *
 * Dijalankan sekali saat aplikasi dibuka; hanya file yang lebih tua dari sehari (bukan yang mungkin sedang dipakai, mis. foto
 * yang sedang dipotong atau nota yang baru dibagikan). Model Hapus latar (`drishti_asset_cache`) dan isi cache lain yang tidak
 * dikenal sengaja tidak disentuh. Gagal menghapus tidak mengganggu user (dicoba lagi saat dibuka berikutnya).
 * Versi web (pratinjau browser) tidak punya file sementara: file-sementara.web.ts.
 */
import { Directory, File, Paths } from 'expo-file-system';

import { logAppError } from './catatan-kesalahan';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Folder di cache yang seluruh isinya file sementara. */
const TEMP_FOLDERS = ['ImagePicker', 'ImageManipulator', 'cadangan'];
/** File sementara langsung di cache: gambar nota/QRIS yang dibagikan, hasil Hapus latar. */
const TEMP_FILE = /^(ReactNative-snapshot-image.*\.png|hapus-latar-\d+\.jpg)$/;

/**
 * Waktu terakhir file diubah (milidetik), lewat `info()` (properti langsung bisa kosong di Android). Tidak terbaca → null
 * (file dibiarkan). Nilai dalam detik (bila ada versi yang begitu) diubah ke milidetik.
 */
function modifiedAt(file: File): number | null {
  const time = file.info().modificationTime;
  if (typeof time !== 'number' || !Number.isFinite(time)) return null;
  return time < 1e12 ? time * 1000 : time;
}

/** Hapus file yang lebih tua dari `maxAgeMs` di satu folder (beserta subfoldernya). Jumlah file yang dihapus. */
function removeOld(dir: Directory, isTemp: (name: string) => boolean, now: number, maxAgeMs: number): number {
  let removed = 0;
  for (const entry of dir.list()) {
    if (entry instanceof Directory) {
      // Subfolder hanya ditelusuri di folder sementara (mis. ImagePicker/…), bukan folder lain di cache
      if (isTemp(entry.name)) removed += removeOld(entry, () => true, now, maxAgeMs);
      continue;
    }
    const modified = modifiedAt(entry as File);
    if (isTemp(entry.name) && modified !== null && now - modified > maxAgeMs) {
      entry.delete();
      removed++;
    }
  }
  return removed;
}

/** Bersihkan file sementara yang lebih tua dari sehari. Hasil: jumlah file yang dihapus. */
export function cleanTempFiles(now = Date.now(), maxAgeMs = DAY_MS): number {
  try {
    const cache = new Directory(Paths.cache);
    if (!cache.exists) return 0;
    let removed = removeOld(cache, (name) => TEMP_FILE.test(name), now, maxAgeMs);
    for (const name of TEMP_FOLDERS) {
      const folder = new Directory(Paths.cache, name);
      if (folder.exists) removed += removeOld(folder, () => true, now, maxAgeMs);
    }
    return removed;
  } catch (error) {
    logAppError('lainnya', error, 'bersihkan file sementara');
    return 0;
  }
}
