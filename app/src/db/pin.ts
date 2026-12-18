/**
 * PIN pemilik di HP ini (Log Q-102, Q-172; pengamanan berlapis Log Q-179). Lapisan:
 * 1. **Tempat**: rahasia PIN di expo-secure-store (Android Keystore), bukan database aplikasi (`pin-store.ts`).
 * 2. **Tidak pernah apa adanya**: yang disimpan hanya sidik SHA-256 dari "garam acak + PIN" (expo-crypto); dibandingkan
 *    dengan cara waktu-tetap (`sameDigest`), supaya lama proses tidak membocorkan berapa huruf sidik yang cocok.
 * 3. **Kunci sementara** setelah salah berkali-kali (`lockSeconds`: 30 detik … 30 menit), tersimpan (tidak hilang saat
 *    aplikasi ditutup) dan diperiksa juga di sini, bukan hanya di layar.
 * 4. **Jam monoton**: kunci dan "Diingat" diukur dengan jam yang terus berjalan sejak aplikasi dibuka
 *    (`performance.now`), bukan jam HP, jadi mengubah tanggal/jam di pengaturan HP tidak mengakali keduanya. Hitung mundur
 *    kunci hanya berjalan selama aplikasi terbuka.
 * 5. **Diingat hanya di memori**, dilupakan saat aplikasi ditinggalkan, dan bisa ditutup langsung ([Kunci sekarang]).
 * PBKDF2 (sidik diperlambat) ditunda (pemilik 09/11/2026, Log Q-179 b).
 */
import * as Crypto from 'expo-crypto';
import { AppState } from 'react-native';

import { lockSeconds, pinRemembered, PIN_REMEMBER_OPTIONS, shouldResetPin, wrongPinMessage, type PinRemember } from '@/domain/pin';
import { secureGet, secureRemove, secureSet } from './pin-store';

const KEY = {
  hash: 'pin.hash',
  salt: 'pin.salt',
  remember: 'pin.remember',
  fails: 'pin.fails',
  // Sisa kunci (ms) terakhir disimpan; dihitung mundur dengan jam monoton selama aplikasi terbuka
  lockMs: 'pin.lockMs',
  // Penanda atur ulang CMS yang sudah diterapkan/dilihat HP ini (lihat shouldResetPin)
  resetSeen: 'pin.resetSeen',
  // Waktu PIN dibuat/diganti (dilaporkan ke CMS sebagai status PIN HP ini, Log Q-179)
  setAt: 'pin.setAt',
} as const;

/** Jam monoton: milidetik sejak aplikasi dibuka, tidak terpengaruh perubahan jam HP. */
const mono = () => globalThis.performance?.now?.() ?? Date.now();

const digest = (salt: string, pin: string) => Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, `${salt}:${pin}`);

