import { router } from 'expo-router';

import type { LinkStatus } from '@/domain/sinkron';
import { useStoreLink } from '@/sync/StoreLink';
import { Notice } from './Notice';

const STILL_WORKS = 'Aplikasi tetap bisa dipakai seperti biasa dengan pengaturan terakhir. Data di HP ini aman.';

/**
 * U-05 Banner HP dicabut / toko dinonaktifkan (spesifikasi CMS [K], Q-25b). Data tidak pernah dikunci, jadi banner
 * hanya memberi tahu, tidak menghalangi kerja. HP dicabut bisa diaktifkan lagi dengan kode dari tim Cuanku.
 */
export function LinkStatusBanner({ status }: { status: LinkStatus }) {
  if (status === 'dicabut') {
    return (
      <Notice
        tone="error"
        title="HP ini tidak lagi terhubung ke toko. Hubungi tim Cuanku."
        action={{ label: 'Masukkan kode aktivasi', icon: 'key-outline', onPress: () => router.navigate('/u03') }}
      >
        {STILL_WORKS}
      </Notice>
    );
  }
  if (status === 'nonaktif') {
    return (
      <Notice tone="warning" title="Toko ini sedang tidak aktif. Hubungi tim Cuanku.">
        {STILL_WORKS}
      </Notice>
    );
  }
  return null;
}

/** Banner sesuai keadaan HP ini (dipasang di atas isi setiap halaman utama). */
export function StoreLinkBanner() {
  const { link } = useStoreLink();
  return link ? <LinkStatusBanner status={link.status} /> : null;
}
