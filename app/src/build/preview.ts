/**
 * Alat pratinjau (Log Q-340, Q-378): daftar Pratinjau, halaman komponen K-01–K-05 & U-04, Uji Printer, bagian "Pratinjau
 * (bukan bagian aplikasi)" di halaman aplikasi, dan data contoh. Hanya ada di varian pengembangan (`build/variant.ts`);
 * di build UAT dan pilot `preview` = null dan seluruh isi `src/preview/` (beserta file yang hanya dipakainya) tidak ikut
 * paket.
 *
 * Kondisi ditulis langsung di sini, bukan lewat `APP_VARIANT`: Metro hanya membuang `require` yang kondisinya bisa dihitung
 * di file yang sama (nilai `process.env.EXPO_PUBLIC_*` sudah diganti Expo saat build produksi).
 */
export const preview: typeof import('@/preview') | null =
  process.env.EXPO_PUBLIC_APP_VARIANT === 'uat' || process.env.EXPO_PUBLIC_APP_VARIANT === 'pilot'
    ? null
    : // require (bukan import di atas) supaya bisa dibuang di build UAT/pilot; import biasa selalu ikut paket
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      (require('@/preview') as typeof import('@/preview'));
