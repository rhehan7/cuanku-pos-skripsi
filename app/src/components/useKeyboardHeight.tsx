import { useEffect, useState, type ReactNode } from 'react';
import { Keyboard, Platform, StyleSheet, View } from 'react-native';

interface KeyboardSpace {
  /** Tinggi keyboard HP (dp), 0 bila tertutup. Termasuk bilah navigasi HP di bawahnya. */
  height: number;
  /** Garis atas keyboard di layar (dp, sama dengan koordinat measureInWindow), null bila tertutup. */
  top: number | null;
}

const CLOSED: KeyboardSpace = { height: 0, top: null };

/**
 * Ruang yang dipakai keyboard HP. Aplikasi digambar sampai ke tepi layar (edge-to-edge), sehingga Android tidak lagi
 * memperkecil halaman saat keyboard muncul (`adjustResize` tidak berlaku): tanpa ruang tambahan, kolom dan tombol di
 * bagian bawah tertutup keyboard (uji alur di HP 03/12/2026, Log Q-459). Lembar, dialog, dan formulir memakai tinggi ini
 * sebagai ruang bawah. Hanya Android: di web keyboard layar tidak menutupi halaman dengan cara ini.
 *
 * isEnabled=false (mis. dialog yang terpasang tetapi tersembunyi): tidak memantau, supaya tidak ikut digambar ulang.
 */
export function useKeyboardHeight(isEnabled = true): KeyboardSpace {
  const isWatching = Platform.OS === 'android' && isEnabled;
  // Kejadian keyboard terakhir selama dipantau; null = belum ada kejadian sejak mulai dipantau
  const [space, setSpace] = useState<KeyboardSpace | null>(null);
  useEffect(() => {
    if (!isWatching) return;
    const shown = Keyboard.addListener('keyboardDidShow', (event) => setSpace({ height: event.endCoordinates.height, top: event.endCoordinates.screenY }));
    const hidden = Keyboard.addListener('keyboardDidHide', () => setSpace(CLOSED));
    return () => {
      shown.remove();
      hidden.remove();
      setSpace(null);
    };
  }, [isWatching]);
  if (!isWatching) return CLOSED;
  if (space) return space;
  // Belum ada kejadian: dialog/lembar yang dibuka saat keyboard SUDAH tampil tidak menerima keyboardDidShow, jadi keadaan
  // keyboard sekarang dibaca langsung
  const metrics = Keyboard.isVisible() ? Keyboard.metrics() : undefined;
  return metrics ? { height: metrics.height, top: metrics.screenY } : CLOSED;
}

/**
 * Pembungkus seluruh halaman (akar aplikasi): ruang bawah setinggi keyboard, sama seperti saat Android masih memperkecil
 * halaman. Area gulir ikut memendek, Android menggulir kolom yang sedang diketik ke atas keyboard, dan tombol bawah tetap
 * (mis. [Simpan]) naik di atas keyboard (Log Q-459). Lembar & dialog berjendela sendiri (Modal) mengatur ruangnya sendiri.
 */
export function KeyboardRoom({ children }: { children: ReactNode }) {
  const keyboard = useKeyboardHeight();
  return <View style={[styles.room, { paddingBottom: keyboard.height }]}>{children}</View>;
}

const styles = StyleSheet.create({ room: { flex: 1 } });
