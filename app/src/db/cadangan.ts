/**
 * Membuat dan memulihkan file cadangan `.cuanku` di HP (Fitur 6, spesifikasi 6.1, Log Q-222). Aturannya ada di domain
 * (backup.ts: daftar isi & versi; backup-kemas.ts: bentuk file; backup-isi.ts: pengaturan & alamat foto); file ini hanya
 * membaca/menulis database, foto, dan pengaturan.
 *
 * Kenapa memakai salinan database di memori (serialize/deserialize) dan "backup API" SQLite, bukan menyalin/menimpa file
 * `cuanku.db`: database sedang terbuka dipakai aplikasi. Salinan lewat serialize selalu utuh (tidak setengah tertulis), dan
 * pemulihan lewat backup API mengganti seluruh isi database dalam satu langkah: berhasil semua atau tidak berubah sama sekali
 * (restore atomic, spesifikasi 6.1), tanpa menutup database yang sedang dipakai layar lain.
 *
 * Versi web (pratinjau browser, penyimpanan lain): cadangan.web.ts; jenis bersama: cadangan.shared.ts.
 */
import * as SQLite from 'expo-sqlite';
import * as Sharing from 'expo-sharing';
import { Directory, File, Paths } from 'expo-file-system';

import {
  autoBackupsToRemove,
  BACKUP_APP,
  BACKUP_FORMAT,
  backupFileName,
  backupSpaceProblem,
  checkRestore,
  parseBackupFileName,
  safetyBackupsToRemove,
  type BackupKind,
  type BackupManifest,
} from '@/domain/backup';
import {
  BACKUP_DB_ENTRY,
  BACKUP_ERROR_LOG_ENTRY,
  BACKUP_SETTINGS_ENTRY,
  parseBackupSettings,
  photoEntryName,
  photoFileName,
  photoNameFromEntry,
  photosToBackup,
  pickBackupSettings,
  relocatePhotoUri,
  settingsRestorePlan,
  sqliteForMemory,
  unusedPhotos,
} from '@/domain/backup-isi';
import { measure, measureAsync } from '@/build/ukur';
import { crc32Chunked, packBackup, unpackBackup, type BackupEntry } from '@/domain/backup-kemas';
import type { BackupPlace } from '@/domain/backup-riwayat';
import { EMPTY_CART } from '@/domain/keranjang';
import { installationId } from '@/sync/perangkat';
import { getDb, migrateDatabase, schemaVersion, applyConnectionSettings } from './database';
import { clearEditCart } from './edit-draft';
import { readErrorLog } from './catatan-kesalahan';
import { saveCart } from './keranjang';
import { readFreeStorage } from './memori';
import { abandonOrderCart } from './pesanan-keranjang';
import { getPref, prefKeys, removePref, setPref } from './prefs';
import { BackupSpaceError, LAST_AUTO_KEY, type KeptBackup, type OpenedBackup, type PickedFile } from './cadangan.shared';
import { recordBackup } from './riwayat-cadangan';

export { BackupSpaceError } from './cadangan.shared';
export type { KeptBackup, OpenedBackup, PickedFile } from './cadangan.shared';


function folder(parent: Directory, name: string): Directory {
  const dir = new Directory(parent, name);
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return dir;
}
/** Folder foto aplikasi (sama dengan foto.ts). */
const photoDir = () => folder(Paths.document, 'foto');
/** Cadangan otomatis & pengaman disimpan di HP (folder aplikasi, ikut terhapus bila aplikasi di-uninstall). */
const keptBackupDir = () => folder(Paths.document, 'cadangan');
/** Cadangan manual hanya sementara di cache: langsung dibagikan lewat menu Bagikan (WhatsApp / Google Drive / simpan di HP). */
const shareBackupDir = () => folder(Paths.cache, 'cadangan');

/** Hapus salinan sementara cadangan manual sebelumnya. Gagal menghapus satu file tidak menggagalkan cadangan baru. */
function clearShareFolder() {
  for (const item of shareBackupDir().list()) {
    if (!(item instanceof File) || !item.name.endsWith('.cuanku')) continue;
    try {
      item.delete();
    } catch {
      // Dicoba lagi saat cadangan manual berikutnya
    }
  }
}

