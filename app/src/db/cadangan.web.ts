/**
 * Versi web (pratinjau browser) Backup & Restore (Fitur 6). Data toko di browser ada di penyimpanan kecil (`db.*`, termasuk
 * foto sebagai data URI), bukan SQLite, jadi isi cadangannya berbeda dari HP: satu berkas `pratinjau-web.json` berisi semua
 * `db.*`. Bentuk file, daftar isi, pengaturan, dan alurnya sama dengan HP (cadangan.ts), supaya layar dan uji alurnya
 * bisa dicoba di browser. File cadangan web tidak bisa dipulihkan di HP dan sebaliknya (ditolak sebagai "rusak").
 * Cadangan disimpan lewat unduhan browser (tidak ada menu Bagikan); tidak ada cadangan otomatis/pengaman di browser.
 */
import { BACKUP_APP, BACKUP_FORMAT, backupFileName, backupSpaceProblem, checkRestore, type BackupKind, type BackupManifest } from '@/domain/backup';
import { BACKUP_ERROR_LOG_ENTRY, BACKUP_SETTINGS_ENTRY, parseBackupSettings, pickBackupSettings, settingsRestorePlan } from '@/domain/backup-isi';
import { packBackup, unpackBackup } from '@/domain/backup-kemas';
import type { BackupPlace } from '@/domain/backup-riwayat';
import { EMPTY_CART } from '@/domain/keranjang';
import { installationId } from '@/sync/perangkat';
import { clearEditCart } from './edit-draft';
import { readErrorLog } from './catatan-kesalahan';
import { saveCart } from './keranjang';
import { abandonOrderCart } from './pesanan-keranjang';
import { getPref, prefKeys, removePref, setPref } from './prefs';
import type { KeptBackup, OpenedBackup, PickedFile } from './cadangan.shared';
import { recordBackup } from './riwayat-cadangan';

export { BackupSpaceError } from './cadangan.shared';
export type { KeptBackup, OpenedBackup, PickedFile } from './cadangan.shared';

const WEB_DB_ENTRY = 'pratinjau-web.json';
/** "Versi database" cadangan web: tetap 0 (browser tidak punya migrasi), jadi tidak pernah ditolak sebagai versi baru. */
const WEB_DB_VERSION = 0;

const allSettings = () => pickBackupSettings(prefKeys().map((key) => [key, getPref(key)] as const));
const dbKeys = () => prefKeys().filter((key) => key.startsWith('db.'));
const rows = (key: string): { archivedAt?: string | null }[] => {
  try {
    const parsed: unknown = JSON.parse(getPref(key) ?? '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

/** Unduh isi file lewat browser (pengganti menu Bagikan di HP). */
function download(bytes: Uint8Array, name: string) {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/octet-stream' }));
  const downloadLink = document.createElement('a');
  downloadLink.href = url;
  downloadLink.download = name;
  downloadLink.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Cadangan yang sudah dibuat, menunggu disimpan (bentuk sama dengan versi HP). */
export interface PreparedBackup {
  uri: string;
  name: string;
  manifest: BackupManifest;
}

// Isi file cadangan terakhir yang dibuat, untuk diunduh (pengganti file sementara di HP)
const prepared = new Map<string, Uint8Array>();

/** Langkah 1 (web): buat isi file cadangan di memori. */
export async function prepareBackup(storeName: string | null): Promise<PreparedBackup> {
  const now = new Date();
  const data = Object.fromEntries(dbKeys().map((key) => [key, getPref(key)]));
  const manifest: BackupManifest = {
    app: BACKUP_APP,
    format: BACKUP_FORMAT,
    dbVersion: WEB_DB_VERSION,
    createdAt: now.toISOString(),
    kind: 'manual',
    storeName,
    deviceId: installationId(),
    photos: [],
    counts: {
      products: rows('db.products').filter((product) => !product.archivedAt).length,
      transactions: rows('db.transactions').length,
      customers: rows('db.customers').filter((customer) => !customer.archivedAt).length,
    },
  };
  const encode = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));
  const packed = packBackup(manifest, [
    { name: WEB_DB_ENTRY, data: encode(data) },
    { name: BACKUP_SETTINGS_ENTRY, data: encode(allSettings()) },
    { name: BACKUP_ERROR_LOG_ENTRY, data: encode(readErrorLog()) },
  ]);
  const space = backupSpaceProblem('cadangan', packed.length, null);
  if (space) throw new Error(space);
  const name = backupFileName(now, 'manual');
  prepared.clear();
  prepared.set(name, packed);
  return { uri: name, name, manifest };
}

/** Langkah 2 (web): unduh file (pengganti menu Bagikan). */
export async function shareBackupFile(backup: PreparedBackup): Promise<void> {
  const bytes = prepared.get(backup.name);
  if (bytes) download(bytes, backup.name);
}

/** Lihat cadangan.ts: dicatat di riwayat backup (Log Q-403). */
export function markBackupSaved(place: BackupPlace): void {
  recordBackup(place, false);
}

/** Browser tidak membuat cadangan otomatis (tile Backup di Dashboard, Log Q-400). */
export function lastAutoBackupAt(): Date | null {
  return null;
}

/** Browser tidak menyimpan cadangan otomatis/pengaman. */
export function keptBackups(): KeptBackup[] {
  return [];
}

/** Baca dan periksa file yang dipilih di browser. */
export async function openBackup(source: string | PickedFile): Promise<OpenedBackup> {
  const bytes = typeof source === 'string' ? new Uint8Array(await (await fetch(source)).arrayBuffer()) : await source.bytes();
  const unpacked = unpackBackup(bytes);
  if (!unpacked.ok) return unpacked;
  const { manifest, entries } = unpacked;
  if (!checkRestore(manifest, { dbVersion: WEB_DB_VERSION }).ok) return { ok: false, problem: 'VERSI_BARU' };
  const dbEntry = entries.find((entry) => entry.name === WEB_DB_ENTRY);
  const settingsEntry = entries.find((entry) => entry.name === BACKUP_SETTINGS_ENTRY);
  const settings = settingsEntry ? parseBackupSettings(new TextDecoder().decode(settingsEntry.data)) : null;
  let data: Record<string, string | null> | null = null;
  try {
    data = dbEntry ? (JSON.parse(new TextDecoder().decode(dbEntry.data)) as Record<string, string | null>) : null;
  } catch {
    data = null;
  }
  // Cadangan dari HP (berisi database SQLite) tidak bisa dipakai di pratinjau browser
  if (!data || !settings) return { ok: false, problem: 'RUSAK' };
  const restore = async () => {
    // Satu langkah sinkron: semua db.* lama dibuang lalu diganti isi cadangan (tidak ada keadaan setengah)
    for (const key of dbKeys()) removePref(key);
    for (const [key, value] of Object.entries(data)) if (key.startsWith('db.') && value !== null) setPref(key, value);
    const plan = settingsRestorePlan(allSettings(), settings, '', new Set());
    for (const key of plan.remove) removePref(key);
    for (const [key, value] of Object.entries(plan.set)) setPref(key, value);
    abandonOrderCart();
    clearEditCart();
    saveCart(EMPTY_CART);
  };
  // Web: isi cadangan hanya disimpan di memori JS, tidak ada salinan database native yang perlu ditutup
  return { ok: true, manifest, restore, discard: () => {} };
}

/** Restore dari cadangan di HP ini: tidak ada di browser. */
export async function openKeptBackup(_backup: KeptBackup): Promise<OpenedBackup> {
  return { ok: false, problem: 'RUSAK' };
}

export type { BackupKind };
