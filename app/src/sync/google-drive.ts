/**
 * Cadangan otomatis ke Google Drive milik toko (Fitur 6 tahap 2, Log Q-380): izin lewat modul native `CuankuGoogleDrive`
 * (app/modules/cuanku-google-drive, hanya build native), unggahan lewat Google Drive REST API langsung dari HP (tanpa server
 * Cuanku, gratis). Aturan (nama folder, cadangan mana yang diunggah, sisa 7) ada di `domain/backup-drive.ts`.
 *
 * Tidak ada tugas latar: unggahan dicoba setiap cadangan otomatis harian berjalan (saat aplikasi dibuka / aktif lagi, lihat
 * `useAutoBackup`), jadi yang gagal (tanpa internet) otomatis dicoba lagi berikutnya. Wi-Fi maupun data seluler (Q-380 (2)).
 * Keadaan disimpan per HP (kunci `drive.*`, tidak ikut file cadangan: izin Google melekat di HP ini).
 */
import { requireOptionalNativeModule, type NativeModule } from 'expo';
import { File, UploadType } from 'expo-file-system';

import { keptBackups } from '@/db/cadangan';
import { recordBackup } from '@/db/riwayat-cadangan';
import { logAppError } from '@/db/catatan-kesalahan';
import { getPref, removePref, setPref } from '@/db/prefs';
import { driveFilesToDelete, driveFolderName, pendingUpload } from '@/domain/backup-drive';

declare class NativeGoogleDrive extends NativeModule {
  authorize(interactive: boolean): Promise<{ accessToken: string | null; email: string | null }>;
  clearToken(token: string): Promise<boolean>;
  revoke(email: string): Promise<boolean>;
}

const native = requireOptionalNativeModule<NativeGoogleDrive>('CuankuGoogleDrive');

/** false di Expo Go / browser (modul native belum ada): pilihan Google Drive tidak ditampilkan. */
export const googleDriveAvailable = native !== null;

const ACCOUNT_KEY = 'drive.akun';
const LAST_UPLOAD_KEY = 'drive.unggahan-terakhir';
const PROBLEM_KEY = 'drive.masalah';
const FOLDER_KEY = 'drive.folder';

/** Masalah unggahan terakhir yang perlu tindakan user: izin perlu diberikan lagi (layar izin Google). */
export type DriveProblem = 'PERLU_IZIN' | 'GAGAL';

export interface DriveState {
  /** Email akun Google yang terhubung; null = belum dihubungkan. */
  account: string | null;
  lastUpload: { name: string; at: string } | null;
  problem: DriveProblem | null;
}

export function driveState(): DriveState {
  const last = getPref(LAST_UPLOAD_KEY);
  const problem = getPref(PROBLEM_KEY);
  return {
    account: getPref(ACCOUNT_KEY),
    lastUpload: last ? (JSON.parse(last) as { name: string; at: string }) : null,
    problem: problem === 'PERLU_IZIN' || problem === 'GAGAL' ? problem : null,
  };
}

/** Kode kegagalan dari modul native (CodedException). */
const errorCode = (error: unknown) => (typeof error === 'object' && error !== null && 'code' in error ? String((error as { code: unknown }).code) : '');

export type ConnectResult = { ok: true; email: string } | { ok: false; code: 'BATAL' | 'TIDAK_DIDUKUNG' | 'GAGAL' };

/** Nama pengganti saat email akun belum terbaca (tersimpan di HP sejak versi sebelumnya, jangan diganti teksnya). */
export const UNKNOWN_DRIVE_ACCOUNT = 'Akun Google';

/**
 * Email akun dari Google Drive sendiri (about.get, cukup dengan izin drive.file yang sudah ada): layar izin Google di Android
 * tidak memberi email tanpa izin tambahan, padahal user perlu tahu akun mana tempat cadangannya diunggah (pemilik 01/12/2026).
 */