const allSettings = () => pickBackupSettings(prefKeys().map((key) => [key, getPref(key)] as const));

export interface CreatedBackup {
  file: File;
  manifest: BackupManifest;
}

/**
 * Buat file cadangan dari data sekarang. `storeName` = nama toko yang tampil di nota (dari layar, karena nama CMS dibaca
 * di sana). Foto yang filenya sudah tidak ada dilewati (produk tetap tercadangkan, hanya tanpa foto itu).
 */
export async function createBackup(kind: BackupKind, storeName: string | null): Promise<CreatedBackup> {
  const db = getDb();
  const now = new Date();
  // Salinan utuh database saat ini (tidak terpengaruh tulisan yang terjadi sesudahnya). Database memakai WAL (Log Q-439):
  // penanda mode di kepala salinan dikembalikan ke mode biasa, supaya file cadangan bisa dibuka di memori oleh versi
  // aplikasi mana pun (salinan bermode WAL gagal dibuka: "unable to open database file")
  const raw = await db.serializeAsync();
  const dbBytes = sqliteForMemory(raw) ?? raw;
  const settings = allSettings();
  const productPhotos = db.getAllSync<{ photo_uri: string }>('SELECT photo_uri FROM products WHERE photo_uri IS NOT NULL').map((row) => row.photo_uri);
  const entries: BackupEntry[] = [
    { name: BACKUP_DB_ENTRY, data: dbBytes },
    { name: BACKUP_SETTINGS_ENTRY, data: new TextEncoder().encode(JSON.stringify(settings)) },
    // Catatan kesalahan ikut dikemas (Log Q-288), tidak dipulihkan saat restore
    { name: BACKUP_ERROR_LOG_ENTRY, data: new TextEncoder().encode(JSON.stringify(readErrorLog())) },
  ];
  const photos: BackupManifest['photos'] = [];
  for (const name of photosToBackup(productPhotos, settings)) {
    const file = new File(photoDir(), name);
    if (!file.exists) continue;
    const data = await file.bytes();
    entries.push({ name: photoEntryName(name), data });
    photos.push({ name, bytes: data.length });
  }
  const count = (sql: string) => db.getFirstSync<{ n: number }>(sql)?.n ?? 0;
  const manifest: BackupManifest = {
    app: BACKUP_APP,
    format: BACKUP_FORMAT,
    dbVersion: schemaVersion(db),
    createdAt: now.toISOString(),
    kind,
    storeName,
    deviceId: installationId(),
    photos,
    counts: {
      products: count('SELECT COUNT(*) AS n FROM products WHERE archived_at IS NULL'),
      transactions: count('SELECT COUNT(*) AS n FROM transactions'),
      customers: count('SELECT COUNT(*) AS n FROM customers WHERE archived_at IS NULL'),
    },
  };
  const packed = packBackup(manifest, entries);
  // Memori dicek sebelum menulis: file setengah tertulis karena memori penuh bisa dikira cadangan yang baik
  const spaceProblem = backupSpaceProblem('cadangan', packed.length, readFreeStorage());
  if (spaceProblem) throw new BackupSpaceError(spaceProblem);
  // Cadangan manual sebelumnya sudah dibagikan (WhatsApp / Drive / simpan di HP), jadi salinan sementaranya dibuang dulu
  // supaya tidak menumpuk di memori HP setiap kali user membuat cadangan
  if (kind === 'manual') clearShareFolder();
  const dir = kind === 'manual' ? shareBackupDir() : keptBackupDir();
  const name = backupFileName(now, kind);
  const file = new File(dir, name);
  // Ditulis ke file sementara dulu lalu dipindah ke nama aslinya: bila Android menghentikan aplikasi di tengah penulisan
  // (cadangan malam dibuat saat aplikasi ditinggalkan, Log Q-418), yang tertinggal hanya file sementara yang tidak dikenali
  // sebagai cadangan (dibuang di pruneAutoBackups), bukan file cadangan setengah jadi yang dikira utuh
  const temp = new File(dir, `${name}${TEMP_SUFFIX}`);
  if (temp.exists) temp.delete();
  temp.create();
  // `write` di expo-file-system SDK 58 = async (versi sinkron: `writeSync`); tanpa await, file bisa dipindah/dipakai sebelum isinya
  // tertulis. Penyebab dua cadangan pengaman 0 byte di HP pemilik 02/12/2026 (Log Q-450)
  await temp.write(packed);
  if (file.exists) file.delete();
  temp.moveSync(file);
  // Diperiksa ulang setelah ditulis (Log Q-450): ukuran file di HP harus sama persis dengan isi yang dikemas. Dua cadangan
  // pengaman ditemukan rusak ("bukan file cadangan Cuanku") di HP pemilik 02/12/2026; cadangan yang tidak utuh dihapus dan
  // dianggap gagal, supaya tidak pernah ada cadangan rusak yang dikira aman. Untuk cadangan pengaman: pemulihan ikut batal
  // dan data sekarang tidak disentuh (restoreFrom berhenti di langkah 1)
  const writtenSize = new File(dir, name).size ?? -1;
  if (writtenSize !== packed.length) {
    try {
      new File(dir, name).delete();
    } catch {
      // Gagal menghapus: tetap dilaporkan gagal di bawah
    }
    throw new Error(`Cadangan tidak tertulis utuh: ${writtenSize} dari ${packed.length} byte (${name})`);
  }
  // Cadangan pengaman disimpan 3 terbaru (Log Q-452); yang baru saja tertulis utuh selalu termasuk
  if (kind === 'pengaman') {
    for (const old of safetyBackupsToRemove(keptBackups())) {
      try {
        new File(old.uri).delete();
      } catch {
        // Gagal menghapus file lama tidak mengganggu pemulihan: dicoba lagi saat cadangan pengaman berikutnya
      }
    }
  }
  // Cadangan manual: "Backup terakhir" baru dicatat saat user menyatakan file sudah tersimpan (markBackupSaved), karena menu
  // Bagikan Android tidak memberi tahu apakah file benar-benar dikirim atau dibatalkan (temuan pemilik 20/11/2026, Log Q-344)
  if (kind === 'otomatis') {
    setPref(LAST_AUTO_KEY, manifest.createdAt);
    // Ikut dicatat di Riwayat backup (Log Q-418); satu baris per hari, pembaruan malam menggantikan catatan pagi
    recordBackup('hp', true, now);
    // Membuang salinan lama TIDAK di sini, tetapi oleh pemanggil sesudah tanda salinan malam ditulis (pruneAutoBackups, Log Q-542)
  }
  return { file, manifest };
}

