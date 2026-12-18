/**
 * Berbagi file ke aplikasi pilihan (Log Q-344 (3), Q-359, Q-379): pembungkus modul native `CuankuShare`
 * (app/modules/cuanku-share, Kotlin) + pemilih folder Android (expo-file-system). Modul native hanya ada di build native;
 * di Expo Go dan browser `restrictedShareAvailable` = false dan halaman memakai menu Bagikan Android seperti sebelumnya
 * (expo-sharing), jadi tidak ada fitur yang hilang saat uji di Expo Go.
 */
import { requireOptionalNativeModule, type NativeModule } from 'expo';
import * as Sharing from 'expo-sharing';
import { Directory, File } from 'expo-file-system';

import {
  availableMessageTargets,
  availableShareTargets,
  chatFallbackBefore,
  SHARE_APP_PACKAGES,
  shareErrorCode,
  whatsappChatTarget,
  type ChatFallbackReason,
  type ShareErrorCode,
  type ShareTarget,
} from '@/domain/berbagi';

declare class NativeShare extends NativeModule {
  installedPackages(packages: string[]): string[];
  shareFile(fileUri: string, mimeType: string, packageName: string | null, whatsappJid: string | null, text: string | null): Promise<boolean>;
}

const native = requireOptionalNativeModule<NativeShare>('CuankuShare');

/** true di build native: tujuan simpan bisa dibatasi ke aplikasi pilihan. false di Expo Go / browser. */
export const restrictedShareAvailable = native !== null;

/** Aplikasi tujuan yang terpasang (diperiksa setiap dipanggil: user bisa memasang / menghapus aplikasi kapan saja). */
const installedPackages = () => (native ? native.installedPackages([...SHARE_APP_PACKAGES]) : []);

/** Tujuan yang ditampilkan di lembar "Simpan ke": aplikasi pilihan yang terpasang + folder HP. */
export const listShareTargets = (): ShareTarget[] => availableShareTargets(installedPackages());

export type ShareResult = { ok: true } | { ok: false; code: ShareErrorCode };

/** Pemilih file/folder Android dibatalkan user (kode dari PickerCancelledException expo-file-system). */
const isPickerCancelled = (error: unknown) => typeof error === 'object' && error !== null && 'code' in error && String((error as { code: unknown }).code) === 'ERR_PICKER_CANCELLED';

/**
 * Kirim / simpan satu file ke tujuan pilihan. Folder HP: user memilih folder (pemilih folder Android), file disalin ke sana
 * dengan nama `fileName`. Aplikasi: dibuka dengan file terlampir (Android tidak memberi tahu apakah benar-benar terkirim,
 * jadi halaman tetap menanyakannya, Log Q-344 (2)).
 */
export async function shareFileTo(target: ShareTarget, fileUri: string, mimeType: string, fileName: string): Promise<ShareResult> {
  try {
    if (target.packageName === null) {
      const folder = await Directory.pickDirectoryAsync();
      const copy = folder.createFile(fileName, mimeType);
      // Ditunggu sampai tertulis: `write` async di SDK 58 (Log Q-450); tanpa await, "tersimpan" dilaporkan sebelum file utuh
      await copy.write(await new File(fileUri).bytes());
      return { ok: true };
    }
    if (!native) return { ok: false, code: 'TIDAK_TERPASANG' };
    await native.shareFile(fileUri, mimeType, target.packageName, null, null);
    return { ok: true };
  } catch (error) {
    return { ok: false, code: isPickerCancelled(error) ? 'BATAL' : shareErrorCode(error) };
  }
}

export type CustomerChatResult =
  | { kind: 'chat' }
  /** Chat tidak bisa dibuka langsung: pilih aplikasi pesan (lembar sendiri, Log Q-386), alasan untuk keterangannya. */
  | { kind: 'pilih'; reason: ChatFallbackReason; targets: ShareTarget[] }
  /** Expo Go / browser, atau tidak ada aplikasi pesan: menu Bagikan Android sudah dibuka. */
  | { kind: 'menu' };

/**
 * Gambar nota pesanan ke chat WhatsApp pelanggan (Log Q-359): langsung ke chat nomor pelanggan bila bisa (build native, No. HP
 * ada, WhatsApp terpasang), dengan `caption` sebagai keterangan gambar (Log Q-384). Selain itu → `pilih`: halaman menampilkan
 * lembar berisi aplikasi pesan saja (WhatsApp Business, WhatsApp, Telegram; pemilik 27/11/2026, Log Q-386), bukan seluruh menu
 * Bagikan. Expo Go / tanpa aplikasi pesan → menu Bagikan Android seperti sebelumnya.
 */
export async function openCustomerChat(imageUri: string, phone: string | null | undefined, caption: string, dialogTitle: string): Promise<CustomerChatResult> {
  if (!native) {
    await Sharing.shareAsync(imageUri, { mimeType: 'image/png', dialogTitle });
    return { kind: 'menu' };
  }
  const installed = installedPackages();
  let reason = chatFallbackBefore(phone, installed);
  const chat = reason ? null : whatsappChatTarget(phone, installed);
  if (chat) {
    try {
      await native.shareFile(imageUri, 'image/png', chat.packageName, chat.jid, caption);
      return { kind: 'chat' };
    } catch {
      // Cara langsung gagal (mis. WhatsApp versi lain menolak): user memilih aplikasinya sendiri
      reason = 'GAGAL';
    }
  }
  const targets = availableMessageTargets(installed);
  if (!targets.length) {
    await Sharing.shareAsync(imageUri, { mimeType: 'image/png', dialogTitle });
    return { kind: 'menu' };
  }
  return { kind: 'pilih', reason: reason ?? 'GAGAL', targets };
}

/** Aplikasi pesan dipilih di lembar: dibuka dengan gambar + keterangan, user memilih kontak pelanggan di sana. */
export async function sendImageTo(target: ShareTarget, imageUri: string, caption: string): Promise<ShareResult> {
  if (!native || !target.packageName) return { ok: false, code: 'TIDAK_TERPASANG' };
  try {
    await native.shareFile(imageUri, 'image/png', target.packageName, null, caption);
    return { ok: true };
  } catch (error) {
    return { ok: false, code: shareErrorCode(error) };
  }
}