async function fetchDriveEmail(token: string): Promise<string | null> {
  try {
    const response = await driveFetch(token, 'https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)');
    const body = (await response.json()) as { user?: { emailAddress?: string } };
    return body.user?.emailAddress ?? null;
  } catch {
    return null;
  }
}

/**
 * Akun yang terhubung sebelum email bisa dibaca (tersimpan "Akun Google") → email diambil diam-diam bila ada internet. Gagal
 * tidak apa-apa: dicoba lagi saat halaman Backup dibuka berikutnya. Hasil: true bila email baru tersimpan.
 */
export async function fillMissingDriveEmail(): Promise<boolean> {
  if (!native || getPref(ACCOUNT_KEY) !== UNKNOWN_DRIVE_ACCOUNT) return false;
  try {
    const { accessToken } = await native.authorize(false);
    const email = accessToken ? await fetchDriveEmail(accessToken) : null;
    if (!email || getPref(ACCOUNT_KEY) !== UNKNOWN_DRIVE_ACCOUNT) return false;
    setPref(ACCOUNT_KEY, email);
    return true;
  } catch {
    return false;
  }
}

/** [Hubungkan Google Drive]: layar izin Google (pilih akun + setujui), lalu akun dicatat. */
export async function connectGoogleDrive(): Promise<ConnectResult> {
  if (!native) return { ok: false, code: 'TIDAK_DIDUKUNG' };
  try {
    const { email, accessToken } = await native.authorize(true);
    const account = email ?? (accessToken ? await fetchDriveEmail(accessToken) : null) ?? UNKNOWN_DRIVE_ACCOUNT;
    setPref(ACCOUNT_KEY, account);
    removePref(PROBLEM_KEY);
    return { ok: true, email: account };
  } catch (error) {
    const code = errorCode(error);
    if (code !== 'BATAL') logAppError('lainnya', error, 'hubungkan Google Drive');
    return { ok: false, code: code === 'BATAL' || code === 'TIDAK_DIDUKUNG' ? code : 'GAGAL' };
  }
}

/** [Putuskan]: unggahan berhenti; izin Drive dicabut di Google bila bisa (gagal mencabut tidak menahan user). */
export async function disconnectGoogleDrive(): Promise<void> {
  const account = getPref(ACCOUNT_KEY);
  for (const key of [ACCOUNT_KEY, LAST_UPLOAD_KEY, PROBLEM_KEY, FOLDER_KEY]) removePref(key);
  if (native && account) {
    try {
      await native.revoke(account);
    } catch (error) {
      logAppError('lainnya', error, 'putuskan Google Drive');
    }
  }
}

/** Token ditolak Drive (kedaluwarsa / dicabut) → dibuang lalu diambil ulang sekali. */
class AuthExpired extends Error {}

const DRIVE = 'https://www.googleapis.com/drive/v3/files';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';

/** Permintaan Drive REST dengan token; 401 → AuthExpired, status lain bukan 2xx → Error. */
async function driveFetch(token: string, url: string, init: RequestInit = {}): Promise<Response> {
  const response = await fetch(url, { ...init, headers: { Authorization: `Bearer ${token}`, ...(init.headers ?? {}) } });
  if (response.status === 401) throw new AuthExpired();
  if (!response.ok) throw new Error(`Drive ${init.method ?? 'GET'} ${response.status}`);
  return response;
}

/**
 * Folder cadangan di Drive: dipakai ulang bila sudah ada (id disimpan; izin drive.file hanya melihat folder buatan Cuanku),
 * dibuat bila belum. Nama toko berganti → folder baru dengan nama baru.
 */
