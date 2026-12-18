import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import type { ChartBar, ChartUnit } from '@/domain/laporan-halaman';
import { formatRupiah } from '@/domain/rupiah';
import { useAppTheme } from '@/theme/ThemeContext';
import { colors } from '@/theme/tokens';
import { AppText } from './AppText';
import { pressFeedback } from './feedback';

const HEIGHT = 120;

/**
 * Grafik batang Penjualan (Laporan, Log Q-199, Q-200), dibuat sendiri dengan View biasa (tanpa pustaka grafik, supaya
 * ukuran aplikasi tetap kecil). Satu batang = satu hari / minggu / bulan / tahun (dipilih dari panjang periode,
 * `salesSeries`). Tinggi batang sebanding penjualannya; tanpa penjualan = garis tipis. Batang yang ditekan ditandai dan
 * angkanya ditulis di atas grafik, jadi grafik bisa dibaca tanpa sumbu angka yang rumit. Bawaan: batang tertinggi.
 */
export function SalesChart({ unit, bars: series }: { unit: ChartUnit; bars: ChartBar[] }) {
  const { mode, t } = useAppTheme();
  const max = Math.max(...series.map((point) => point.sales), 1);
  const best = series.reduce((b, point, i) => (point.sales > series[b].sales ? i : b), 0);
  const [selected, setSelected] = useState(best);
  const sel = series[selected] ?? series[best];

  return (
    <View style={{ gap: t.space.xs }}>
      <AppText accessibilityLiveRegion="polite">
        {sel.title}: <AppText variant="bodyStrong">{formatRupiah(sel.sales)}</AppText>
        {selected === best && sel.sales > 0 ? ' (tertinggi)' : ''}
      </AppText>
      <View style={[styles.bars, { height: HEIGHT, gap: series.length > 14 ? 2 : t.space.xs }]}>
        {series.map((point, i) => (
          <Pressable
            key={point.key}
            accessibilityRole="button"
            accessibilityLabel={`${point.title}: ${formatRupiah(point.sales)}`}
            accessibilityState={{ selected: i === selected }}
            onPressIn={() => pressFeedback(mode)}
            onPress={() => setSelected(i)}
            style={styles.slot}
          >
            <View
              style={[
                styles.bar,
                {
                  height: Math.max(2, Math.round((point.sales / max) * HEIGHT)),
                  backgroundColor: i === selected ? colors.primary : colors.primaryContainer,
                  borderTopLeftRadius: 3,
                  borderTopRightRadius: 3,
                },
              ]}
            />
          </Pressable>
        ))}
      </View>
      {series.length <= 8 ? (
        <View style={[styles.labels, { gap: t.space.xs }]}>
          {series.map((point) => (
            <AppText key={point.key} variant="caption" style={styles.label}>
              {point.short}
            </AppText>
          ))}
        </View>
      ) : (
        // Batang terlalu sempit untuk label masing-masing: label awal, tengah, akhir saja (tidak terpotong)
        <View style={[styles.labels, styles.spread]}>
          {[0, Math.floor(series.length / 2), series.length - 1].map((i) => (
            <AppText key={i} variant="caption">
              {series[i].short}
            </AppText>
          ))}
        </View>
      )}
      <AppText variant="caption">Tekan batang untuk melihat penjualan {unit} itu.</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  bars: { flexDirection: 'row', alignItems: 'flex-end' },
  // Seluruh tinggi kolom bisa ditekan (batang pendek tetap mudah diketuk)
  slot: { flex: 1, height: '100%', justifyContent: 'flex-end' },
  bar: { width: '100%' },
  labels: { flexDirection: 'row' },
  label: { flex: 1, textAlign: 'center' },
  spread: { justifyContent: 'space-between' },
});
