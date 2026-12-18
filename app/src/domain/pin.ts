/**
 * PIN pemilik (Log Q-102 arah B, rincian pemilik 09/11/2026 Log Q-172): 6 angka, bawaan mati, dinyalakan pemilik di
 * Pengaturan Toko. Saat menyala, aksi sensitif (batal & edit transaksi, hapus produk, Sesuaikan Stok yang mengurangi stok,
 * ubah harga, gambar QRIS & MDR, pengaturan PIN) meminta PIN. Lupa PIN → diatur ulang tim Cuanku lewat CMS.
 * Murni tanpa UI dan database.
 */

export const PIN_LENGTH = 6;

/** Berapa lama PIN yang benar diingat (menit); 0 = ditanya setiap aksi (bawaan, pemilik 09/11/2026). */
export type PinRemember = 0 | 5 | 15;
export const PIN_REMEMBER_OPTIONS: readonly PinRemember[] = [0, 5, 15];

export const rememberLabel = (pinRemember: PinRemember) => (pinRemember === 0 ? 'Setiap kali' : `Diingat ${pinRemember} menit`);

/** PIN yang sering dipakai orang tetapi tidak tertangkap pola di bawah (pola papan angka, angka puluhan). */
const COMMON_PINS = new Set(['147258', '258369', '147369', '159753', '159357', '753951', '741852', '852963', '963852', '789456', '456123', '123654', '321654', '102030', '112358']);

/**
 * PIN baru yang terlalu mudah ditebak ditolak dengan alasannya ("jangan pernah diam", Log Q-172/Q-179): angka sama semua
 * (000000), urutan naik/turun (123456, 987654), dan pola yang paling sering dipakai orang: berulang tiap 2 / 3 angka
 * (121212, 123123), berpasangan (112233), tiga-tiga (111222), cermin (123321), serta daftar umum (147258, 102030, …).
 * Kasir yang melihat sekilas atau menebak akan mencoba yang seperti ini dulu.
 */
export function pinProblem(pin: string): string | null {
  if (!new RegExp(`^\\d{${PIN_LENGTH}}$`).test(pin)) return `PIN harus ${PIN_LENGTH} angka.`;
  const digits = [...pin].map(Number);
  if (digits.every((digit) => digit === digits[0])) return 'PIN dengan angka sama semua mudah ditebak. Pilih 6 angka lain.';
  const steps = digits.slice(1).map((digit, i) => digit - digits[i]);
  if (steps.every((step) => step === 1) || steps.every((step) => step === -1)) return 'PIN berurutan seperti 123456 mudah ditebak. Pilih 6 angka lain.';
  const repeatsEvery = (patternLength: number) => digits.every((digit, i) => digit === digits[i % patternLength]);
  const pairs = digits[0] === digits[1] && digits[2] === digits[3] && digits[4] === digits[5];
  const triples = digits[0] === digits[1] && digits[1] === digits[2] && digits[3] === digits[4] && digits[4] === digits[5];
  const mirror = digits.every((digit, i) => digit === digits[5 - i]);
  if (repeatsEvery(2) || repeatsEvery(3) || pairs || triples || mirror || COMMON_PINS.has(pin)) {
    return 'PIN ini termasuk yang paling sering dipakai orang, jadi mudah ditebak. Pilih 6 angka lain.';
  }
  return null;
}

/** Salah berapa kali sebelum dikunci sementara. */
export const PIN_FREE_TRIES = 5;

/** Lama kunci (detik) untuk salah ke-5, 6, 7, 8, 9; mulai salah ke-10 setiap salah dikunci 30 menit. */
const LOCK_STEPS = [30, 60, 120, 300, 900];

/**
 * Lama dikunci (detik) setelah `fails` kali salah berturut-turut (pemilik 09/11/2026, Log Q-179 d): 5 salah → 30 detik,
 * lalu 1, 2, 5, 15 menit, dan mulai salah ke-10 → 30 menit setiap salah. Menebak 1 juta kemungkinan jadi tidak mungkin
 * (±48 tebakan sehari), sedangkan pemilik yang sesekali salah ketik hanya menunggu sebentar.
 */
export function lockSeconds(fails: number): number {
  if (fails < PIN_FREE_TRIES) return 0;
  return LOCK_STEPS[fails - PIN_FREE_TRIES] ?? 1800;
}

/** Pesan setelah PIN salah: sisa percobaan, atau lama menunggu bila dikunci. */
export function wrongPinMessage(fails: number): string {
  const lock = lockSeconds(fails);
  if (lock > 0) return `PIN salah ${fails} kali. Coba lagi dalam ${waitText(lock)}.`;
  const left = PIN_FREE_TRIES - fails;
  return `PIN salah. Sisa ${left} kali lagi sebelum dikunci sementara.`;
}

/** "30 detik", "2 menit", "1 menit 30 detik". */
export function waitText(seconds: number): string {
  const totalSeconds = Math.max(1, Math.ceil(seconds));
  if (totalSeconds < 60) return `${totalSeconds} detik`;
  const minutes = Math.floor(totalSeconds / 60);
  const rest = totalSeconds % 60;
  return rest ? `${minutes} menit ${rest} detik` : `${minutes} menit`;
}

/** Masih dikunci? Sisa detik (0 = boleh mencoba). */
export function lockLeft(lockUntil: number | null, now: number): number {
  return lockUntil && lockUntil > now ? Math.ceil((lockUntil - now) / 1000) : 0;
}

/**
 * PIN yang benar masih diingat? `okAt` = terakhir benar (hanya di memori, hilang saat aplikasi ditinggalkan supaya kasir
 * tidak memakai sisa waktu setelah HP ditinggal pemilik). `always` = aksi pengaturan PIN sendiri: selalu ditanya.
 */
export function pinRemembered(okAt: number | null, now: number, remember: PinRemember, always = false): boolean {
  if (always || remember === 0 || okAt === null) return false;
  return now - okAt < remember * 60 * 1000;
}

/**
 * Atur ulang dari CMS: server mengirim waktu pengaturan ulang terakhir toko (`pinResetAt`). HP menghapus PIN bila nilai
 * itu berbeda dengan yang terakhir sudah diterapkan/dilihat HP ini. Dibandingkan sebagai penanda, bukan dengan jam HP,
 * jadi jam HP yang salah tidak menghapus PIN baru (`seen` diisi nilai server saat PIN dibuat).
 */
export function shouldResetPin(serverResetAt: string | null, seen: string | null): boolean {
  return !!serverResetAt && serverResetAt !== seen;
}
