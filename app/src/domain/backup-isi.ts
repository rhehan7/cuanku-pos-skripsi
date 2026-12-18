/**
 * Isi file cadangan selain database (Fitur 6, spesifikasi 6.1 "Isi file" dan "Pindah HP"): pengaturan mana yang ikut, dan
 * alamat foto yang disesuaikan saat dipulihkan. Murni (tanpa file/penyimpanan), supaya bisa diuji tuntas tanpa HP.
 *
 * Kenapa alamat foto perlu disesuaikan: database menyimpan alamat LENGKAP file foto (`products.photo_uri`, pengaturan QRIS),
 * mis. "file:///data/user/0/host.exp.exponent/files/foto/<uuid>.webp". Folder aplikasi berbeda di HP lain, setelah install
 * ulang, dan antara Expo Go dan versi build, jadi alamat lama tidak berlaku lagi. Di dalam cadangan foto disimpan dengan
 * nama saja ("foto/<uuid>.webp"); saat dipulihkan alamatnya dibuat ulang memakai folder foto HP tujuan.
 */

/** Nama berkas di dalam cadangan (lihat backup-kemas.ts). */
export const BACKUP_DB_ENTRY = 'database.sqlite';
export const BACKUP_SETTINGS_ENTRY = 'pengaturan.json';
export const BACKUP_PHOTO_FOLDER = 'foto';
/**
 * Catatan kesalahan aplikasi (pemilik 19/11/2026, Log Q-288: salah satu dari tiga jalur laporan kesalahan). Ikut dikemas
 * supaya file cadangan yang dikirim ke tim Cuanku bisa dipakai mencari penyebab masalah; TIDAK dipulihkan (restore tidak
 * menimpa catatan kesalahan HP tujuan).
 */
export const BACKUP_ERROR_LOG_ENTRY = 'catatan-kesalahan.json';

/**
 * Pengaturan yang ikut dicadangkan: pengaturan toko & tampilan (`setting.*`: nama/catatan nota, harga, MDR & gambar QRIS,
 * mode tampilan, ukuran huruf, getar, petunjuk) + ukuran kertas dan kecepatan printer.
 * TIDAK ikut (tetap milik HP tujuan / sementara):
 * - `cms.*`: aktivasi CMS dan nomor HP (installation id). HP baru diaktifkan ulang oleh admin (spesifikasi "Ganti HP"),
 *   dan nomor HP harus tetap unik per HP untuk sinkronisasi kelak.
 * - `printer.terakhir`: printer yang tersambung ke HP lama; HP baru perlu memasangkan printer sendiri lewat Bluetooth.
 * - `pin.*`: PIN pemilik disimpan terpisah di penyimpanan aman HP dan sengaja tidak ikut tersalin (Log Q-179 a).
 * - keranjang & draf edit (`transaksi.*`), pesanan yang sedang diubah, alat pratinjau (`pratinjau.*`, `uji.*`, `uat.*`),
 *   tanda petunjuk sudah dilihat (`hint.*`, bisa dipakai orang lain di HP baru), dan data pratinjau web (`db.*`; di HP
 *   data toko ada di database). Catatan kesalahan (`log.galat`) dikemas terpisah, lihat BACKUP_ERROR_LOG_ENTRY.
 */
export function isBackedUpSetting(key: string): boolean {
  return key.startsWith('setting.') || key === 'printer.kertas' || key === 'printer.kecepatan';
}

/** Ambil pengaturan yang ikut dicadangkan dari semua isi penyimpanan kecil HP (nilai kosong dilewati). */
export function pickBackupSettings(entries: Iterable<readonly [string, string | null]>): Record<string, string> {
  const picked: Record<string, string> = {};
  for (const [key, value] of entries) if (value !== null && isBackedUpSetting(key)) picked[key] = value;
  return picked;
}

// Nama file foto buatan aplikasi: UUID + ekstensi gambar (foto.ts). Nama lain tidak dianggap foto aplikasi.
const PHOTO_NAME = /^[A-Za-z0-9-]{1,64}\.(webp|jpg|jpeg|png)$/i;

/** Nama file foto aplikasi dari alamat lengkapnya ("…/foto/<uuid>.webp" → "<uuid>.webp"); bukan foto aplikasi → null. */
export function photoFileName(uri: string | null | undefined): string | null {
  if (!uri) return null;
  const parts = uri.split(/[\\/]/);
  const name = parts.at(-1) ?? '';
  return parts.at(-2) === BACKUP_PHOTO_FOLDER && PHOTO_NAME.test(name) ? name : null;
}

/** Nama berkas foto di dalam cadangan ("foto/<uuid>.webp"). */
export const photoEntryName = (fileName: string) => `${BACKUP_PHOTO_FOLDER}/${fileName}`;

/** Nama file foto dari nama berkas cadangan ("foto/<uuid>.webp" → "<uuid>.webp"); berkas lain → null. */
export function photoNameFromEntry(entryName: string): string | null {
  const prefix = `${BACKUP_PHOTO_FOLDER}/`;
  if (!entryName.startsWith(prefix)) return null;
  const name = entryName.slice(prefix.length);
  return PHOTO_NAME.test(name) ? name : null;
}

/** Alamat foto QRIS di pengaturan (`setting.qris`, bentuk JSON dari pengaturan.ts); bukan foto → null. */
function qrisPhotoUri(raw: string | undefined): string | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { kind?: unknown; uri?: unknown };
    return parsed.kind === 'foto' && typeof parsed.uri === 'string' ? parsed.uri : null;
  } catch {
    return null;
  }
}