/** Akhiran file sementara saat menulis cadangan (bukan pola nama cadangan, jadi tidak pernah tampil di daftar). */
const TEMP_SUFFIX = '.sementara';

/** Waktu cadangan otomatis terakhir (untuk `autoBackupDue`); belum pernah → null. */
export function lastAutoBackupAt(): Date | null {
  const raw = getPref(LAST_AUTO_KEY);
  return raw ? new Date(raw) : null;
}

/** Cadangan manual yang sudah dibuat, menunggu disimpan/dikirim user. */
export interface PreparedBackup {
  uri: string;
  name: string;
  manifest: BackupManifest;
}

/** [Buat Cadangan] langkah 1: buat file cadangan manual (sementara di HP, belum dibagikan). */
export async function prepareBackup(storeName: string | null): Promise<PreparedBackup> {
  const { file, manifest } = await createBackup('manual', storeName);
  return { uri: file.uri, name: file.name, manifest };
}

/**
 * Langkah 2: buka menu Bagikan Android untuk file itu (WhatsApp sendiri, Google Drive, simpan di HP; spesifikasi 6.1
 * "Tujuan simpan"). Selesai saat menu ditutup, baik file dikirim maupun dibatalkan (Android tidak membedakannya).
 */
export async function shareBackupFile(backup: PreparedBackup, dialogTitle: string): Promise<void> {
  // Judul menu dari halaman, karena istilahnya mengikuti mode tampilan (Log Q-470/Q-471)
  await Sharing.shareAsync(backup.uri, { mimeType: 'application/octet-stream', dialogTitle });
}

