import { useNavigation } from 'expo-router';
import { useCallback, useEffect, useRef, type ComponentRef } from 'react';
import type { LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent, ScrollView } from 'react-native';

/** Posisi gulir terbesar yang masih berisi (isi − tinggi layar), tidak kurang dari 0. */
export function maxScrollOffset(contentHeight: number, viewportHeight: number): number {
  return Math.max(0, contentHeight - viewportHeight);
}

/**
 * Menjaga posisi gulir tidak melewati ujung isi (bug pemilik 28/11/2026, Log Q-402). Di Android, bila isi halaman memendek
 * saat halaman sedang tergulir ke bawah (mis. Dashboard tergulir di Klasik, lalu Tampilan diganti ke Modern yang lebih
 * pendek di Pengaturan Toko), ScrollView tidak menyesuaikan posisinya sampai digulir lagi: di bawah isi tampak ruang kosong
 * besar. Browser menyesuaikannya sendiri, jadi bug ini hanya di HP.
 *
 * Posisi gulir dicatat dari `onScroll` (jarang, setiap ±0,1 detik), lalu dibetulkan saat ukuran isi atau layar berubah dan
 * saat halaman tampil lagi. Pakai: `<ScrollView {...scrollClamp}>`.
 */
export function useScrollClamp() {
  const ref = useRef<ComponentRef<typeof ScrollView>>(null);
  const offset = useRef(0);
  const contentHeight = useRef(0);
  const viewportHeight = useRef(0);
  const navigation = useNavigation();

  // Dibetulkan hanya bila memang melewati ujung isi (selisih kecil karena pembulatan piksel diabaikan). Hanya memakai ref,
  // jadi fungsinya tetap sama di setiap render (pendengar di bawah cukup dipasang sekali)
  const clamp = useCallback(() => {
    if (!contentHeight.current || !viewportHeight.current) return;
    const max = maxScrollOffset(contentHeight.current, viewportHeight.current);
    if (offset.current > max + 1) {
      offset.current = max;
      ref.current?.scrollTo({ y: max, animated: false });
    }
  }, []);
  // Saat kembali ke halaman ini: jaga-jaga bila perubahan ukuran terjadi selagi halaman tersembunyi. Dipasang sekali (dulu tanpa
  // daftar ketergantungan, jadi dilepas & dipasang ulang setiap Dashboard digambar ulang; audit kode 01/12/2026)
  useEffect(() => navigation.addListener('focus', clamp), [navigation, clamp]);

  return {
    ref,
    scrollEventThrottle: 100,
    onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      offset.current = event.nativeEvent.contentOffset.y;
    },
    // Posisi akhir setelah jari dilepas / gulir meluncur berhenti: `onScroll` dijarangkan, jadi posisi terakhirnya bisa terlewat
    onScrollEndDrag: (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      offset.current = event.nativeEvent.contentOffset.y;
    },
    onMomentumScrollEnd: (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      offset.current = event.nativeEvent.contentOffset.y;
    },
    onLayout: (event: LayoutChangeEvent) => {
      viewportHeight.current = event.nativeEvent.layout.height;
      clamp();
    },
    onContentSizeChange: (_width: number, height: number) => {
      contentHeight.current = height;
      clamp();
    },
  };
}
