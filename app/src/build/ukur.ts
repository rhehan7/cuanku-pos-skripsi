/**
 * Alat ukur kinerja di dalam aplikasi (pemilik 01/12/2026, Log Q-439: "waktu buka semua halaman … perlu dibuat sesingkat
 * mungkin"). Aktif hanya bila build dibuat dengan `EXPO_PUBLIC_UKUR=1`: setiap langkah yang dibungkus `measure` menulis
 * lamanya ke log HP (`adb logcat -s ReactNativeJS`, awalan "[ukur]"), supaya diketahui bagian mana yang memakan waktu di HP
 * sungguhan (build rilis), bukan ditebak. Build biasa: `IS_MEASURING` = false sejak build, jadi `measure` langsung
 * menjalankan fungsinya tanpa mencatat apa pun.
 */
export const IS_MEASURING = process.env.EXPO_PUBLIC_UKUR === '1';

/** Jalankan `step` dan (bila mengukur) catat lamanya dengan nama `label`. */
export function measure<T>(label: string, step: () => T): T {
  if (!IS_MEASURING) return step();
  const start = performance.now();
  const result = step();
  // Waktu mulai ikut dicatat: dengan "tergambar" dari header halaman, lama menggambar = tergambar − (mulai + lama baca)
  console.log(`[ukur] ${label} ${(performance.now() - start).toFixed(1)} ms @${start.toFixed(1)}`);
  return result;
}

/** Seperti `measure` untuk langkah async (mis. membaca file, kueri async): lamanya sampai janji selesai. */
export async function measureAsync<T>(label: string, step: () => Promise<T>): Promise<T> {
  if (!IS_MEASURING) return step();
  const start = performance.now();
  const result = await step();
  console.log(`[ukur] ${label} ${(performance.now() - start).toFixed(1)} ms @${start.toFixed(1)}`);
  return result;
}

/** Catat satu titik waktu (bila mengukur), mis. awal penggambaran halaman dan saat halaman selesai tergambar. */
export function mark(label: string): void {
  if (IS_MEASURING) console.log(`[ukur] ${label} @${performance.now().toFixed(1)}`);
}
