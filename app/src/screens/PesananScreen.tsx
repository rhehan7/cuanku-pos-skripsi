import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PageList } from '@/components/PageList';
import { AppButton } from '@/components/AppButton';
import { AppHeader } from '@/components/AppHeader';
import { AppText } from '@/components/AppText';
import { contentStyle } from '@/components/layout';
import { DayBand, RecordRow } from '@/components/RecordRow';
import { useFocusData } from '@/components/useFocusData';
import { listOrders } from '@/db/pesanan';
import { payingOrderId } from '@/db/pesanan-keranjang';
import { dayKey } from '@/domain/laporan-halaman';
import type { Order } from '@/domain/pesanan';
import { dayTitle, timeText } from '@/domain/riwayat';
import { formatRupiah } from '@/domain/rupiah';
import { useAppTheme } from '@/theme/ThemeContext';
import { size } from '@/theme/tokens';

const load = () => ({ orders: listOrders(), paying: payingOrderId() });

type Item = { kind: 'day'; key: string; title: string } | { kind: 'row'; key: string; order: Order };

/**
 * Daftar Pesanan (Log Q-285, Q-294; tile Pesanan di Dashboard): pesanan lewat WhatsApp yang belum dibayar, terbaru di atas. Menekan pesanan →
 * Nota Pesanan (kirim ke WhatsApp, bayar, batalkan). Pesanan dibuat dari Keranjang → [Simpan Pesanan].
 * Gaya daftar sama dengan Riwayat Transaksi: pita tanggal per hari + baris jam · nomor, nama · total (pemilik 19/11/2026,
 * Log Q-297). Semua pesanan di sini belum dibayar, jadi label hanya untuk pesanan yang sedang dibayar di keranjang.
 */
export default function PesananScreen() {
  const { mode, t } = useAppTheme();
  const [data] = useFocusData(load);
  const now = new Date();

  // Pita tanggal di depan setiap hari baru (urutan tetap: terbaru di atas)
  const items: Item[] = [];
  let currentDay = '';
  for (const order of data.orders) {
    const created = new Date(order.createdAt);
    const key = dayKey(created);
    if (key !== currentDay) {
      currentDay = key;
      items.push({ kind: 'day', key: `d|${key}`, title: dayTitle(created, now) });
    }
    items.push({ kind: 'row', key: order.id, order });
  }

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: t.listBackground }]} edges={['left', 'right', 'bottom']}>
      <AppHeader title="Pesanan" onBack={() => router.back()} />
      <PageList
        style={styles.flex}
        data={items}
        keyExtractor={(item) => item.key}
        // Indeks +1: ListHeaderComponent (keterangan) ikut dihitung sebagai anak pertama daftar
        stickyHeaderIndices={items.flatMap((item, index) => (item.kind === 'day' ? [index + 1] : []))}
        // Android: pita menempel + "lepas baris di luar layar" membuat aplikasi berhenti ("addViewAt failed", temuan di
        // Riwayat 11/11/2026), jadi dimatikan; pesanan terbuka tidak banyak
        removeClippedSubviews={false}
        initialNumToRender={10}
        contentContainerStyle={[contentStyle, { paddingBottom: 48 }]}
        ListHeaderComponent={
          <View style={{ paddingHorizontal: size.screenGutter, paddingTop: size.screenGutter }}>
            {/* Pesanan bisa lewat WhatsApp, telepon, atau langsung (pemilik 19/11/2026, Log Q-316) */}
            <AppText color="onSurfaceVariant">Pesanan pelanggan yang belum dibayar, misalnya lewat WhatsApp, telepon, atau langsung. Stok belum berkurang sampai pesanan dibayar.</AppText>
          </View>
        }
        ListEmptyComponent={
          <View style={{ paddingHorizontal: size.screenGutter, paddingTop: t.space.md, gap: t.space.md }}>
            <AppText>Belum ada pesanan.</AppText>
            <AppText color="onSurfaceVariant">Isi keranjang di Catat Transaksi, pilih pelanggan, lalu tekan [Simpan Pesanan].</AppText>
            <AppButton label="Buka Catat Transaksi" variant="secondary" navigate onPress={() => router.navigate('/t01')} />
          </View>
        }
        renderItem={({ item, index }) => {
          if (item.kind === 'day') return <DayBand title={item.title} attached={mode !== 'klasik'} inset={size.screenGutter} />;
          const { order } = item;
          const time = timeText(new Date(order.createdAt));
          const isPaying = order.id === data.paying;
          return (
            <RecordRow
              time={time}
              number={order.number}
              name={order.customerName}
              amount={formatRupiah(order.total)}
              note={isPaying ? 'Sedang dibayar di keranjang' : undefined}
              accessibilityLabel={`${time}, ${order.number}, ${order.customerName}, ${formatRupiah(order.total)}${isPaying ? ', sedang dibayar di keranjang' : ''}. Buka nota pesanan`}
              onPress={() => router.navigate({ pathname: '/pesanan-nota', params: { id: order.id } })}
              lastOfDay={index === items.length - 1 || items[index + 1].kind === 'day'}
            />
          );
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
});
