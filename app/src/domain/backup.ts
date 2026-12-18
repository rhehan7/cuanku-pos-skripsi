/**
 * Backup & Restore (Fitur 6, keputusan pemilik 19/11/2026, Log Q-222, spesifikasi 6.1): aturan murni tanpa UI, database,
 * atau file. Bentuk file kemas dan penulisan/pembacaan file ada di lapisan data (dibuat saat layar Backup dikerjakan).
 * - Satu file cadangan `.cuanku` berisi database + semua foto + pengaturan; "daftar isi" (manifest) di awal file.
 * - Pengingat di tile Dashboard: kuning bila belum pernah atau lebih dari 7 hari.
 * - Cadangan otomatis (opsional, tahap 1): sekali sehari saat aplikasi pertama dibuka hari itu, disimpan 3 terakhir.
 * - Restore: file dari versi aplikasi lebih lama dibuka lalu diperbarui (migrasi); dari versi lebih baru ditolak.
 */
import { dayKey, parseDayKey } from './laporan-halaman';
import { formatTanggalPanjang, twoDigits as two } from './tanggal';

/** Penanda file cadangan Cuanku (bukan file lain yang kebetulan berakhiran .cuanku). */
export const BACKUP_APP = 'cuanku-pos';
/**
 * Versi BENTUK file cadangan (cara isi dikemas). Naik hanya bila cara kemasnya berubah; berbeda dari versi database
 * (`dbVersion`), yang naik setiap ada migrasi.
 */
export const BACKUP_FORMAT = 1;
/** Pengingat menjadi kuning setelah lewat batas ini (Q-222 no.3). */
export const BACKUP_REMINDER_DAYS = 7;
/** Banyak cadangan otomatis yang disimpan di HP (yang lebih lama dibuang supaya memori HP tidak penuh). */
export const AUTO_BACKUP_KEEP = 3;
/** Banyak cadangan pengaman (dibuat sebelum setiap pemulihan) yang disimpan di HP (pemilik 02/12/2026, Log Q-452). */
export const SAFETY_BACKUP_KEEP = 3;

/** manual = [Buat Cadangan]; otomatis = cadangan harian (opsional); pengaman = dibuat otomatis sesaat sebelum restore. */
export type BackupKind = 'manual' | 'otomatis' | 'pengaman';

/** Daftar isi file cadangan: dibaca dulu sebelum restore (cek jenis file, versi, tanggal, isi). */
export interface BackupManifest {
  app: typeof BACKUP_APP;
  format: number;
  /** Versi database saat dicadangkan (PRAGMA user_version = banyak migrasi yang sudah jalan). */
  dbVersion: number;
  /** ISO. */
  createdAt: string;
  kind: BackupKind;
  /** Nama toko saat dicadangkan, untuk dialog restore ("cadangan Toko Pak Huri tanggal …"); null = belum diatur. */
  storeName: string | null;
  /** HP asal cadangan (siap sinkronisasi kelak; restore di HP lain tetap boleh). */
  deviceId: string;
  /** Foto yang ikut dikemas (produk, QRIS): nama file + ukuran untuk diperiksa saat dibongkar. */
  photos: { name: string; bytes: number }[];
  /** Ringkasan isi untuk dialog restore. */
  counts: { products: number; transactions: number; customers: number };
}

export type ManifestProblem = 'BUKAN_CADANGAN' | 'RUSAK';

/**
 * Baca daftar isi dari JSON yang sudah di-parse. Bukan file Cuanku → BUKAN_CADANGAN (mis. user memilih foto / file lain);
 * file Cuanku tetapi isinya tidak lengkap → RUSAK (mis. terpotong saat dikirim).
 */
