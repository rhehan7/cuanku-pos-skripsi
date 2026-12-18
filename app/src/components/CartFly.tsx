import { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet } from 'react-native';

import { colors } from '@/theme/tokens';
import { Icon } from './Icon';

/**
 * Animasi "masuk keranjang" di Catat Transaksi (pemilik 21/11/2026, Log Q-358): setelah [Tambah ke Keranjang] di Isi Jumlah,
 * sebuah lingkaran keranjang dilempar dari tengah layar ke angka item di bar keranjang, lalu angkanya berdenyut sekali.
 * Tanda bahwa produk benar-benar masuk, terutama untuk user awam. Dibuat sendiri dengan Animated bawaan React Native
 * (tanpa pustaka), digerakkan di jalur native (`useNativeDriver`) supaya tidak tersendat, dan hanya digambar selama animasi.
 */

// Isi Jumlah dan Catat Transaksi halaman yang berbeda: penanda "ada produk baru" dititipkan di sini, lalu diambil sekali
// oleh Catat Transaksi saat tampil lagi (pola sama dengan requestSearchFocus di scanHandoff)
let isFlyPending = false;

/** Dipanggil Isi Jumlah setelah produk BARU tersimpan di keranjang (bukan saat mengubah jumlah item yang sudah ada). */
export function requestCartFly() {
  isFlyPending = true;
}

/** Diambil Catat Transaksi saat tampil lagi; hanya sekali. */
export function takeCartFly(): boolean {
  const pending = isFlyPending;
  isFlyPending = false;
  return pending;
}

const BALL = 36;
// Singkat supaya tidak menghambat kasir menekan produk berikutnya (animasi tidak menghalangi sentuhan)
const DURATION = 480;
// Lintasan melengkung: naik sedikit dulu, lalu turun ke bar keranjang seperti benda dilempar
const ARC_RISE = 48;

export type Point = { x: number; y: number };

export function CartFly({ from, to, onDone }: { from: Point; to: Point; onDone: () => void }) {
  const [progress] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const animation = Animated.timing(progress, { toValue: 1, duration: DURATION, easing: Easing.inOut(Easing.quad), useNativeDriver: true });
    // onDone tetap dipanggil walau animasi terhenti (mis. halaman ditinggalkan), supaya lingkarannya tidak tertinggal
    animation.start(() => onDone());
    return () => animation.stop();
  }, [progress, onDone]);

  // Titik puncak lengkungan: sepertiga jalan, sedikit di atas garis lurus asal–tujuan
  const peakY = Math.min(from.y, to.y) - ARC_RISE;
  const translateX = progress.interpolate({ inputRange: [0, 1], outputRange: [from.x - BALL / 2, to.x - BALL / 2] });
  const translateY = progress.interpolate({ inputRange: [0, 0.35, 1], outputRange: [from.y - BALL / 2, peakY - BALL / 2, to.y - BALL / 2] });
  // Mengecil saat mendekati angka, lalu menghilang tepat ketika sampai
  const scale = progress.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0.6, 1, 0.45] });
  const opacity = progress.interpolate({ inputRange: [0, 0.85, 1], outputRange: [1, 1, 0] });

  return (
    <Animated.View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.ball, { opacity, transform: [{ translateX }, { translateY }, { scale }] }]}
    >
      <Icon name="cart-plus" size={20} color={colors.onPrimary} />
    </Animated.View>
  );
}

/** Angka item berdenyut sekali saat lingkaran sampai (membesar sedikit lalu kembali). */
export function pulse(value: Animated.Value) {
  Animated.sequence([
    Animated.timing(value, { toValue: 1.15, duration: 110, easing: Easing.out(Easing.quad), useNativeDriver: true }),
    Animated.timing(value, { toValue: 1, duration: 170, easing: Easing.in(Easing.quad), useNativeDriver: true }),
  ]).start();
}

const styles = StyleSheet.create({
  ball: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: BALL,
    height: BALL,
    borderRadius: BALL / 2,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
