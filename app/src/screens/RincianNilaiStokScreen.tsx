import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PageList } from '@/components/PageList';
import { AppHeader } from '@/components/AppHeader';
import { AppText } from '@/components/AppText';
import { contentStyle } from '@/components/layout';
import { noBreak } from '@/components/noBreak';
import { ReportCard, ReportRow } from '@/components/ReportParts';
import { useFocusData } from '@/components/useFocusData';
import { stockValueList } from '@/db/stok';
import type { StockValueRow } from '@/domain/nilai-stok';
import { roundingText } from '@/domain/pembulatan-modal';
import { formatStock } from '@/domain/produk';
import { formatRupiah } from '@/domain/rupiah';
import { useAppTheme } from '@/theme/ThemeContext';
import { colors, size } from '@/theme/tokens';

/**
 * L-09 Rincian Nilai Stok Barang (pemilik 20/11/2026, Log Q-333): dari [Lihat rincian per produk] di kartu Stok Barang
 * Laporan. Atas: total (sama dengan angka di kartu) + asal angkanya. Bawah: setiap produk berstok, nilai terbesar dulu,
 * "Stok × Harga Modal" di bawah nama supaya bisa dihitung ulang. Hanya informasi (tidak bisa ditekan, jadi rata).
 * Keadaan saat ini, tanpa pilihan periode.
 */
export default function RincianNilaiStokScreen() {
  const { t } = useAppTheme();
  const [{ rows, total }] = useFocusData(stockValueList);
  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: t.listBackground }]} edges={['left', 'right', 'bottom']}>
      <AppHeader title="Nilai Stok Barang" onBack={() => router.back()} />
      <PageList
        data={rows}
        keyExtractor={(row) => row.id}
        // Hanya sebanyak baris yang muat di layar HP (aturan "Efisien")
        initialNumToRender={9}
        contentContainerStyle={[contentStyle, { paddingBottom: t.space.xl }]}
        ListHeaderComponent={
          <View style={{ paddingHorizontal: size.screenGutter, paddingTop: t.space.sm, paddingBottom: t.space.sm }}>
            <ReportCard grouped>
              <ReportRow label="Nilai stok barang saat ini" value={formatRupiah(total)} strong />
              <AppText variant="caption">{`Dari ${rows.length} produk yang ada stoknya: stok × harga modal. Tidak mengikuti periode.`}</AppText>
            </ReportCard>
          </View>
        }
        ListEmptyComponent={
          <AppText color="onSurfaceVariant" style={{ paddingHorizontal: size.screenGutter }}>
            Belum ada produk yang punya stok.
          </AppText>
        }
        renderItem={({ item, index }) => <ValueRow row={item} first={index === 0} last={index === rows.length - 1} />}
      />
    </SafeAreaView>
  );
}

/** Satu produk: nama + nilai (tebal, kanan), lalu "Stok 4 kg 200 gram × Rp26.500/kg". Baris dalam satu kelompok bersudut. */
function ValueRow({ row, first, last }: { row: StockValueRow; first: boolean; last: boolean }) {
  const { mode, t } = useAppTheme();
  const stock = formatStock(row);
  // Harga Modal bulat × stok bisa selisih beberapa rupiah dari nilainya: selisih itu ditulis (Log Q-334), mis.
  // "Stok 3 pcs × Rp3.333/pcs + Rp1 pembulatan", jadi hitungan sendiri tetap cocok
  const detail = row.averageCost === null ? `Stok ${stock}` : `Stok ${stock} × ${formatRupiah(row.averageCost)}/${row.unit}${row.rounding ? ` ${roundingText(row.rounding)}` : ''}`;
  return (
    <View
      accessible
      accessibilityLabel={`${row.name}, ${formatRupiah(row.value)}, ${detail}`}
      style={[
        styles.row,
        { marginHorizontal: size.screenGutter, paddingHorizontal: t.group.pad, paddingVertical: t.space.sm, gap: 2 },
        // Kelompok: garis pemisah antarbaris; sudut bulat hanya di baris pertama (atas) dan terakhir (bawah). Klasik: garis
        // tepi kelompok jelas (aturan Klasik) di kiri-kanan, atas baris pertama, dan bawah baris terakhir
        mode === 'klasik' && styles.klasikBorder,
        mode === 'klasik' && first && styles.klasikTop,
        mode === 'klasik' && last && styles.klasikBottom,
        !first && styles.divider,
        first && { borderTopLeftRadius: t.group.radius, borderTopRightRadius: t.group.radius },
        last && { borderBottomLeftRadius: t.group.radius, borderBottomRightRadius: t.group.radius },
      ]}
    >
      <View style={styles.line}>
        <AppText variant="bodyStrong" style={styles.flex}>
          {row.name}
        </AppText>
        <AppText variant="bodyStrong" num style={styles.noShrink}>
          {formatRupiah(row.value)}
        </AppText>
      </View>
      <AppText variant="caption" num>
        {noBreak(detail)}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { backgroundColor: colors.surfaceContainerLowest },
  line: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  noShrink: { flexShrink: 0 },
  divider: { borderTopWidth: size.line, borderTopColor: colors.outlineVariant },
  klasikBorder: { borderLeftWidth: size.line, borderRightWidth: size.line, borderLeftColor: colors.outline, borderRightColor: colors.outline },
  klasikTop: { borderTopWidth: size.line, borderTopColor: colors.outline },
  klasikBottom: { borderBottomWidth: size.line, borderBottomColor: colors.outline },
});