export function parseManifest(raw: unknown): { ok: true; manifest: BackupManifest } | { ok: false; problem: ManifestProblem } {
  if (!raw || typeof raw !== 'object') return { ok: false, problem: 'BUKAN_CADANGAN' };
  const parsed = raw as Record<string, unknown>;
  if (parsed.app !== BACKUP_APP) return { ok: false, problem: 'BUKAN_CADANGAN' };
  const isInt = (value: unknown) => typeof value === 'number' && Number.isInteger(value) && value >= 0;
  const counts = parsed.counts as Record<string, unknown> | undefined;
  const photos = parsed.photos;
  const valid =
    isInt(parsed.format) &&
    (parsed.format as number) >= 1 &&
    isInt(parsed.dbVersion) &&
    typeof parsed.createdAt === 'string' &&
    !Number.isNaN(Date.parse(parsed.createdAt)) &&
    (parsed.kind === 'manual' || parsed.kind === 'otomatis' || parsed.kind === 'pengaman') &&
    (parsed.storeName === null || typeof parsed.storeName === 'string') &&
    typeof parsed.deviceId === 'string' &&
    Array.isArray(photos) &&
    photos.every((photo) => !!photo && typeof photo === 'object' && typeof (photo as { name?: unknown }).name === 'string' && isInt((photo as { bytes?: unknown }).bytes)) &&
    !!counts &&
    isInt(counts.products) &&
    isInt(counts.transactions) &&
    isInt(counts.customers);
  return valid ? { ok: true, manifest: parsed as unknown as BackupManifest } : { ok: false, problem: 'RUSAK' };
}

export type RestoreProblem = 'VERSI_BARU';

/** Pesan cadangan dari versi aplikasi yang lebih baru (Q-222 no.5). */
export const NEWER_VERSION_MESSAGE = 'Cadangan ini dari versi aplikasi yang lebih baru. Perbarui aplikasi dulu, lalu coba lagi.';

/**
 * Bisa dipulihkan di aplikasi ini? (Q-222 no.5) Versi database / bentuk file lebih baru dari aplikasi → ditolak, karena
 * aplikasi lama tidak mengenal tabel/kolom barunya (data bisa terbaca salah atau hilang). Lebih lama → boleh, lalu
 * diperbarui dengan migrasi yang sama seperti saat aplikasi diperbarui (`migrate`).
 */
export function checkRestore(
  manifest: Pick<BackupManifest, 'dbVersion' | 'format'>,
  app: { dbVersion: number; format?: number },
): { ok: true; migrate: boolean } | { ok: false; problem: RestoreProblem; message: string } {
  if (manifest.dbVersion > app.dbVersion || manifest.format > (app.format ?? BACKUP_FORMAT))
    return { ok: false, problem: 'VERSI_BARU', message: NEWER_VERSION_MESSAGE };
  return { ok: true, migrate: manifest.dbVersion < app.dbVersion };
}

/** Pesan untuk masalah daftar isi (jangan pernah diam: apa yang terjadi + apa yang bisa dilakukan). */
export const MANIFEST_MESSAGE: Record<ManifestProblem, string> = {
  BUKAN_CADANGAN: 'File ini bukan file cadangan Cuanku. Pilih file yang namanya berakhiran .cuanku.',
  RUSAK: 'File cadangan ini rusak atau tidak lengkap, mungkin terpotong saat dikirim. Coba file cadangan lain.',
};

/** Selisih hari kalender (zona waktu HP), bukan 24 jam: dicadangkan kemarin malam = "kemarin". */
function daysBetween(from: Date, to: Date): number {
  const a = parseDayKey(dayKey(from)) as Date;
  const b = parseDayKey(dayKey(to)) as Date;
  return Math.round((b.getTime() - a.getTime()) / 86_400_000);
}

/**
 * Keterangan tile Backup & Restore di Dashboard (Q-222 no.3, Log Q-90 d): "Belum pernah dicadangkan" / "Cadangan terakhir: hari
 * ini" / "… kemarin" / "… 3 hari lalu"; `warning` (warna peringatan) bila belum pernah atau lebih dari 7 hari.
 * `lastBackupAt` = cadangan terakhir yang aman di luar HP (Log Q-399). Belum ada, tetapi sudah ada cadangan otomatis yang
 * hanya di HP (`hasPhoneOnlyBackup`): "Cadangan hanya di HP ini", tetap kuning, supaya user tidak mengira belum pernah ada
 * cadangan sama sekali, tetapi tahu cadangan itu ikut hilang bila HP hilang/rusak (Log Q-400).
 */
