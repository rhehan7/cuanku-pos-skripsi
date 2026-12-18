/**
 * Catatan kesalahan aplikasi di HP ini (pengaman vital, Log Q-101 b). Disimpan di HP (penyimpanan kecil yang sama
 * dengan pengaturan), paling banyak 20 catatan terbaru, setiap catatan dipotong supaya tidak membesar. Dipakai untuk
 * menelusuri masalah: ikut file backup, dikirim otomatis ke CMS saat cek pengaturan harian (Log Q-366, `sync/laporan.ts`),
 * dan lewat [Kirim laporan kesalahan] di Pengaturan Toko.
 */
import type { ErrorEntry } from '@/domain/laporan-kesalahan';
import { getPref, setPref } from './prefs';

export type { ErrorEntry } from '@/domain/laporan-kesalahan';

const KEY = 'log.galat';
/** ID catatan yang sudah diterima CMS (hanya yang masih ada di catatan). */
const SENT_KEY = 'log.galat.terkirim';
const MAX_ENTRIES = 20;

function readJsonArray<T>(key: string): T[] {
  try {
    const parsed: unknown = JSON.parse(getPref(key) ?? '[]');
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

export const readErrorLog = (): ErrorEntry[] => readJsonArray<ErrorEntry>(KEY);

export const readSentReportIds = (): string[] => readJsonArray<string>(SENT_KEY);

export function saveSentReportIds(ids: string[]) {
  try {
    setPref(SENT_KEY, JSON.stringify(ids));
  } catch {
    // Gagal menyimpan tanda terkirim: catatannya hanya terkirim ulang lain kali (server menyimpannya sekali saja)
  }
}

export function logAppError(kind: ErrorEntry['kind'], error: unknown, where?: string) {
  // Mencatat kesalahan tidak boleh menimbulkan kesalahan baru
  try {
    const appError = error instanceof Error ? error : new Error(String(error));
    const at = new Date().toISOString();
    // ID unik cukup dari waktu + angka acak (bukan rahasia; hanya supaya CMS tidak menyimpan catatan yang sama dua kali)
    const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    const entry: ErrorEntry = { id, at, kind, where, message: appError.message.slice(0, 300), stack: appError.stack?.slice(0, 1200) };
    setPref(KEY, JSON.stringify([entry, ...readErrorLog()].slice(0, MAX_ENTRIES)));
  } catch {
    // Penyimpanan gagal (mis. memori penuh): diabaikan
  }
}
