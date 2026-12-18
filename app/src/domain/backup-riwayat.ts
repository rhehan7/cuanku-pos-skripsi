/**
 * Riwayat backup dan aturan "aman" (pemilik 28/11/2026, Log Q-403). Murni tanpa UI/database.
 *
 * Satu catatan = satu salinan cadangan yang disimpan/dikirim ke suatu tempat: backup manual lewat [Buat Cadangan] (WhatsApp,
 * Telegram, Google Drive, folder HP), backup otomatis di HP ini, dan backup otomatis yang terunggah ke Google Drive. Backup
 * otomatis di HP ikut dicatat sejak 30/11/2026 (pemilik, Log Q-418), supaya riwayat tidak "Belum ada" padahal salinannya ada.
 * Backup otomatis dicatat satu baris per hari per tempat: salinan malam yang lebih baru menggantikan catatan pagi hari itu.
 *
 * Aturan "aman": hanya salinan di LUAR HP yang dihitung untuk "Cadangan terakhir" (tile Dashboard & halaman Backup), karena
 * hanya itu yang tetap ada bila HP hilang/rusak. Folder HP dan backup otomatis di HP ikut hilang bersama HP-nya.
 */
import { NAMA_BULAN_PENDEK } from './kalender';
import { backupReminder } from './backup';
import { dayKey } from './laporan-halaman';
import { twoDigits as two } from './tanggal';

/**
 * Tempat salinan cadangan. `lainnya` = dikirim lewat menu Bagikan Android (Expo Go / browser), yang tidak memberi tahu
 * aplikasi tujuannya; juga dipakai untuk catatan lama sebelum riwayat ada (waktu backup manual terakhir saja).
 */
export type BackupPlace = 'whatsapp' | 'whatsapp-business' | 'telegram' | 'drive' | 'folder' | 'hp' | 'lainnya';

export interface BackupRecord {
  /** Waktu disimpan/dikirim (ISO). */
  at: string;
  place: BackupPlace;
  /** true = backup otomatis (di HP ini / terunggah ke Google Drive); false = lewat [Buat Cadangan]. */
  isAuto: boolean;
}

/** Catatan yang disimpan (±sebulan backup harian); yang lebih lama dibuang. Hanya catatan: file cadangannya tidak terhapus. */
export const HISTORY_KEEP = 30;
/** Catatan yang langsung tampil di halaman Backup & Restore; sisanya lewat [Lihat semua]. */
export const HISTORY_SHOWN = 5;

/** Salinan di luar HP = tetap ada walau HP hilang/rusak. Folder HP dan backup otomatis di HP (`hp`) ikut hilang bersama HP. */
export const isOffPhone = (place: BackupPlace) => place !== 'folder' && place !== 'hp';

const PLACE_NAME: Record<BackupPlace, string> = {
  whatsapp: 'WhatsApp',
  'whatsapp-business': 'WhatsApp Business',
  telegram: 'Telegram',
  drive: 'Google Drive',
  folder: 'Folder HP',
  hp: 'HP ini',
  // Hanya cadangan lama (sebelum riwayat ada, 28/11/2026) dan Expo Go / browser: menu Bagikan Android tidak memberi tahu
  // aplikasi tujuannya. Di APK tujuan selalu tercatat (WhatsApp, Telegram, Google Drive, Folder HP). Disebut terang-terangan
  // supaya tidak dikira lupa ditulis (pemilik 01/12/2026)
  lainnya: 'Menu Bagikan (tujuan tidak tercatat)',
};

/**
 * Catatan baru di depan (terbaru dulu), dibatasi `HISTORY_KEEP`. Backup otomatis: catatan otomatis lain di tempat dan hari
 * yang sama diganti (satu salinan per hari, Log Q-418), supaya pembaruan malam tidak memenuhi riwayat.
 */
export function addRecord(records: readonly BackupRecord[], record: BackupRecord): BackupRecord[] {
  const day = dayKey(new Date(record.at));
  const kept = record.isAuto ? records.filter((old) => !(old.isAuto && old.place === record.place && dayKey(new Date(old.at)) === day)) : records;
  return [record, ...kept].sort((a, b) => b.at.localeCompare(a.at)).slice(0, HISTORY_KEEP);
}

export interface BackupStatus {
  /** Baris pertama, mis. "Cadangan terakhir: hari ini" / "Cadangan hanya di HP ini" / "Belum pernah dicadangkan". */
  text: string;
  /** Baris kedua: di mana salinan aman terakhir, mis. "di WhatsApp"; null bila tidak diketahui / tidak ada. */
  place: string | null;
  /** Warna peringatan: belum ada salinan di luar HP, atau yang terakhir lebih dari 7 hari lalu. */
  warning: boolean;
}

/**
 * Status backup untuk tile Dashboard dan bagian atas halaman Backup & Restore (keduanya wajib sama). Dihitung dari salinan
 * terakhir di luar HP; belum ada → "Cadangan hanya di HP ini" bila sudah ada salinan di HP (folder HP / backup otomatis di
 * HP), selain itu "Belum pernah dicadangkan".
 */
export function backupStatus(records: readonly BackupRecord[], hasAutoBackupOnPhone: boolean, now: Date): BackupStatus {
  const latestSafe = records.find((record) => isOffPhone(record.place));
  const hasPhoneOnly = hasAutoBackupOnPhone || records.some((record) => !isOffPhone(record.place));
  const reminder = backupReminder(latestSafe ? new Date(latestSafe.at) : null, now, hasPhoneOnly);
  // "Menu Bagikan (tujuan tidak tercatat)": tujuannya tidak diketahui, jadi baris kedua tidak ditulis
  const place = latestSafe && latestSafe.place !== 'lainnya' ? `di ${PLACE_NAME[latestSafe.place]}` : null;
  return { ...reminder, place };
}


/**
 * Satu baris riwayat: "28 Nov 14.30 · WhatsApp", "28 Nov 07.02 · Google Drive (otomatis)", "27 Nov 18.15 · Folder HP
 * (hanya di HP)". Tahun ditulis bila bukan tahun ini.
 */
export function historyLine(record: BackupRecord, now: Date): string {
  const at = new Date(record.at);
  const year = at.getFullYear() === now.getFullYear() ? '' : ` ${at.getFullYear()}`;
  const when = `${at.getDate()} ${NAMA_BULAN_PENDEK[at.getMonth()]}${year} ${two(at.getHours())}.${two(at.getMinutes())}`;
  const note = record.isAuto ? ' (otomatis)' : !isOffPhone(record.place) ? ' (hanya di HP)' : '';
  return `${when} · ${PLACE_NAME[record.place]}${note}`;
}

/** Isi tersimpan → daftar catatan; isi rusak / bentuk lain diabaikan (riwayat hanya catatan, tidak boleh membuat galat). */
export function parseHistory(raw: string | null): BackupRecord[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is BackupRecord =>
        typeof item === 'object' && item !== null && typeof item.at === 'string' && typeof item.place === 'string' && item.place in PLACE_NAME && typeof item.isAuto === 'boolean',
    );
  } catch {
    return [];
  }
}