export function backupReminder(lastBackupAt: Date | null, now: Date, hasPhoneOnlyBackup = false): { text: string; warning: boolean } {
  if (!lastBackupAt) return { text: hasPhoneOnlyBackup ? 'Cadangan hanya di HP ini' : 'Belum pernah dicadangkan', warning: true };
  const days = Math.max(0, daysBetween(lastBackupAt, now));
  const when = days === 0 ? 'hari ini' : days === 1 ? 'kemarin' : `${days} hari lalu`;
  return { text: `Cadangan terakhir: ${when}`, warning: days > BACKUP_REMINDER_DAYS };
}

/**
 * Jam salinan malam (pemilik 30/11/2026, Log Q-418, Q-419, Q-422, Q-426): mulai pukul 20.55 (toko tutup pukul 20.00), salinan malam
 * dibuat SEKALI, supaya penjualan sampai tutup toko ikut tersalin malam itu juga (bukan baru besok pagi). Disimpan sebagai
 * menit sejak pukul 00.00.
 */
export const EVENING_BACKUP_MINUTE = 20 * 60 + 55;

/**
 * Pemicu cadangan otomatis: aplikasi dibuka / kembali aktif (`buka`), aplikasi ditinggalkan (`tinggal`: pindah aplikasi,
 * Beranda, layar dimatikan), atau tugas latar Android saat aplikasi tertutup (`latar`, Log Q-420). `tinggal` dan `latar`
 * memakai aturan yang sama: salinan malam, sekali.
 */
export type AutoBackupEvent = 'buka' | 'tinggal' | 'latar';

/** Batas salinan malam hari `at`: pukul 20.55 di tanggal itu, digeser `dayOffset` hari. */
export function eveningMark(at: Date, dayOffset = 0): Date {
  return new Date(at.getFullYear(), at.getMonth(), at.getDate() + dayOffset, 0, EVENING_BACKUP_MINUTE);
}

/**
 * Cadangan otomatis (opsional, bawaan mati), tanpa tugas latar yang terus berjalan. Satu salinan per malam (Log Q-418–Q-421):
 * - `tinggal`: mulai pukul 20.55, salinan dibuat sekali saat aplikasi ditinggalkan (pindah ke aplikasi apa pun, tombol
 *   Beranda, layar dimatikan), bila salinan malam ini belum ada;
 * - `buka` (salinan pagi = jaring pengaman, pemilik 30/11/2026, Log Q-421): saat aplikasi dibuka / kembali aktif, HANYA bila
 *   salinan malam kemarin tidak ada (belum ada salinan sejak kemarin pukul 20.55), mis. kemarin aplikasi tidak dipakai sesudah
 *   pukul 20.55. Mulai pukul 20.55 pembukaan aplikasi tidak membuat salinan: salinan malam dibuat saat aplikasi ditinggalkan,
 *   supaya penjualan sampai saat itu ikut tersalin.
 * Sebelum pukul 20.55 meninggalkan aplikasi tidak membuat apa-apa (hemat baterai, memori, dan kuota internet saat diunggah ke
 * Google Drive). Satu hari tetap satu salinan (`autoBackupsToRemove` membuang yang lebih lama di hari yang sama).
 */
export function autoBackupDue(enabled: boolean, lastAutoAt: Date | null, now: Date, trigger: AutoBackupEvent = 'buka'): boolean {
  if (!enabled) return false;
  const tonight = eveningMark(now);
  // Waktu di masa depan = jam HP pernah salah lalu dibetulkan: diabaikan. Dulu backup otomatis berhenti diam-diam sampai tanggal
  // itu lewat (audit 07/12/2026, B5)
  const last = lastAutoAt && lastAutoAt <= now ? lastAutoAt : null;
  if (trigger !== 'buka') return now >= tonight && (!last || last < tonight);
  return now < tonight && (!last || last < eveningMark(now, -1));
}

