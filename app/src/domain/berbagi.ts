/**
 * Tujuan berbagi file (Log Q-344 (3), Q-359; pemilik 21/11/2026 + 27/11/2026, Log Q-379). Murni tanpa UI/native.
 * - Simpan file cadangan: hanya aplikasi pilihan pemilik, "Whatsapp, Telegram, Folder lokal, dan Google Drive", bukan
 *   seluruh menu Bagikan Android. Aplikasi yang tidak terpasang tidak ditampilkan; folder HP selalu ada.
 * - Nota pesanan: langsung ke chat WhatsApp pelanggan (nomor dari data pelanggan).
 */
import { waNumber } from './pelanggan';

/** `drive-akun` = unggah langsung ke Google Drive yang dihubungkan di aplikasi (tanpa aplikasi Drive, Log Q-403). */
export type ShareTargetId = 'whatsapp-business' | 'whatsapp' | 'telegram' | 'drive' | 'drive-akun' | 'folder';

export interface ShareTarget {
  id: ShareTargetId;
  label: string;
  /** Nama paket Android aplikasi tujuan; null = simpan ke folder HP (pemilih folder Android) / unggah langsung (`drive-akun`). */
  packageName: string | null;
  /** Ada = pilihan tampil abu-abu; ditekan → alasan ini (jangan pernah diam). */
  disabledReason?: string;
}

/**
 * Aplikasi tujuan, urut tampil. WhatsApp Business di depan WhatsApp biasa: toko memakai katalog WhatsApp Business untuk
 * pesanan (Log Q-285), jadi chat toko umumnya ada di sana. Keduanya tampil bila keduanya terpasang.
 */
export const SHARE_APPS: readonly ShareTarget[] = [
  { id: 'whatsapp-business', label: 'WhatsApp Business', packageName: 'com.whatsapp.w4b' },
  { id: 'whatsapp', label: 'WhatsApp', packageName: 'com.whatsapp' },
  { id: 'telegram', label: 'Telegram', packageName: 'org.telegram.messenger' },
  { id: 'drive', label: 'Google Drive', packageName: 'com.google.android.apps.docs' },
];

export const FOLDER_TARGET: ShareTarget = { id: 'folder', label: 'Simpan di folder HP', packageName: null };

/** Nama paket yang perlu diperiksa terpasang-tidaknya di HP. */
export const SHARE_APP_PACKAGES = SHARE_APPS.map((app) => app.packageName as string);

/** Tujuan yang ditampilkan: aplikasi yang terpasang (urutan tetap), lalu folder HP (selalu ada). */
export function availableShareTargets(installedPackages: readonly string[]): ShareTarget[] {
  const installed = new Set(installedPackages);
  return [...SHARE_APPS.filter((app) => installed.has(app.packageName as string)), FOLDER_TARGET];
}

/** Nomor WhatsApp terlalu pendek untuk nomor HP Indonesia (mis. salah ketik): tidak dipakai, kembali ke menu berbagi. */
const MIN_WA_DIGITS = 10;

/**
 * Chat WhatsApp pelanggan untuk nota pesanan (Log Q-359): paket WhatsApp yang dipakai + "jid" (nomor@s.whatsapp.net,
 * cara yang dibaca WhatsApp untuk membuka chat nomor itu; tidak resmi, jadi selalu ada jalan kembali ke menu berbagi).
 * null = tidak bisa langsung (tanpa nomor, nomor terlalu pendek, atau WhatsApp tidak terpasang) → menu berbagi biasa.
 */
export function whatsappChatTarget(phone: string | null | undefined, installedPackages: readonly string[]): { packageName: string; jid: string } | null {
  const digits = phone ? waNumber(phone) : '';
  if (digits.length < MIN_WA_DIGITS) return null;
  const app = SHARE_APPS.find((candidate) => candidate.id.startsWith('whatsapp') && installedPackages.includes(candidate.packageName as string));
  return app ? { packageName: app.packageName as string, jid: `${digits}@s.whatsapp.net` } : null;
}

/**
 * Aplikasi pesan untuk nota pesanan bila chat pelanggan tidak bisa dibuka langsung (pemilik 27/11/2026, Log Q-386): hanya
 * WhatsApp Business, WhatsApp, Telegram yang terpasang (tanpa Drive / folder), bukan seluruh menu Bagikan Android.
 */
export function availableMessageTargets(installedPackages: readonly string[]): ShareTarget[] {
  const installed = new Set(installedPackages);
  return SHARE_APPS.filter((app) => app.id !== 'drive' && installed.has(app.packageName as string));
}