/**
 * File cadangan sudah tersimpan/terkirim ke `place` → dicatat di riwayat backup (Log Q-403); "Backup terakhir" di tile
 * Dashboard & halaman Backup dihitung dari riwayat itu (folder HP tidak dihitung aman).
 */
export function markBackupSaved(place: BackupPlace): void {
  recordBackup(place, false);
}

/**
 * Baca dan periksa file cadangan yang dipilih user (belum mengubah apa pun). Database di dalamnya diperiksa utuh
 * (integrity_check, versi sesuai daftar isi) sebelum dialog restore tampil, jadi file rusak ditolak lebih dulu.
 * `restore()` baru menimpa data setelah user setuju di dialog.
 */
/** Jeda singkat untuk layar (sentuhan, tombol Kembali, indikator) di sela pekerjaan berat di thread JS. */
const pauseForScreen = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

export async function openBackup(source: string | PickedFile): Promise<OpenedBackup> {
  // `string` = file di folder aplikasi (cadangan di HP ini); PickedFile = file pilihan user (izin baca dari pemilih file)
  let fileBytes: Uint8Array;
  try {
    fileBytes = await measureAsync('cadangan: baca file', () => (typeof source === 'string' ? new File(source).bytes() : source.bytes()));
  } catch (error) {
    const where = typeof source === 'string' ? source : source.name;
    return { ok: false, problem: 'RUSAK', detail: `baca file: ${String(error).slice(0, 160)} (${where.slice(0, 80)})` };
  }
  // CRC dihitung bertahap dengan jeda di antara potongan supaya layar tetap menanggapi (Log Q-446)
  const checksum = fileBytes.length >= 4 ? await measureAsync('cadangan: CRC bertahap', () => crc32Chunked(fileBytes, fileBytes.length - 4, pauseForScreen)) : undefined;
  const unpacked = measure('cadangan: bongkar isi', () => unpackBackup(fileBytes, checksum));
  // Rincian untuk menelusuri file yang ditolak (Log Q-450): ukuran + 8 byte pertama (penanda file cadangan ada di awal)
  const head = Array.from(fileBytes.slice(0, 8), (byte) => byte.toString(16).padStart(2, '0')).join(' ');
  if (!unpacked.ok) return { ...unpacked, detail: `bentuk file: ${unpacked.problem}, ${fileBytes.length} byte, awal [${head}]` };
  const { manifest, entries } = unpacked;
  const live = getDb();
  if (!checkRestore(manifest, { dbVersion: schemaVersion(live) }).ok)
    return { ok: false, problem: 'VERSI_BARU', detail: `versi: cadangan ${manifest.dbVersion}/${manifest.format}, aplikasi ${schemaVersion(live)}` };
  // Perkiraan ruang restore: cadangan pengaman data sekarang (kira-kira sebesar file ini) + foto dari file ini
  const spaceProblem = backupSpaceProblem('restore', fileBytes.length * 2, readFreeStorage());
  if (spaceProblem) return { ok: false, problem: 'MEMORI', message: spaceProblem, detail: `memori: sisa ${readFreeStorage()} byte` };
  const dbEntry = entries.find((entry) => entry.name === BACKUP_DB_ENTRY);
  const settingsEntry = entries.find((entry) => entry.name === BACKUP_SETTINGS_ENTRY);
  const settings = settingsEntry ? parseBackupSettings(new TextDecoder().decode(settingsEntry.data)) : null;
  const dbBytes = dbEntry ? sqliteForMemory(dbEntry.data) : null;
  if (!dbBytes || !settings)
    return { ok: false, problem: 'RUSAK', detail: `isi: database ${dbEntry ? `${dbEntry.data.length} byte, header ${dbBytes ? 'ok' : 'bukan SQLite'}` : 'tidak ada'}, pengaturan ${settings ? 'ok' : 'rusak'}` };
  let copy: SQLite.SQLiteDatabase;
  try {
    // Versi async: membuka salinan puluhan MB dan integrity_check berjalan di thread native, bukan thread JS (Log Q-446)
    copy = await measureAsync('cadangan: buka salinan', () => SQLite.deserializeDatabaseAsync(dbBytes));
  } catch (error) {
    return { ok: false, problem: 'RUSAK', detail: `buka salinan: ${String(error).slice(0, 160)}` };
  }
  let integrity = '';
  let copyVersion = -1;
  try {
    integrity = (await measureAsync('cadangan: integrity_check', () => copy.getFirstAsync<{ integrity_check: string }>('PRAGMA integrity_check')))?.integrity_check ?? '(kosong)';
    copyVersion = schemaVersion(copy);
  } catch (error) {
    integrity = `galat ${String(error).slice(0, 120)}`;
  }
  if (integrity !== 'ok' || copyVersion !== manifest.dbVersion) {
    copy.closeSync();
    return { ok: false, problem: 'RUSAK', detail: `periksa salinan: integrity_check ${integrity}, versi ${copyVersion} vs daftar isi ${manifest.dbVersion}` };
  }
  const photos = entries.flatMap((entry) => {
    const name = photoNameFromEntry(entry.name);
    return name ? [{ name, data: entry.data }] : [];
  });
  // Salinan ditutup tepat sekali: oleh restoreFrom (selesai/gagal) atau oleh discard (dialog dibatalkan)
  let isClosed = false;
  const closeCopy = () => {
    if (isClosed) return;
    isClosed = true;
    copy.closeSync();
  };
  return { ok: true, manifest, restore: () => restoreFrom(copy, settings, photos, closeCopy), discard: closeCopy };
}

