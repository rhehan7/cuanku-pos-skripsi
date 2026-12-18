/**
 * Arti jawaban server CMS untuk aplikasi (API /api/v1/aktivasi dan /api/v1/pengaturan). Murni tanpa jaringan,
 * supaya setiap keadaan bisa diuji; pemanggilan fetch ada di src/sync.
 */
import { parseCmsFeatures, type CmsFeatures } from './fitur';

export type ActivationError =
  | 'kode_tidak_dikenal'
  | 'kode_tidak_berlaku'
  | 'kuota_penuh'
  | 'toko_nonaktif'
  | 'terlalu_sering'
  | 'tanpa_internet'
  | 'gangguan_server';

export type ActivationResult =
  | { ok: true; token: string; storeId: string; storeName: string; features: CmsFeatures; version: number; supportWhatsapp: string | null }
  | { ok: false; error: ActivationError; message: string };

/**
 * Cek ke server gagal: tanpa internet, server mati, atau tidak menjawab 15 detik. Aplikasi tidak bisa membedakannya tanpa
 * pustaka status jaringan (ditunda bersama cek saat internet menyala lagi, Q-24), jadi keduanya disebut + langkah yang bisa
 * dilakukan user (Log Q-186). Dipakai [Perbarui pengaturan], [Periksa sekarang] (PIN), dan Pemberitahuan.
 */
export const PESAN_GAGAL_CEK = 'Tidak bisa memeriksa: HP tidak tersambung ke internet atau server Cuanku tidak menjawab. Pastikan data seluler atau WiFi menyala, lalu coba lagi.';

/** Pesan bila server tidak bisa dihubungi (spesifikasi: layar Aktivasi, keadaan tanpa internet). */
export const PESAN_TANPA_INTERNET = 'Aktivasi butuh internet sekali saja. Nyalakan data seluler atau WiFi, lalu tekan Coba lagi.';
const PESAN_GANGGUAN = 'Server sedang bermasalah. Coba lagi beberapa saat lagi.';

const KNOWN: ActivationError[] = ['kode_tidak_dikenal', 'kode_tidak_berlaku', 'kuota_penuh', 'toko_nonaktif', 'terlalu_sering'];

type Body = Record<string, unknown> | null;
const str = (value: unknown) => (typeof value === 'string' ? value : '');

/** Jawaban POST /api/v1/aktivasi. `body` null = jawaban bukan JSON (mis. halaman galat proxy). */
export function readActivation(status: number, body: Body): ActivationResult {
  if (status === 200 && body && str(body.token)) {
    const store = (body.store ?? {}) as Record<string, unknown>;
    return {
      ok: true,
      token: str(body.token),
      storeId: str(store.id),
      storeName: str(store.name),
      features: parseCmsFeatures(body.features),
      version: Number(body.featureVersion) || 0,
      supportWhatsapp: readSupportWhatsapp(body.support),
    };
  }
  const error = str(body?.error) as ActivationError;
  if (KNOWN.includes(error)) return { ok: false, error, message: str(body?.message) || PESAN_GANGGUAN };
  return { ok: false, error: 'gangguan_server', message: PESAN_GANGGUAN };
}

/** Kesalahan yang menyangkut isi kode (ditampilkan di bawah kolom kode, bukan di kotak pesan). */
export const isKodeError = (activationError: ActivationError) => activationError === 'kode_tidak_dikenal' || activationError === 'kode_tidak_berlaku';

/** Keadaan sambungan HP ke toko yang disimpan di HP. */
export type LinkStatus = 'aktif' | 'nonaktif' | 'dicabut';

export type SettingsResult =
  /** Pengaturan di HP sudah yang terbaru. */
  | { kind: 'sama'; storeName: string; pinResetAt: string | null; supportWhatsapp: string | null }
  | { kind: 'baru'; storeName: string; features: CmsFeatures; version: number; pinResetAt: string | null; supportWhatsapp: string | null }
  | { kind: 'nonaktif'; storeName: string; pinResetAt: string | null; supportWhatsapp: string | null }
  /** HP dicabut admin, atau token tidak dikenal lagi: berhenti menerima pengaturan baru. */
  | { kind: 'dicabut' }
  | { kind: 'gagal' };

