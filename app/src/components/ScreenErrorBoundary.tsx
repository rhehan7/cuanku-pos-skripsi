import { router } from 'expo-router';
import { Component, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { logAppError } from '@/db/catatan-kesalahan';
import { useAppTheme } from '@/theme/ThemeContext';
import { colors, size } from '@/theme/tokens';
import { AppButton } from './AppButton';
import { AppHeader } from './AppHeader';
import { AppText } from './AppText';
import { Icon } from './Icon';
import { contentStyle } from './layout';

/** Navigasi halaman yang dibungkus (dari `screenLayout`): tombol Kembali memakai tumpukan halaman itu sendiri. */
interface ScreenNav {
  canGoBack: () => boolean;
  goBack: () => void;
}

/**
 * Pengaman vital (Log Q-101 b): bila satu halaman gagal digambar karena kesalahan yang tidak terduga, hanya halaman itu
 * yang diganti layar "terjadi kesalahan", bukan layar kosong atau aplikasi tertutup. Dipasang untuk setiap halaman lewat
 * `screenLayout` di Stack (src/app/_layout.tsx), jadi header, tombol Kembali, dan halaman lain tetap berfungsi.
 * Kesalahan dicatat di HP (db/catatan-kesalahan.ts). Error boundary React memang harus berupa class component.
 */
export class ScreenErrorBoundary extends Component<{ children: ReactNode; where: string; navigation: ScreenNav }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error) {
    logAppError('halaman', error, this.props.where);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return <ScreenError navigation={this.props.navigation} onRetry={() => this.setState({ error: null })} />;
  }
}

function ScreenError({ onRetry, navigation }: { onRetry: () => void; navigation: ScreenNav }) {
  const { t } = useAppTheme();
  /*
   * Diperiksa saat ditekan, bukan saat digambar: halaman yang gagal saat pertama dibuka digambar sebelum navigasi selesai
   * mencatatnya, sehingga saat itu tumpukan halaman tampak belum punya halaman sebelumnya. Tanpa halaman sebelumnya →
   * halaman awal aplikasi.
   */
  const back = () => (navigation.canGoBack() ? navigation.goBack() : router.replace('/'));
  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: t.screenBackground }]} edges={['left', 'right']}>
      <AppHeader title="Terjadi kesalahan" onBack={back} />
      <View style={[contentStyle, { padding: size.screenGutter, gap: t.space.lg }]}>
        <View style={[styles.center, { gap: t.space.md }]}>
          <Icon name="alert-circle-outline" size={56} color={colors.error} />
          <AppText variant="title" accessibilityRole="header" style={styles.textCenter}>
            Maaf, halaman ini tidak bisa ditampilkan
          </AppText>
          {/* Jelas apa yang aman dan apa yang mungkin belum tersimpan (pertanyaan pemilik 05/11/2026) */}
          <AppText style={styles.textCenter}>Ada kesalahan di aplikasi. Data yang sudah tersimpan sebelumnya (produk, stok, pengaturan) tetap aman.</AppText>
        </View>
        <AppButton label="Coba lagi" icon="refresh" onPress={onRetry} />
        <AppButton label="Kembali ke halaman sebelumnya" variant="secondary" icon="arrow-left" onPress={back} />
        <AppText variant="caption" style={styles.textCenter}>
          Isian yang sedang diketik di halaman ini mungkin belum tersimpan. Setelah halaman terbuka lagi, periksa dan isi ulang bila perlu. Kalau layar ini terus muncul, tutup aplikasi lalu buka lagi.
        </AppText>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { alignItems: 'center' },
  textCenter: { textAlign: 'center' },
});
