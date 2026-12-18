import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';

let isHidden = false;

/** Tutup gambar pembuka (aman dipanggil berkali-kali). */
export function hideSplash(): void {
  if (isHidden) return;
  isHidden = true;
  void SplashScreen.hideAsync();
}

/**
 * Gambar pembuka ditutup begitu halaman ini tergambar (pemilik 07/12/2026, Log Q-523). Dua frame setelah React selesai: frame
 * pertama memasang tampilan Android-nya, frame kedua menggambarnya; tanpa itu layar kosong sempat terlihat sekejap.
 */
export function HideSplash() {
  useEffect(() => {
    if (isHidden) return;
    const frame = requestAnimationFrame(() => requestAnimationFrame(hideSplash));
    return () => cancelAnimationFrame(frame);
  }, []);
  return null;
}
