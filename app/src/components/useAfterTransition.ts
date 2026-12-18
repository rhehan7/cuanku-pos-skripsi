import { useNavigation } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

/** Batas tunggu bila peristiwa akhir transisi tidak datang (mis. halaman dibuka langsung lewat tautan, tanpa animasi). */
const FALLBACK_MS = 500;

/**
 * true setelah animasi masuk halaman selesai (pemilik 01/12/2026, Log Q-438).
 *
 * Android baru memulai animasi masuk halaman setelah seluruh isi halaman pertama kali digambar. Halaman yang isinya banyak
 * (mis. Pengaturan Toko, ±300 elemen) membuat jeda terasa antara tombol ditekan dan halaman mulai bergeser. Dengan hook ini
 * halaman cukup menggambar bagian yang terlihat di layar dulu; bagian di bawahnya digambar setelah animasi selesai, saat
 * user belum sempat menggulir ke sana.
 *
 * Web tidak punya animasi masuk halaman, jadi langsung true (isi utuh sejak awal, uji alur web tidak berubah).
 */
export function useAfterTransition(): boolean {
  const navigation = useNavigation();
  const [isTransitionDone, setTransitionDone] = useState(Platform.OS === 'web');
  useEffect(() => {
    if (isTransitionDone) return;
    const timer = setTimeout(() => setTransitionDone(true), FALLBACK_MS);
    // 'transitionEnd' = peristiwa native stack (react-native-screens) saat animasi masuk/keluar halaman selesai
    const unsubscribe = navigation.addListener('transitionEnd' as never, () => {
      clearTimeout(timer);
      setTransitionDone(true);
    });
    return () => {
      clearTimeout(timer);
      unsubscribe();
    };
  }, [navigation, isTransitionDone]);
  return isTransitionDone;
}