/** Pembandingan waktu-tetap: seluruh huruf selalu diperiksa, cocok atau tidak. */
export function sameDigest(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export const pinEnabled = () => secureGet(KEY.hash) !== null;

/** Status PIN HP ini untuk dilaporkan ke CMS saat sinkron: menyala sejak kapan, atau mati. */
export const pinStatus = (): { enabled: boolean; since: string | null } => ({ enabled: pinEnabled(), since: pinEnabled() ? secureGet(KEY.setAt) : null });

export function pinRemember(): PinRemember {
  const savedValue = Number(secureGet(KEY.remember));
  return (PIN_REMEMBER_OPTIONS as readonly number[]).includes(savedValue) ? (savedValue as PinRemember) : 0;
}

export function setPinRemember(setting: PinRemember) {
  secureSet(KEY.remember, String(setting));
  // Diperpendek / dimatikan: sisa waktu lama tidak boleh berlaku lebih lama dari pilihan baru
  if (setting === 0) lockNow();
  else notify();
}

/**
 * Simpan PIN baru (buat atau ganti). `serverResetAt` = penanda atur ulang terakhir dari CMS yang sudah diketahui HP,
 * dicatat sebagai sudah dilihat supaya atur ulang lama tidak menghapus PIN baru ini.
 */
export async function savePin(pin: string, serverResetAt: string | null) {
  const salt = Crypto.randomUUID();
  const hash = await digest(salt, pin);
  secureSet(KEY.salt, salt);
  secureSet(KEY.hash, hash);
  secureSet(KEY.setAt, new Date().toISOString());
  clearLock();
  if (serverResetAt) secureSet(KEY.resetSeen, serverResetAt);
  notify();
}

/** Matikan PIN (setelah PIN dimasukkan benar). Pilihan "Tanya PIN" tetap diingat untuk saat dinyalakan lagi. */
export function removePin() {
  for (const key of [KEY.hash, KEY.salt, KEY.setAt]) secureRemove(key);
  clearLock();
  lockNow();
}

/*
 * Kunci sementara. `lock` = sisa kunci saat `at` (jam monoton); dimuat sekali dari penyimpanan saat pertama dibutuhkan.
 * Sisa terbaru disimpan lagi (paling sering tiap detik saat dihitung mundur, dan saat aplikasi ditinggalkan), jadi
 * menutup aplikasi tidak menghapus kunci; waktu selama aplikasi tertutup tidak ikut dihitung.
 */
let lock: { at: number; ms: number } | null = null;
const lockState = () => (lock ??= { at: mono(), ms: Number(secureGet(KEY.lockMs)) || 0 });
const lockRemaining = () => Math.max(0, lockState().ms - (mono() - lockState().at));
function persistLock() {
  const remainingMs = lockRemaining();
  if (remainingMs > 0) secureSet(KEY.lockMs, String(Math.ceil(remainingMs)));
  else if (secureGet(KEY.lockMs)) secureRemove(KEY.lockMs);
}
function clearLock() {
  lock = { at: mono(), ms: 0 };
  secureRemove(KEY.fails);
  secureRemove(KEY.lockMs);
}

/** Sisa detik dikunci karena salah berkali-kali (0 = boleh mencoba). */
export function pinLockLeft(): number {
  const remainingMs = lockRemaining();
  persistLock();
  return Math.ceil(remainingMs / 1000);
}

export type PinCheck = { ok: true } | { ok: false; message: string; lockedFor: number };

/** Periksa PIN yang diketik. Dikunci → ditolak tanpa diperiksa. Salah → hitungan salah bertambah (kunci mulai salah ke-5). */
export async function checkPin(pin: string): Promise<PinCheck> {
  const salt = secureGet(KEY.salt);
  const hash = secureGet(KEY.hash);
  if (!salt || !hash) return { ok: true };
  const left = pinLockLeft();
  if (left > 0) return { ok: false, message: 'PIN dikunci sementara karena salah berkali-kali.', lockedFor: left };
  if (sameDigest(await digest(salt, pin), hash)) {
    clearLock();
    okAt = mono();
    notify();
    return { ok: true };
  }
  const fails = (Number(secureGet(KEY.fails)) || 0) + 1;
  secureSet(KEY.fails, String(fails));
  const seconds = lockSeconds(fails);
  if (seconds > 0) {
    lock = { at: mono(), ms: seconds * 1000 };
    persistLock();
  }
  return { ok: false, message: wrongPinMessage(fails), lockedFor: seconds };
}

/*
 * Waktu terakhir PIN benar (jam monoton), hanya di memori: dilupakan saat aplikasi ditinggalkan (pindah aplikasi / layar
 * mati) dan saat [Kunci sekarang] ditekan, supaya kasir tidak bisa memakai sisa waktu "Diingat" setelah HP ditinggal.
 */
let okAt: number | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());
AppState.addEventListener('change', (appState) => {
  if (appState === 'active') return;
  if (lock) persistLock();
  if (okAt !== null) lockNow();
});

/** Perlu menanyakan PIN untuk aksi ini? `always` = pengaturan PIN sendiri (selalu ditanya). */
export function pinNeeded(always = false): boolean {
  return pinEnabled() && !pinRemembered(okAt, mono(), pinRemember(), always);
}

/** Sisa detik PIN masih diingat (0 = tidak sedang diingat). Dipakai pita "PIN diingat · [Kunci sekarang]". */
export function rememberLeft(): number {
  if (okAt === null || !pinEnabled()) return 0;
  const rememberSetting = pinRemember();
  return rememberSetting === 0 ? 0 : Math.max(0, Math.ceil((rememberSetting * 60_000 - (mono() - okAt)) / 1000));
}

/** [Kunci sekarang]: sisa waktu "Diingat" langsung ditutup. */
export function lockNow() {
  okAt = null;
  notify();
}

/**
 * Berlangganan perubahan PIN: dibuat / diganti / dimatikan / diatur ulang dari CMS, pilihan "Tanya PIN", dan "diingat"
 * (PIN benar, dikunci, aplikasi ditinggalkan). Dipakai pita "PIN diingat" dan bagian PIN di Pengaturan Toko.
 */
export function subscribePin(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
export const subscribeRemember = subscribePin;

/**
 * Terapkan atur ulang PIN dari CMS (dipanggil setelah HP menerima pengaturan). Hasil true = PIN di HP ini baru saja
 * dihapus (pemanggil memberi tahu user).
 */
export function applyPinReset(serverResetAt: string | null): boolean {
  if (!shouldResetPin(serverResetAt, secureGet(KEY.resetSeen))) return false;
  secureSet(KEY.resetSeen, serverResetAt as string);
  if (!pinEnabled()) return false;
  removePin();
  return true;
}