/** Jawaban GET /api/v1/pengaturan. */
export function readSettings(status: number, body: Body): SettingsResult {
  if (status === 401) return { kind: 'dicabut' };
  if (status !== 200 || !body) return { kind: 'gagal' };
  const store = (body.store ?? {}) as Record<string, unknown>;
  const storeName = str(store.name);
  // Penanda atur ulang PIN pemilik terakhir dari tim Cuanku (Log Q-172); null = belum pernah. Dikirim di setiap jawaban,
  // termasuk toko nonaktif, supaya pemilik yang lupa PIN tetap bisa memakai HP-nya
  const pinResetAt = typeof store.pinResetAt === 'string' && store.pinResetAt ? store.pinResetAt : null;
  const supportWhatsapp = readSupportWhatsapp(body.support);
  if (store.status === 'nonaktif') return { kind: 'nonaktif', storeName, pinResetAt, supportWhatsapp };
  if (body.changed === true) {
    return { kind: 'baru', storeName, features: parseCmsFeatures(body.features), version: Number(body.featureVersion) || 0, pinResetAt, supportWhatsapp };
  }
  return { kind: 'sama', storeName, pinResetAt, supportWhatsapp };
}

/**
 * Nomor WhatsApp dukungan dari CMS (Log Q-366), tujuan [Kirim laporan kesalahan]: hanya nomor berbentuk angka (boleh
 * diawali +, 8–15 angka); selain itu dianggap belum diisi (HP lalu membuka menu Bagikan).
 */
function readSupportWhatsapp(support: unknown): string | null {
  const value = support && typeof support === 'object' ? (support as Record<string, unknown>).whatsapp : null;
  return typeof value === 'string' && /^\+?\d{8,15}$/.test(value) ? value : null;
}

/**
 * Pesan hasil cek manual ([Perbarui pengaturan]); null = tidak perlu pesan di sini (fitur baru sudah diberi tahu
 * U-04, atau HP belum diaktifkan). Gagal selalu menjelaskan bahwa pengaturan terakhir tetap dipakai.
 */
export function pesanHasilCek(kind: SettingsResult['kind'] | 'belum'): { text: string; error: boolean } | null {
  const keep = 'Pengaturan terakhir tetap dipakai.';
  switch (kind) {
    case 'sama':
      return { text: 'Pengaturan fitur sudah yang terbaru.', error: false };
    case 'nonaktif':
      return { text: `Toko ini sedang tidak aktif. ${keep}`, error: true };
    case 'dicabut':
      return { text: `HP ini tidak lagi terhubung ke toko. ${keep}`, error: true };
    case 'gagal':
      return { text: `${PESAN_GAGAL_CEK} ${keep}`, error: true };
    default:
      return null;
  }
}

/** Cek gagal (tanpa internet / server tidak menjawab): dicoba lagi saat aplikasi dipakai, paling cepat 15 menit kemudian. */
export const RETRY_AFTER_FAIL_MS = 15 * 60 * 1000;

const localDay = (millis: number) => {
  const date = new Date(millis);
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
};

/**
 * Perlu cek otomatis sekarang (dipanggil saat aplikasi dibuka dan saat kembali ke aplikasi)? Sekali sehari
 * (pemilik 09/11/2026, Log Q-185): dicek bila belum ada cek **berhasil** pada tanggal HP hari ini, jadi pemakaian pertama
 * setiap pagi yang mengecek; sisanya tidak meminta ke server. Tanpa cek berkala selama aplikasi terbuka. Yang ingin
 * seketika menekan [Perbarui pengaturan] / [Periksa sekarang].
 * - `lastCheck` = cek berhasil terakhir (tersimpan di HP, jadi aplikasi yang ditutup Android lalu dibuka lagi tidak
 *   mengecek ulang). Waktunya di depan sekarang (jam HP dimundurkan) → dianggap hari lain, dicek.
 * - `lastAttempt` = percobaan terakhir (hanya di memori): setelah gagal tidak dicoba tiap pindah aplikasi.
 * - HP dicabut tidak dicek lagi (berhenti menerima pengaturan baru).
 */
export function shouldAutoCheck(status: LinkStatus, lastCheck: number | null, lastAttempt: number | null, now: number): boolean {
  if (status === 'dicabut') return false;
  if (lastCheck !== null && lastCheck <= now && localDay(lastCheck) === localDay(now)) return false;
  return lastAttempt === null || now - lastAttempt >= RETRY_AFTER_FAIL_MS;
}