/** Kenapa chat pelanggan tidak dibuka langsung: tanpa No. HP, tanpa WhatsApp di HP ini, atau cara langsung gagal. */
export type ChatFallbackReason = 'TANPA_NOMOR' | 'TANPA_WHATSAPP' | 'GAGAL';

/** Keterangan di lembar pilihan aplikasi (jangan pernah diam): apa yang terjadi + apa yang dilakukan user. */
export function chatFallbackNote(reason: ChatFallbackReason): string {
  switch (reason) {
    case 'TANPA_NOMOR':
      return 'No. HP pelanggan belum diisi, jadi chatnya tidak bisa dibuka langsung. Pilih aplikasinya, lalu pilih kontak pelanggan.';
    case 'TANPA_WHATSAPP':
      return 'WhatsApp tidak ada di HP ini. Pilih aplikasi lain, lalu pilih kontak pelanggan.';
    default:
      return 'Chat pelanggan tidak bisa dibuka langsung. Pilih aplikasinya, lalu pilih kontak pelanggan.';
  }
}

/** Alasan chat tidak bisa dibuka langsung (sebelum dicoba): null = bisa dicoba langsung. */
export function chatFallbackBefore(phone: string | null | undefined, installedPackages: readonly string[]): ChatFallbackReason | null {
  const digits = phone ? waNumber(phone) : '';
  if (digits.length < MIN_WA_DIGITS) return 'TANPA_NOMOR';
  return whatsappChatTarget(phone, installedPackages) ? null : 'TANPA_WHATSAPP';
}

/** Kode kegagalan berbagi dari modul native / pemilih folder. */
export type ShareErrorCode = 'TIDAK_TERPASANG' | 'FILE_TIDAK_ADA' | 'BATAL' | 'GAGAL';

/** Kode kegagalan dari error modul native (CodedException) atau error lain → kode yang dikenal. */
export function shareErrorCode(error: unknown): ShareErrorCode {
  const code = typeof error === 'object' && error !== null && 'code' in error ? String((error as { code: unknown }).code) : '';
  return code === 'TIDAK_TERPASANG' || code === 'FILE_TIDAK_ADA' || code === 'BATAL' ? code : 'GAGAL';
}

/** Pesan ke user ("jangan pernah diam"): apa yang terjadi + apa yang bisa dilakukan. BATAL = user sendiri menutup, tanpa pesan. */
export function shareErrorMessage(code: ShareErrorCode, targetLabel: string): string | null {
  switch (code) {
    case 'BATAL':
      return null;
    case 'TIDAK_TERPASANG':
      return `${targetLabel} tidak bisa dibuka di HP ini. Pilih tujuan lain.`;
    case 'FILE_TIDAK_ADA':
      return 'File tidak ditemukan. Buat ulang lalu coba lagi.';
    default:
      return `Tidak bisa mengirim ke ${targetLabel}. Coba lagi, atau pilih tujuan lain.`;
  }
}

/**
 * Tujuan simpan file cadangan (pemilik 28/11/2026, Log Q-403): pilihan "Google Drive" selalu ada di lembar.
 * - Google Drive sudah dihubungkan di aplikasi → `drive-akun`: diunggah langsung ke akun itu (aplikasi Drive tidak perlu),
 *   menggantikan pilihan aplikasi Drive.
 * - Belum dihubungkan, aplikasi Drive terpasang → membuka aplikasi Drive seperti biasa.
 * - Belum dihubungkan dan tanpa aplikasi Drive → abu-abu dengan alasan + cara membuatnya bisa.
 * Urutan tetap: aplikasi pesan, Google Drive, folder HP terakhir.
 */
export function backupSaveTargets(appTargets: readonly ShareTarget[], drive: { isConnected: boolean; isSupported: boolean }): ShareTarget[] {
  const hasDriveApp = appTargets.some((target) => target.id === 'drive');
  if (hasDriveApp && !drive.isConnected) return [...appTargets];
  const driveTarget: ShareTarget = drive.isConnected
    ? { id: 'drive-akun', label: 'Google Drive', packageName: null }
    : {
        id: 'drive-akun',
        label: 'Google Drive',
        packageName: null,
        disabledReason: drive.isSupported
          ? 'Aplikasi Google Drive tidak ada di HP ini. Nyalakan cadangan otomatis lalu hubungkan Google Drive di halaman ini, supaya cadangan bisa disimpan ke Google Drive tanpa aplikasinya.'
          : 'Google Drive tidak bisa dipakai di HP ini. Simpan cadangan ke WhatsApp atau Telegram.',
      };
  const others = appTargets.filter((target) => target.id !== 'drive' && target.id !== 'folder');
  return [...others, driveTarget, ...appTargets.filter((target) => target.id === 'folder')];
}
