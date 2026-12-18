import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAppTheme } from '@/theme/ThemeContext';
import { size } from '@/theme/tokens';
import { AppButton } from './AppButton';
import { AppHeader } from './AppHeader';
import { AppText } from './AppText';

/** Produk tidak ditemukan (sudah dihapus, atau belum ada produk di HP ini): halaman Edit Produk dan Sesuaikan Stok. */
export function ProductMissing({ title, hasId, emptyHint }: { title: string; hasId: boolean; emptyHint: string }) {
  const { t } = useAppTheme();
  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: t.screenBackground }]} edges={['left', 'right']}>
      <AppHeader title={title} onBack={() => router.back()} />
      <View style={{ padding: size.screenGutter, gap: t.space.md }}>
        <AppText variant="section">{hasId ? 'Produk tidak ditemukan' : 'Belum ada produk di HP ini'}</AppText>
        <AppText>
          {hasId ? 'Produk ini sudah tidak ada di HP ini, mungkin baru dihapus. Kembali ke Kelola Produk untuk memilih produk lain.' : emptyHint}
        </AppText>
        {/* dismissTo: kembali ke Kelola Produk yang sudah ada di tumpukan; bila tidak ada, halaman ini diganti */}
        <AppButton label="Buka Kelola Produk & Stok" onPress={() => router.dismissTo('/p01')} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({ flex: { flex: 1 } });