async function ensureFolder(token: string, name: string): Promise<string> {
  const saved = getPref(FOLDER_KEY);
  if (saved) {
    const { id, folderName } = JSON.parse(saved) as { id: string; folderName: string };
    // Folder bisa dihapus / dibuang ke tempat sampah oleh user di aplikasi Drive: diperiksa dulu, supaya cadangan tidak
    // diunggah ke folder di tempat sampah (atau gagal terus bila sudah dihapus permanen) (Log Q-403)
    if (folderName === name) {
      try {
        const folder = (await (await driveFetch(token, `${DRIVE}/${id}?fields=trashed`)).json()) as { trashed?: boolean };
        if (!folder.trashed) return id;
      } catch (error) {
        if (error instanceof AuthExpired) throw error;
      }
    }
  }
  // Tanda kutip di nama ditulis \' supaya pencarian Drive tidak rusak
  const query = `mimeType='application/vnd.google-apps.folder' and name='${name.replace(/'/g, "\\'")}' and trashed=false`;
  const found = (await (await driveFetch(token, `${DRIVE}?q=${encodeURIComponent(query)}&fields=files(id)`)).json()) as { files: { id: string }[] };
  const id =
    found.files[0]?.id ??
    ((await (
      await driveFetch(token, DRIVE, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, mimeType: 'application/vnd.google-apps.folder' }) })
    ).json()) as { id: string }).id;
  setPref(FOLDER_KEY, JSON.stringify({ id, folderName: name }));
  return id;
}

/**
 * Unggah satu file cadangan (unggahan "resumable" Drive: daftar dulu nama + folder, lalu isi file dikirim dari file di HP
 * tanpa dibaca ke memori JS), lalu buang cadangan otomatis lama di folder itu sehingga tersisa 7.
 */
async function uploadWith(token: string, uri: string, name: string, folderName: string): Promise<void> {
  const folderId = await ensureFolder(token, folderName);
  const session = await driveFetch(token, `${UPLOAD}?uploadType=resumable`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': 'application/octet-stream' },
    body: JSON.stringify({ name, parents: [folderId] }),
  });
  const location = session.headers.get('Location');
  if (!location) throw new Error('Drive: alamat unggah tidak ada');
  const sent = await new File(uri).upload(location, { httpMethod: 'PUT', uploadType: UploadType.BINARY_CONTENT, headers: { 'Content-Type': 'application/octet-stream' } });
  if (sent.status === 401) throw new AuthExpired();
  if (sent.status < 200 || sent.status >= 300) throw new Error(`Drive unggah ${sent.status}`);
  const listed = (await (await driveFetch(token, `${DRIVE}?q=${encodeURIComponent(`'${folderId}' in parents and trashed=false`)}&fields=files(id,name)&pageSize=100`)).json()) as {
    files: { id: string; name: string }[];
  };
  for (const old of driveFilesToDelete(listed.files)) await driveFetch(token, `${DRIVE}/${old.id}`, { method: 'DELETE' });
}

/** Token diambil diam-diam; ditolak Drive sekali (kedaluwarsa) → dibuang dan diambil yang baru. */
async function uploadWithFreshToken(module: NativeGoogleDrive, uri: string, name: string, folderName: string): Promise<void> {
  for (let attempt = 0; ; attempt++) {
    const { accessToken } = await module.authorize(false);
    if (!accessToken) throw new Error('Drive: token kosong');
    try {
      await uploadWith(accessToken, uri, name, folderName);
      return;
    } catch (error) {
      if (!(error instanceof AuthExpired) || attempt > 0) throw error;
      await module.clearToken(accessToken);
    }
  }
}

// Penjaga supaya dua pemicu yang hampir bersamaan tidak mengunggah file yang sama dua kali
let isUploading = false;

/*
 * Pita Dashboard "Cadangan belum terunggah ke Google Drive" (pemilik 04/12/2026, Log Q-474) baru boleh tampil setelah
 * unggahan dicoba di sesi ini: saat aplikasi dibuka, catatan gagal semalam masih ada sampai percobaan ulang 2 detik
 * kemudian selesai. Tanpa penanda ini pita muncul lalu hilang lagi (berkedip) padahal unggahan pagi berhasil.
 */
let hasTriedUploadThisSession = false;
const uploadListeners = new Set<() => void>();

