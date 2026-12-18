import { HomeRedirect } from '@/build/HomeRedirect';

/**
 * U-03 Aktivasi Toko: hanya di edisi lengkap. Edisi skripsi tanpa CMS (Log Q-412), jadi alamat ini langsung ke Dashboard
 * dan halaman aktivasi tidak ikut paket. Kondisi ditulis langsung di sini supaya Metro membuangnya (lihat `build/edition.ts`).
 */
export default process.env.EXPO_PUBLIC_APP_EDITION === 'skripsi'
  ? HomeRedirect
  : // eslint-disable-next-line @typescript-eslint/no-require-imports
    (require('@/screens/AktivasiScreen') as typeof import('@/screens/AktivasiScreen')).default;
