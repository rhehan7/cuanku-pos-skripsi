import { HomeRedirect } from '@/build/HomeRedirect';

/**
 * Pengukur waktu Simpan Transaksi WAL vs jurnal lama (Log Q-443): hanya di build pengukur (`EXPO_PUBLIC_UKUR=1`). Kondisi
 * ditulis langsung di sini supaya Metro membuang halamannya dari paket UAT/pilot biasa (pola sama dengan `uat.tsx`).
 */
export default process.env.EXPO_PUBLIC_UKUR === '1'
  ? // eslint-disable-next-line @typescript-eslint/no-require-imports
    (require('@/build/UkurJurnalScreen') as typeof import('@/build/UkurJurnalScreen')).default
  : HomeRedirect;
