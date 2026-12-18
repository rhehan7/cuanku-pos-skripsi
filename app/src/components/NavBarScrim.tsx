import { Platform, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/**
 * Lapisan putih tembus pandang di belakang tombol bilah navigasi HP (◁ ○ □ / garis gestur), pemilik 29/11/2026, Log Q-411.
 *
 * Bilah navigasi dibuat transparan dengan tombol selalu gelap (`plugins/with-system-bars.js`), jadi warnanya mengikuti
 * bagian di atasnya. Lapisan ini menjaga tombol tetap jelas saat isi yang lebih gelap (gambar, daftar yang digulir) lewat
 * di belakangnya. Lapisan bawaan Android tidak bisa diatur ketebalannya (90% putih) dan diabaikan Android 15 ke atas,
 * jadi dibuat sendiri di sini: sama di semua versi Android, ketebalan bisa diatur, dan di atas latar putih/terang hampir
 * tidak terlihat (warnanya tetap mengikuti bagian di atasnya).
 *
 * Hanya di Android (pratinjau web memakai bilah tiruan `NavBarSimulation`). Satu elemen untuk semua halaman, tidak
 * menerima sentuhan. Dialog/sheet tampil di jendelanya sendiri di atas lapisan ini; isinya sudah berlatar terang sampai
 * bawah layar.
 */
// 70% putih: lebih tipis dari lapisan bawaan Android (90%) sesuai permintaan pemilik, tetapi isi gelap di belakangnya
// tetap cukup pudar supaya tombol gelap terbaca
const SCRIM_COLOR = 'rgba(255, 255, 255, 0.7)';

export function NavBarScrim() {
  const insets = useSafeAreaInsets();
  if (Platform.OS !== 'android' || insets.bottom === 0) return null;
  return <View pointerEvents="none" style={[styles.scrim, { height: insets.bottom }]} />;
}

const styles = StyleSheet.create({
  scrim: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: SCRIM_COLOR },
});
