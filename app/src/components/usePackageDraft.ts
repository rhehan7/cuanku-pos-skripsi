import { useNavigation } from 'expo-router';
import { useEffect, useState } from 'react';

import type { PricePackage } from '@/domain/harga-paket';
import { newDraftKey, takePackageResult } from './packageDraft';

/**
 * Harga paket di form produk (Tambah/Edit Produk): dititipkan ke halaman Pengaturan Harga (P-05, lihat packageDraft), lalu
 * diambil lagi saat form ini tampil kembali.
 */
export function usePackageDraft(initial: () => PricePackage[]) {
  const [packages, setPackages] = useState(initial);
  const [draftKey] = useState(newDraftKey);
  // Pendengar "focus" biasa, bukan useFocusEffect, supaya halaman tetap cepat dibuka (pengukuran 02/11/2026)
  const navigation = useNavigation();
  useEffect(
    () =>
      navigation.addListener('focus', () => {
        const saved = takePackageResult(draftKey);
        if (saved) setPackages(saved);
      }),
    [navigation, draftKey],
  );
  return { packages, setPackages, draftKey };
}
