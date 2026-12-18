import { useEffect, type ComponentRef, type RefObject } from 'react';
import { Keyboard, Platform, ScrollView, TextInput } from 'react-native';

import { getFocusArea } from './focusArea';

/**
 * Kolom teks yang sedang diketik digulir ke dalam bagian area gulir yang terlihat begitu keyboard HP muncul: di atas garis
 * keyboard dan di atas tepi bawah area gulir itu sendiri (bagian tetap di bawahnya, misalnya tombol dialog atau tombol
 * simpan formulir, menutupi isi yang tergulir ke baliknya). Android tidak menggulir kolom yang sudah aktif ke ruang yang
 * tersisa (Log Q-459). Dipakai formulir (`useKeypadForm`) dan dialog (`ConfirmDialog`, temuan uji malam huruf 1,3 04/12/2026:
 * kolom "Tulis alasannya" Batalkan Transaksi). Langsung dari kejadian keyboard, tanpa state: tidak menggambar ulang apa pun.
 *
 * `scrollY` = posisi gulir sekarang (diisi `onScroll` pemilik area gulir), `margin` = jarak aman di bawah kolom.
 */
export function useScrollFocusedIntoView(
  scrollRef: RefObject<ComponentRef<typeof ScrollView> | null>,
  scrollY: RefObject<number>,
  margin: number,
  isEnabled = true,
) {
  useEffect(() => {
    if (Platform.OS !== 'android' || !isEnabled) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const shown = Keyboard.addListener('keyboardDidShow', (event) => {
      const keyboardTop = event.endCoordinates.screenY;
      clearTimeout(timer);
      // Jeda: tunggu halaman/dialog selesai memendek setinggi keyboard dulu (KeyboardRoom, ruang keyboard dialog)
      timer = setTimeout(() => {
        // Seluruh kolom (label, bingkai, keterangan) bila kolomnya `Field`; selain itu kotak teksnya saja (Log Q-462)
        const target = getFocusArea() ?? TextInput.State.currentlyFocusedInput();
        const scroll = scrollRef.current;
        if (!target || !scroll) return;
        scroll.measureInWindow((_sx: number, scrollTop: number, _sw: number, scrollHeight: number) => {
          target.measureInWindow((_x: number, targetY: number, _w: number, targetH: number) => {
            const limit = Math.min(keyboardTop, scrollTop + scrollHeight) - margin;
            if (targetY + targetH <= limit) return;
            scroll.scrollTo({ y: scrollY.current + targetY + targetH - limit, animated: true });
          });
        });
      }, 120);
    });
    return () => {
      shown.remove();
      clearTimeout(timer);
    };
  }, [scrollRef, scrollY, margin, isEnabled]);
}
