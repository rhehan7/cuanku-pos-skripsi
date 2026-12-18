/**
 * Varian build (pemilik 19–20/11/2026, Log Q-288 (d), Q-340, Q-378), dipilih lewat variabel `EXPO_PUBLIC_APP_VARIANT` saat
 * Metro / build dijalankan:
 * - kosong atau `dev` = pengembangan (Expo Go, development build): layar awal daftar Pratinjau, semua alat pratinjau dan
 *   data contoh;
 * - `uat` = uji ke user (APK di HP user): layar awal Dashboard; Pembanding UAT lewat pintu tersembunyi (tekan lama baris
 *   versi aplikasi di Pengaturan Toko); tanpa alat pratinjau dan data contoh;
 * - `pilot` = toko sungguhan: Dashboard saja, tanpa alat pratinjau, data contoh, dan Pembanding UAT.
 *
 * Cara kode pratinjau tidak ikut paket: di build produksi Expo mengganti `process.env.EXPO_PUBLIC_*` dengan nilainya, lalu
 * Metro menyederhanakan kondisi yang nilainya sudah pasti dan membuang cabang yang tidak terpakai beserta `require` di
 * dalamnya. Penyederhanaan itu hanya berlaku di dalam satu file, jadi pemeriksaan yang menentukan ikut-tidaknya sebuah
 * `require` ditulis langsung di file itu (lihat `build/preview.ts`, `app/uat.tsx`), bukan lewat konstanta di bawah.
 * Konstanta di bawah untuk keputusan tampilan biasa (mis. menampilkan pintu Pembanding UAT).
 */
export type AppVariant = 'dev' | 'uat' | 'pilot';

export const APP_VARIANT: AppVariant =
  process.env.EXPO_PUBLIC_APP_VARIANT === 'pilot' ? 'pilot' : process.env.EXPO_PUBLIC_APP_VARIANT === 'uat' ? 'uat' : 'dev';

/** Varian yang memuat Pembanding UAT (pengembangan dan uji ke user). */
export const hasUatTools = APP_VARIANT !== 'pilot';