/**
 * Foto yang perlu dikemas: foto produk (termasuk produk diarsip, karena riwayatnya tetap bisa dibuka) + foto QRIS toko.
 * Hasil berupa nama file unik; foto yang dipakai dua kali dikemas sekali.
 */
export function photosToBackup(productPhotoUris: readonly (string | null)[], settings: Record<string, string>): string[] {
  const names = new Set<string>();
  for (const uri of [...productPhotoUris, qrisPhotoUri(settings['setting.qris'])]) {
    const name = photoFileName(uri);
    if (name) names.add(name);
  }
  return [...names];
}

/**
 * Foto di folder foto yang tidak dipakai lagi setelah restore (pemilik 20/11/2026, Log Q-323 f): tidak dirujuk produk mana
 * pun (termasuk yang diarsip) maupun QRIS. Dihapus supaya foto toko sebelum restore tidak menumpuk di HP setiap kali
 * restore. Aman, karena foto-foto itu sudah ikut terkemas DI DALAM file cadangan pengaman yang dibuat sesaat sebelum
 * restore. Hanya file bernama foto aplikasi yang dipertimbangkan; file lain di folder tidak disentuh.
 */
export function unusedPhotos(folderNames: readonly string[], productPhotoUris: readonly (string | null)[], settings: Record<string, string>): string[] {
  const used = new Set(photosToBackup(productPhotoUris, settings));
  return folderNames.filter((name) => PHOTO_NAME.test(name) && !used.has(name));
}

/** Folder foto + nama file → alamat lengkap (tanpa garis miring ganda). */
const joinUri = (folderUri: string, name: string) => `${folderUri.replace(/\/+$/, '')}/${name}`;

/**
 * Alamat foto setelah dipulihkan: foto aplikasi dipindah ke folder foto HP tujuan; alamat lain dibiarkan apa adanya
 * (null / bukan foto aplikasi). `restoredNames` = foto yang benar-benar ada di cadangan: foto yang hilang dari cadangan
 * dikosongkan (null), supaya produk tampil tanpa foto, bukan gambar rusak.
 */
export function relocatePhotoUri(uri: string | null, photoFolderUri: string, restoredNames: ReadonlySet<string>): string | null {
  const name = photoFileName(uri);
  if (!name) return uri;
  return restoredNames.has(name) ? joinUri(photoFolderUri, name) : null;
}

/**
 * Rencana menulis pengaturan saat restore: hasilnya sama persis dengan toko saat dicadangkan. `set` = nilai dari cadangan
 * (alamat foto QRIS disesuaikan; foto QRIS yang hilang → pengaturan QRIS dihapus, jadi QRIS terkunci dan dijelaskan, bukan
 * gambar rusak); `remove` = pengaturan sekarang yang tidak ada di cadangan (mis. QRIS belum diatur saat dicadangkan).
 * Pengaturan yang tidak ikut dicadangkan (aktivasi CMS, printer tersambung, PIN) tidak disentuh.
 */
export function settingsRestorePlan(
  current: Record<string, string>,
  backup: Record<string, string>,
  photoFolderUri: string,
  restoredNames: ReadonlySet<string>,
): { set: Record<string, string>; remove: string[] } {
  const set: Record<string, string> = {};
  for (const [key, value] of Object.entries(backup)) {
    if (!isBackedUpSetting(key)) continue;
    if (key !== 'setting.qris') {
      set[key] = value;
      continue;
    }
    const uri = qrisPhotoUri(value);
    if (!uri) set[key] = value;
    else {
      const moved = relocatePhotoUri(uri, photoFolderUri, restoredNames);
      if (moved) set[key] = JSON.stringify({ kind: 'foto', uri: moved });
    }
  }
  const remove = Object.keys(current).filter((key) => isBackedUpSetting(key) && !(key in set));
  return { set, remove };
}

// Awal setiap file database SQLite ("SQLite format 3" + byte nol), lihat sqlite.org/fileformat.html
const SQLITE_HEADER = 'SQLite format 3\u0000';

/**
 * Salinan database siap dibuka di memori: bukan database SQLite → null (cadangan rusak). Database di HP memakai mode WAL
 * (byte 18 & 19 bernilai 2); database di memori tidak bisa membuka mode WAL, jadi kedua byte diubah menjadi 1 (mode jurnal
 * biasa, sesuai format resmi SQLite). Isi data tidak berubah, dan database HP tujuan tetap memakai modenya sendiri.
 */
export function sqliteForMemory(bytes: Uint8Array): Uint8Array | null {
  if (bytes.length < 100) return null;
  for (let i = 0; i < SQLITE_HEADER.length; i++) if (bytes[i] !== SQLITE_HEADER.charCodeAt(i)) return null;
  const copy = bytes.slice();
  if (copy[18] === 2) copy[18] = 1;
  if (copy[19] === 2) copy[19] = 1;
  return copy;
}

/** Baca isi `pengaturan.json` dari cadangan; rusak / bukan objek teks → null (cadangan dianggap rusak). */
export function parseBackupSettings(text: string): Record<string, string> | null {
  try {
    const parsed: unknown = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const entries = Object.entries(parsed as Record<string, unknown>);
    return entries.every(([, value]) => typeof value === 'string') ? Object.fromEntries(entries as [string, string][]) : null;
  } catch {
    return null;
  }
}