/**
 * Dari daftar salinan (terbaru dulu), yang dibuang: salinan lebih lama di hari yang sama (satu hari = satu salinan, isinya
 * keadaan terakhir hari itu) dan hari-hari di luar `keepDays` hari terbaru. Dipakai untuk salinan di HP dan di Google Drive.
 */
export function olderThanNewestDays<T>(newestFirst: readonly T[], createdAt: (item: T) => string, keepDays: number): T[] {
  const seenDays: string[] = [];
  return newestFirst.filter((item) => {
    const day = dayKey(new Date(createdAt(item)));
    if (seenDays.includes(day)) return true;
    seenDays.push(day);
    return seenDays.length > keepDays;
  });
}

/**
 * Cadangan otomatis yang dibuang: satu per hari (yang terbaru), 3 hari terbaru disimpan; yang manual & pengaman tidak ikut
 * (pengaman lewat `safetyBackupsToRemove`).
 */
export function autoBackupsToRemove<F extends { name: string; createdAt: string; kind: BackupKind }>(files: readonly F[], keep = AUTO_BACKUP_KEEP): F[] {
  const newestFirst = files.filter((file) => file.kind === 'otomatis').sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return olderThanNewestDays(newestFirst, (file) => file.createdAt, keep);
}

/**
 * Cadangan pengaman yang dibuang: hanya `keep` terbaru yang disimpan (pemilik 02/12/2026, Log Q-452: "'3 terbaru' saja sudah
 * lebih dari cukup"; dulu tidak pernah dibuang sehingga menumpuk ratusan MB). Dipanggil setelah cadangan pengaman baru tertulis
 * utuh, jadi yang terbaru selalu tersimpan; isi cadangan yang sedang dipulihkan sudah ada di memori, aman walau filenya dibuang.
 */
export function safetyBackupsToRemove<F extends { createdAt: string; kind: BackupKind }>(files: readonly F[], keep = SAFETY_BACKUP_KEEP): F[] {
  return files
    .filter((file) => file.kind === 'pengaman')
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(keep);
}

/** "Kamis, 19 November 2026 pukul 14.30": tanggal & jam cadangan dalam kalimat (dialog restore, daftar cadangan). */
export const backupMoment = (date: Date) => `${formatTanggalPanjang(date)} pukul ${two(date.getHours())}.${two(date.getMinutes())}`;
/**
 * Awalan nama file per jenis. Cadangan manual "Cuanku-Manual" sejak 04/12/2026 (pemilik, Log Q-478): seragam dengan
 * Otomatis/Pengaman dan tanpa kata "Backup"/"Cadangan", jadi cocok untuk istilah Klasik maupun Modern.
 */
const KIND_PREFIX: Record<BackupKind, string> = { manual: 'Cuanku-Manual', otomatis: 'Cuanku-Otomatis', pengaman: 'Cuanku-Pengaman' };
/** Awalan lama cadangan manual (sebelum Q-478): file lama di HP tetap dikenali sebagai cadangan manual. */
const LEGACY_MANUAL_PREFIX = 'Cuanku-Backup';

/**
 * Nama file cadangan: jenis + tanggal & jam (zona waktu HP), mis. "Cuanku-Manual-2026-11-19-1430.cuanku". Mudah dikenali di
 * WhatsApp / Google Drive, terurut menurut waktu, tanpa spasi atau titik dua (aman di semua tempat penyimpanan). Cadangan
 * pengaman sampai detik: dua pemulihan dalam menit yang sama dulu membuat pengaman pertama (data asli toko) tertimpa (audit
 * 07/12/2026, A7).
 */
export function backupFileName(now: Date, kind: BackupKind): string {
  const seconds = kind === 'pengaman' ? two(now.getSeconds()) : '';
  return `${KIND_PREFIX[kind]}-${dayKey(now)}-${two(now.getHours())}${two(now.getMinutes())}${seconds}.cuanku`;
}

/**
 * Kebalikan `backupFileName`: jenis + waktu dari nama file cadangan yang tersimpan di HP (untuk daftar cadangan dan
 * membuang cadangan otomatis lama tanpa membuka isinya). Nama lain → null.
 */