/**
 * Pulihkan (spesifikasi 6.1 "Restore"), urutannya penting:
 * 1. Data sekarang dicadangkan dulu (cadangan pengaman); gagal → berhenti, data sekarang tidak disentuh.
 * 2. Foto dari cadangan ditulis ke folder foto (nama UUID, jadi tidak menimpa foto lain; foto yang sama dilewati).
 * 3. Di salinan memori: alamat foto disesuaikan ke folder HP ini, lalu dimigrasi ke versi aplikasi ini (cadangan lama).
 * 4. Seluruh isi database diganti dalam satu langkah (backup API). Gagal → database tetap seperti sebelum restore.
 * 5. Pengaturan ditulis sama persis dengan saat dicadangkan (aktivasi CMS, printer tersambung, PIN tidak disentuh).
 * 6. Foto yang tidak dipakai lagi dihapus (Log Q-323 f), supaya foto tidak menumpuk setiap kali restore. Aman: foto itu
 *    sudah ikut terkemas di dalam cadangan pengaman (langkah 1), jadi kembali lagi bila cadangan pengaman dipulihkan.
 * 7. Pekerjaan yang belum selesai dikosongkan: keranjang, draf edit transaksi, dan tanda pesanan yang sedang diubah/dibayar.
 *    Semuanya menunjuk produk/transaksi data sebelum restore (tidak ikut dicadangkan), jadi bisa salah atau tidak ada lagi.
 *    Dialog restore menyebutnya bila keranjang berisi (`restoreConfirmText` hasCart).
 */
async function restoreFrom(
  copy: SQLite.SQLiteDatabase,
  settings: Record<string, string>,
  photos: { name: string; data: Uint8Array }[],
  closeCopy: () => void,
) {
  try {
    await createBackup('pengaman', null);
    const dir = photoDir();
    for (const photo of photos) {
      const file = new File(dir, photo.name);
      if (file.exists) continue;
      file.create();
      // Ditunggu sampai tertulis (write async, lihat createBackup; Log Q-450)
      await file.write(photo.data);
    }
    const restoredNames = new Set(photos.map((restoredPhoto) => restoredPhoto.name));
    const rows = copy.getAllSync<{ id: string; photo_uri: string }>('SELECT id, photo_uri FROM products WHERE photo_uri IS NOT NULL');
    copy.withTransactionSync(() => {
      for (const row of rows) {
        if (!photoFileName(row.photo_uri)) continue;
        copy.runSync('UPDATE products SET photo_uri = ? WHERE id = ?', [relocatePhotoUri(row.photo_uri, dir.uri, restoredNames), row.id]);
      }
    });
    migrateDatabase(copy);
    await SQLite.backupDatabaseAsync({ sourceDatabase: copy, destDatabase: getDb() });
    // Isi cadangan ikut membawa penanda mode biasa ke database HP: mode WAL ditegaskan lagi dan isi log WAL langsung
    // dirapikan ke file utama, supaya keadaannya pasti sama dengan database yang baru dibuka (Log Q-439)
    getDb().execSync('PRAGMA wal_checkpoint(TRUNCATE);');
    applyConnectionSettings(getDb());
    const plan = settingsRestorePlan(allSettings(), settings, dir.uri, restoredNames);
    for (const key of plan.remove) removePref(key);
    for (const [key, value] of Object.entries(plan.set)) setPref(key, value);
    removeUnusedPhotos(dir);
    abandonOrderCart();
    clearEditCart();
    saveCart(EMPTY_CART);
  } finally {
    closeCopy();
  }
}

