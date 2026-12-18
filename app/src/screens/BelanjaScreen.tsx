import { router, useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppHeader } from '@/components/AppHeader';
import { contentStyle } from '@/components/layout';
import { Segmented } from '@/components/Segmented';
import { useFocusData } from '@/components/useFocusData';
import { activeSessions, pendingStockCount, planCount } from '@/db/belanja';
import { useAppTheme } from '@/theme/ThemeContext';
import { size } from '@/theme/tokens';
import { BELANJA_TABS, type BelanjaTab } from './belanja-tab';
import { RencanaTab } from './RencanaBelanjaScreen';
import { RiwayatTab } from './RiwayatBelanjaScreen';
import { SedangTab } from './SedangBelanjaScreen';

/**
 * Angka di label tab: produk di Rencana, produk di semua belanja yang berjalan (null = tidak ada; Log Q-237: bisa beberapa
 * kelompok), produk belum masuk stok.
 */
const loadCounts = () => {
  const groups = activeSessions();
  return {
    plan: planCount(),
    shopping: groups.length ? groups.reduce((total, group) => total + group.items.length, 0) : null,
    pending: pendingStockCount(),
  };
};

/**
 * Label tab dengan angkanya bila ada: angka dalam lingkaran kecil di samping label (pemilik 17/11/2026, Log Q-257 c;
 * sebelumnya "Riwayat (2)"), lebih ringkas dan tidak ikut turun baris. Pembaca layar mendengar artinya, mis. "Riwayat,
 * 2 produk belum masuk stok".
 */
const tabOption = (value: BelanjaTab, label: string, count: number | null, meaning: string) =>
  count ? { value, label, count, a11y: `${label}, ${count} ${meaning}` } : { value, label };

/**
 * Rencana Belanja bertab [Rencana | Sedang Belanja | Riwayat] (pemilik 12/11/2026, Log Q-224; sama dengan tab Semua Produk
 * | Stok Menipis di P-01): ketiga keadaan belanja selalu terlihat, Kembali selalu ke halaman sebelumnya (Dashboard), dan
 * [Mulai Belanja] / [Selesaikan] / [Batalkan] cukup pindah tab. Tab aktif disimpan di alamat (`?tab=`), jadi kembali ke
 * halaman ini membuka tab yang sama. Tanpa `tab`: Sedang Belanja bila ada belanja berjalan (sedang di pasar), selain itu
 * Rencana. Hanya isi tab aktif yang digambar. `sorot` = produk / item belanja yang disorot (dialog Hapus Produk, Sesuaikan Stok).
 */
export default function BelanjaScreen() {
  const { t } = useAppTheme();
  const params = useLocalSearchParams<{ tab?: string; sorot?: string }>();
  const [counts, reloadCounts] = useFocusData(loadCounts);
  const tab: BelanjaTab = BELANJA_TABS.includes(params.tab as BelanjaTab) ? (params.tab as BelanjaTab) : counts.shopping !== null ? 'sedang' : 'rencana';
  // Pindah tab = ubah alamat (bukan halaman baru di tumpukan); sorotan & kelompok hanya berlaku untuk tab tempat dibuka
  const openTab = (next: BelanjaTab) => router.setParams({ tab: next, sorot: undefined, kelompok: undefined });
  const tabProps = { sorot: params.sorot, openTab, onChanged: reloadCounts };

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: t.screenBackground }]} edges={['left', 'right']}>
      <AppHeader title="Rencana Belanja" onBack={() => router.back()} />
      <View style={[contentStyle, { paddingHorizontal: size.screenGutter, paddingTop: t.space.md }]}>
        <Segmented<BelanjaTab>
          accessibilityLabel="Tab Rencana Belanja"
          value={tab}
          options={[
            tabOption('rencana', 'Rencana', counts.plan, 'produk direncanakan'),
            tabOption('sedang', 'Sedang Belanja', counts.shopping, 'produk sedang dibeli'),
            tabOption('riwayat', 'Riwayat', counts.pending, 'produk belum masuk stok'),
          ]}
          onChange={openTab}
        />
      </View>
      {tab === 'rencana' ? <RencanaTab {...tabProps} /> : tab === 'sedang' ? <SedangTab {...tabProps} /> : <RiwayatTab {...tabProps} />}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
});
