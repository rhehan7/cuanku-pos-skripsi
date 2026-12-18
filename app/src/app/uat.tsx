import { HomeRedirect } from '@/build/HomeRedirect';

/**
 * Pembanding UAT (Log Q-284): ada di pengembangan dan build UAT, tidak ada di build pilot (Log Q-288 d, Q-378). Kondisi
 * ditulis langsung di sini supaya Metro membuang halaman itu dari paket pilot (lihat `build/variant.ts`).
 */
export default process.env.EXPO_PUBLIC_APP_VARIANT === 'pilot'
  ? HomeRedirect
  : // eslint-disable-next-line @typescript-eslint/no-require-imports
    (require('@/screens/PembandingUatScreen') as typeof import('@/screens/PembandingUatScreen')).default;