export function parseBackupFileName(name: string): { name: string; kind: BackupKind; createdAt: string } | null {
  const match = /^(Cuanku-Manual|Cuanku-Backup|Cuanku-Otomatis|Cuanku-Pengaman)-(\d{4})-(\d{2})-(\d{2})-(\d{2})(\d{2})(\d{2})?\.cuanku$/.exec(name);
  if (!match) return null;
  const kind = match[1] === LEGACY_MANUAL_PREFIX ? 'manual' : ((Object.keys(KIND_PREFIX) as BackupKind[]).find((kind) => KIND_PREFIX[kind] === match[1]) as BackupKind);
  // Detik hanya ada di cadangan pengaman sejak 07/12/2026; nama lama tanpa detik tetap dikenali
  const [year, month, day, hour, minute, second] = match.slice(2).map((part) => Number(part ?? 0));
  const at = new Date(year, month - 1, day, hour, minute, second);
  return Number.isNaN(at.getTime()) ? null : { name, kind, createdAt: at.toISOString() };
}

/**
 * Isi dialog restore (Q-222 no.4): menimpa SELURUH data, dengan tanggal cadangan + ringkasan isinya; data sekarang
 * dicadangkan dulu (cadangan pengaman) supaya bisa dikembalikan bila salah pilih file.
 */
export function restoreConfirmText(manifest: Pick<BackupManifest, 'createdAt' | 'storeName' | 'counts'>, options?: { hasCart?: boolean }): string {
  const from = manifest.storeName ? ` ${manifest.storeName}` : '';
  const manifestCounts = manifest.counts;
  return (
    `Semua data di HP ini diganti dengan isi cadangan${from} ${backupMoment(new Date(manifest.createdAt))}: ` +
    `${manifestCounts.products} produk, ${manifestCounts.transactions} transaksi, ${manifestCounts.customers} pelanggan. ` +
    // Keranjang menunjuk produk data sekarang, jadi dikosongkan saat restore (cadangan.ts); disebut supaya tidak kaget
    (options?.hasCart ? 'Keranjang yang belum dibayar ikut dikosongkan. ' : '') +
    'Data sekarang disimpan dulu sebagai cadangan pengaman, jadi bisa dikembalikan bila salah pilih file.'
  );
}

const MB = 1024 * 1024;
/**
 * Sisa memori yang tetap dibiarkan kosong setelah membuat cadangan / restore, supaya HP tidak penuh total (transaksi
 * berikutnya tetap bisa disimpan; batas "sangat penuh" peringatan Dashboard 100 MB, Log Q-101 f).
 */
export const BACKUP_SPACE_RESERVE = 100 * MB;

/** "12 MB" untuk pesan memori (paling kecil 1 MB, supaya cadangan kecil tidak tertulis "0 MB"). */
const megabytes = (bytes: number) => `${Math.max(1, Math.ceil(bytes / MB))} MB`;

/**
 * Memori HP cukup untuk membuat cadangan / restore? (jangan pernah diam: gagal karena memori penuh dijelaskan sebelum
 * mulai, bukan file setengah tertulis). `neededBytes` = perkiraan ruang yang dipakai; `freeBytes` null = tidak bisa dibaca
 * (mis. web) → tidak dicegah. Hasil: pesan untuk user, atau null bila cukup.
 */
export function backupSpaceProblem(action: 'cadangan' | 'restore', neededBytes: number, freeBytes: number | null): string | null {
  if (freeBytes === null || freeBytes >= neededBytes + BACKUP_SPACE_RESERVE) return null;
  const what = action === 'cadangan' ? 'membuat cadangan' : 'memulihkan cadangan ini';
  return (
    `Memori HP tidak cukup untuk ${what} (perlu sekitar ${megabytes(neededBytes + BACKUP_SPACE_RESERVE)}, sisa ${megabytes(Math.max(0, freeBytes))}). ` +
    'Kosongkan memori dulu, misalnya hapus video atau aplikasi yang tidak dipakai, lalu coba lagi.'
  );
}