/** Dipanggil setiap percobaan unggah otomatis selesai (berhasil / gagal / tidak ada yang perlu diunggah). */
export function onDriveUploadChange(listener: () => void): () => void {
  uploadListeners.add(listener);
  return () => {
    uploadListeners.delete(listener);
  };
}

function finishUploadAttempt(): void {
  hasTriedUploadThisSession = true;
  uploadListeners.forEach((listener) => listener());
}

/**
 * Masalah unggahan otomatis yang perlu diberitahukan di Dashboard; null = tidak ada (belum terhubung, belum dicoba di sesi
 * ini, atau unggahan terakhir berhasil).
 */
export function driveUploadWarning(): DriveProblem | null {
  if (!googleDriveAvailable || !hasTriedUploadThisSession) return null;
  const { account, problem } = driveState();
  return account ? problem : null;
}

/**
 * Unggah cadangan otomatis terbaru yang belum diunggah (dipanggil setelah cadangan otomatis harian). Diam bila belum
 * terhubung / tidak ada yang perlu diunggah; gagal dicatat (`problem`) dan dicoba lagi saat berikutnya. true = diunggah.
 */
export async function uploadPendingBackup(storeName: string | null): Promise<boolean> {
  if (!native || isUploading || !getPref(ACCOUNT_KEY)) return false;
  const last = driveState().lastUpload;
  const name = pendingUpload(
    keptBackups()
      // Bertanggal masa depan = dibuat saat jam HP salah: tidak boleh terus dianggap yang terbaru
      .filter((backup) => backup.kind === 'otomatis' && Date.parse(backup.createdAt) <= Date.now())
      .map((backup) => backup.name),
    last?.name ?? null,
  );
  const backup = name ? keptBackups().find((kept) => kept.name === name) : null;
  if (!backup) {
    finishUploadAttempt();
    return false;
  }
  isUploading = true;
  try {
    await uploadWithFreshToken(native, backup.uri, backup.name, driveFolderName(storeName));
    setPref(LAST_UPLOAD_KEY, JSON.stringify({ name: backup.name, at: new Date().toISOString() }));
    recordBackup('drive', true);
    removePref(PROBLEM_KEY);
    return true;
  } catch (error) {
    // Izin dicabut / perlu disetujui lagi: user diberi tahu di Pengaturan Toko; lainnya (mis. tanpa internet) dicoba lagi diam-diam
    setPref(PROBLEM_KEY, errorCode(error) === 'PERLU_IZIN' ? 'PERLU_IZIN' : 'GAGAL');
    if (errorCode(error) !== 'PERLU_IZIN') logAppError('lainnya', error, 'unggah cadangan ke Google Drive');
    return false;
  } finally {
    isUploading = false;
    finishUploadAttempt();
  }
}

export type ManualUploadResult = { ok: true } | { ok: false; code: 'PERLU_IZIN' | 'GAGAL' };

/**
 * [Buat Cadangan] → "Google Drive" saat Google Drive sudah dihubungkan (pemilik 28/11/2026, Log Q-403): file cadangan manual
 * langsung diunggah ke folder toko di akun yang dihubungkan, tanpa aplikasi Google Drive dan tanpa ditanya "sudah tersimpan?"
 * (hasilnya pasti diketahui). Cadangan manual tidak ikut dibuang oleh aturan "sisa 7" (hanya cadangan otomatis).
 */
export async function uploadManualBackup(uri: string, name: string, storeName: string | null): Promise<ManualUploadResult> {
  if (!native || !getPref(ACCOUNT_KEY)) return { ok: false, code: 'GAGAL' };
  try {
    await uploadWithFreshToken(native, uri, name, driveFolderName(storeName));
    recordBackup('drive', false);
    return { ok: true };
  } catch (error) {
    const code = errorCode(error) === 'PERLU_IZIN' ? 'PERLU_IZIN' : 'GAGAL';
    if (code === 'GAGAL') logAppError('lainnya', error, 'unggah cadangan manual ke Google Drive');
    return { ok: false, code };
  }
}