/** Hapus foto di folder foto yang tidak dirujuk data sekarang (produk, termasuk yang diarsip, dan QRIS). */
function removeUnusedPhotos(dir: Directory) {
  const files = dir.list().filter((item): item is File => item instanceof File);
  const productPhotos = getDb()
    .getAllSync<{ photo_uri: string }>('SELECT photo_uri FROM products WHERE photo_uri IS NOT NULL')
    .map((row) => row.photo_uri);
  const unused = new Set(unusedPhotos(files.map((photoFile) => photoFile.name), productPhotos, allSettings()));
  for (const file of files) {
    if (!unused.has(file.name)) continue;
    try {
      file.delete();
    } catch {
      // Gagal menghapus satu foto tidak menggagalkan restore yang sudah berhasil; dicoba lagi saat restore berikutnya
    }
  }
}

/** Cadangan otomatis & pengaman yang tersimpan di HP (terbaru dulu), jenis + waktu dibaca dari nama filenya. */
export function keptBackups(): KeptBackup[] {
  return keptBackupDir()
    .list()
    .flatMap((item) => {
      const info = item instanceof File ? parseBackupFileName(item.name) : null;
      return info ? [{ name: item.name, uri: item.uri, kind: info.kind, createdAt: info.createdAt }] : [];
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Pulihkan dari cadangan otomatis / pengaman di HP ini (daftar di halaman Backup & Restore). */
export const openKeptBackup = (backup: KeptBackup): Promise<OpenedBackup> => openBackup(backup.uri);

/**
 * Buang cadangan otomatis lama (satu per hari, 3 hari terbaru, AUTO_BACKUP_KEEP). Cadangan pengaman dibuang terpisah saat
 * pengaman baru dibuat (3 terbaru, SAFETY_BACKUP_KEEP, lihat createBackup); manual hanya salinan sementara yang dibuang saat
 * cadangan manual berikutnya. Sekalian file sementara sisa penulisan yang terputus (lihat createBackup): saat ini dipanggil,
 * penulisan sudah selesai, jadi file sementara yang masih ada pasti sisa lama.
 *
 * Dipanggil `runAutoBackupIfDue` sebagai langkah TERAKHIR, sesudah semua catatan backup tersimpan (Log Q-542): langkah ini
 * yang paling lama (membaca folder dan menghapus file), dan di HP UAT 12/12/2026 tugas latar terhenti tepat di sini. Akibatnya
 * Riwayat backup sudah tercatat tetapi tanda salinan malam belum, sehingga Dashboard menyatakan backup malam tidak berjalan.
 * Bila terhenti di sini sekarang, yang tertinggal hanya file lama yang dibuang pada backup berikutnya.
 */
export function pruneAutoBackups() {
  for (const item of keptBackupDir().list()) {
    if (item instanceof File && item.name.endsWith(TEMP_SUFFIX)) {
      try {
        item.delete();
      } catch {
        // Dicoba lagi saat cadangan otomatis berikutnya
      }
    }
  }
  for (const old of autoBackupsToRemove(keptBackups())) {
    try {
      new File(old.uri).delete();
    } catch {
      // Gagal menghapus file lama tidak mengganggu user: dicoba lagi saat cadangan otomatis berikutnya
    }
  }
}
