import { useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';

import { AppButton } from './AppButton';
import { AppText } from './AppText';
import { Icon } from './Icon';
import { tightLinkStyle } from './layout';
import { LineIcon } from './LineIcon';
import { ReportRule } from './ReportParts';
import { formatRupiah } from '@/domain/rupiah';
import { useAppTheme } from '@/theme/ThemeContext';
import { colors } from '@/theme/tokens';

/** Isi kartu Ringkasan hari ini di Dashboard (B.2). */
export interface TodayData {
  sales: number;
  transactions: number;
  /** Produk Menipis (masih ada stok) dan produk Habis, dihitung terpisah (Log Q-302). */
  lowStock: number;
  outOfStock: number;
  unpaidDebt: number;
}

// Ruang kosong di atas tinta judul kartu (huruf 18–20, diukur 21/11/2026) dan tambahan jarak bawah Klasik, Log Q-352
const TITLE_INK_GAP = 5;
const KLASIK_BOTTOM_EXTRA = 4;
// Letak tautan "Lihat produknya" supaya jarak tampaknya dari garis dasar baris stok di atasnya sama dengan jarak dari garis
// dasar tulisannya ke tepi bawah kartu (Log Q-352, Q-353): Klasik diturunkan 6 dp, Modern dinaikkan 6 dp (bawaan tautan -8)
const STOCK_LINK_MARGIN = { klasik: 6, modern: -6 } as const;

/**
 * Ringkasan hari ini (B.2): Penjualan dan Jumlah transaksi hari ini (transaksi Valid), tautan "Lihat transaksi" (pemilik 06/12/2026, Log Q-508; sebelumnya "Lihat transaksi hari ini")
 * (→ Riwayat Transaksi, periode Hari ini) di bawah Jumlah transaksi rata kanan (keterangan "Belum ada penjualan" di
 * antaranya bila kosong), lalu peringatan stok (→ tab Stok
 * Menipis). Tautan transaksi menggantikan "Lihat laporan hari ini" (pemilik 09/11/2026, Log Q-163/Q-164/Q-168).
 * Susunan & peringatan stok (pemilik 19/11/2026, Log Q-302): stok menipis dan stok habis satu bagian (keduanya di tab Stok
 * Menipis), tanpa latar berwarna supaya tidak lebih menonjol dari angka hari ini (Q-299); tanda urgensinya ikon berwarna
 * (kuning menipis, merah habis), satu tautan [Lihat produknya] rata kanan seperti tautan transaksi.
 */
export function TodaySummary({ data, onLowStock, onHistory }: { data: TodayData; onLowStock: () => void; onHistory: () => void }) {
  const { mode, t } = useAppTheme();
  // Peringatan stok: baris "menipis" dulu lalu "habis" di bawahnya (urutan dari pemilik, Log Q-302)
  const stockLines = [
    data.lowStock > 0 && { text: `${data.lowStock} produk stok menipis`, icon: 'alert-outline' as const, color: colors.warning },
    data.outOfStock > 0 && { text: `${data.outOfStock} produk stok habis`, icon: 'close-circle-outline' as const, color: colors.error },
  ].filter((line) => !!line);
  const stockLabel = `${stockLines.map((line) => line.text).join(', ')}. Lihat produknya`;
  // Tautan Modern (tulisan tanpa bingkai): tinggi sentuh tetap 48 dp, tetapi jarak tampak dirapatkan (pemilik 19/11/2026,
  // Log Q-316, Q-321): tulisan tautan ±13 dp dari keterangan di atasnya dan dari garis pemisah / tepi kartu di bawahnya
  // (sebelumnya jarak bawah ±25 dp karena ditambah jarak antarbagian kartu). Klasik = tombol berbingkai, tidak diubah
  const linkTight = tightLinkStyle(mode, t.space.sm, t.space.md);
  const klasik = mode === 'klasik';
  // Jarak tampak isi kartu ke keempat tepinya (pemilik 21/11/2026, Log Q-353): sedikit lebih lebar daripada jarak bawaan
  // kartu (Klasik 16 dp, Modern 20 dp), karena judul berhuruf besar terasa sesak bila hanya 12/16 dp dari tepi
  const cardInset = t.space.md + t.space.xs;
  const empty = data.transactions === 0;
  // Lebar yang dibutuhkan tiap baris (nama + jarak + angka, lebar asli tulisannya) dibanding lebar kartu
  const [width, setWidth] = useState(0);
  const [sizes, setSizes] = useState<Record<string, number>>({});
  const measure = (key: string, width: number) => setSizes((current) => (current[key] === width ? current : { ...current, [key]: width }));
  const rowNeed = (row: string) => (sizes[`${row}.label`] ?? 0) + t.space.md + (sizes[`${row}.value`] ?? 0);
  const stacked = width > 0 && Math.max(rowNeed('sales'), rowNeed('count')) > width;

  return (
    // Judul di luar kartu, sama dengan judul "Menu" dan judul kartu di halaman lain (pemilik 30/11/2026, Log Q-416)
    <View style={{ gap: t.space.sm }}>
      <AppText variant="section" accessibilityRole="header">
        Ringkasan hari ini
      </AppText>
      <View
        style={[
          styles.card,
          {
            borderRadius: t.radius.card,
            borderWidth: klasik ? t.border.card : 0,
            elevation: t.elevation.card,
            paddingHorizontal: cardInset,
            // Jarak tampak atas = bawah = jarak samping (pemilik 21/11/2026, Log Q-352): huruf judul punya ruang kosong ±5 dp
            // di atas tintanya (bagian tinggi baris + jarak di atas huruf), jadi jarak atas dikurangi sebesar itu; di Klasik
            // tombol terakhir rata dengan tepi bawah kotak tekannya, jadi jarak bawah ditambah supaya sama dengan jarak atas
            paddingTop: cardInset - TITLE_INK_GAP,
            paddingBottom: klasik ? cardInset + KLASIK_BOTTOM_EXTRA : cardInset,
            gap: t.space.md,
          },
        ]}
      >
        {/* Satu baris per angka seperti nota (Q-26 pilihan B); bila salah satu tidak muat, keduanya bertumpuk (pilihan C) */}
        <View onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
          <Stat label="Penjualan" value={formatRupiah(data.sales)} stacked={stacked} onMeasure={(part, width) => measure(`sales.${part}`, width)} />
          {/* Garis putus-putus antar-baris angka, sama dengan kartu Laporan dan nota (pemilik 19/11/2026, Log Q-303); garis utuh
              tetap untuk memisahkan bagian (peringatan stok di bawah) */}
          <ReportRule />
          <Stat label="Jumlah transaksi" value={String(data.transactions)} stacked={stacked} onMeasure={(part, width) => measure(`count.${part}`, width)} />
          {/* Keterangan angka nol langsung di bawah angkanya, sebelum tautan (pemilik 19/11/2026, Log Q-304) */}
          {empty && (
            // Jarak bawah keterangan dipersempit supaya jarak di atas tautan "Lihat transaksi" sama dengan jarak di
            // bawahnya (Log Q-352); tanpa itu jarak atas ±6 dp lebih besar daripada saat ada penjualan
            <View style={[styles.lineTop, { gap: t.space.sm, marginTop: t.space.sm, marginBottom: t.space.xs / 2 }]}>
              {/* Ikon di tengah baris pertama, juga bila teksnya turun 2 baris (pemilik 21/11/2026, Log Q-348) */}
              <LineIcon name="information-outline" color={colors.onSurfaceVariant} variant="body" />
              <AppText color="onSurfaceVariant" style={styles.flex}>
                Belum ada penjualan hari ini. Tekan Catat Transaksi untuk mulai.
              </AppText>
            </View>
          )}
          {/* Di bawah Jumlah transaksi, rata kanan (pemilik 19/11/2026, Log Q-302): tautan milik angka transaksi */}
          <View style={[styles.linkEnd, linkTight]}>
            <AppButton label="Lihat transaksi" variant="text" navigate icon="history" edge="end" onPress={onHistory} />
          </View>
        </View>
        {stockLines.length > 0 && (
          <View style={{ gap: t.space.xs }}>
            <View style={styles.divider} />
            {stockLines.map((line) => (
              <View key={line.text} style={[styles.row, { gap: t.space.sm, paddingTop: t.space.xs }]}>
                <Icon name={line.icon} size={22} color={line.color} />
                <AppText style={styles.flex}>{line.text}</AppText>
              </View>
            ))}
            {/* Jarak di atas tautan = jarak di bawahnya sampai tepi kartu (Log Q-352): baris stok tidak punya ruang bawah sebesar
                keterangan di atas "Lihat transaksi", jadi tautan ini diturunkan sedikit */}
            <View style={[styles.linkEnd, linkTight, { marginTop: STOCK_LINK_MARGIN[mode] }]}>
              <AppButton label="Lihat produknya" accessibilityLabel={stockLabel} variant="text" navigate icon="package-variant-closed" edge="end" onPress={onLowStock} />
            </View>
          </View>
        )}
      </View>
    </View>
  );
}

/**
 * Satu angka ringkasan. Baris: nama kiri, angka rata kanan. Bertumpuk: nama di atas, angka di bawahnya (rata kiri).
 * Melaporkan lebar asli nama + angka (`onNeed`) supaya kartu memilih satu bentuk untuk semua baris.
 */
function Stat({ label, value, stacked, onMeasure }: { label: string; value: string; stacked: boolean; onMeasure: (part: 'label' | 'value', width: number) => void }) {
  const { t } = useAppTheme();
  return (
    <View style={stacked ? styles.statStacked : [styles.stat, { columnGap: t.space.md }]}>
      <AppText color="onSurfaceVariant" style={!stacked && styles.statLabel} onLayout={(event: LayoutChangeEvent) => onMeasure('label', event.nativeEvent.layout.width)}>
        {label}
      </AppText>
      <AppText variant="amount" style={!stacked && styles.statValue} onLayout={(event: LayoutChangeEvent) => onMeasure('value', event.nativeEvent.layout.width)}>
        {value}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  card: { backgroundColor: colors.surfaceContainerLowest, borderColor: colors.outline },
  // Nominal tidak pernah dipotong. flexWrap hanya jaga-jaga sebelum lebar terukur; setelah itu bentuk bertumpuk dipakai
  stat: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between' },
  // Lebar tulisan tetap selebar isinya (bukan selebar kartu) supaya ukuran yang dilaporkan sama di kedua bentuk
  statStacked: { alignItems: 'flex-start', gap: 2 },
  statLabel: { maxWidth: '100%' },
  statValue: { marginLeft: 'auto', textAlign: 'right' },
  divider: { height: 1, backgroundColor: colors.outlineVariant },
  row: { flexDirection: 'row', alignItems: 'center', overflow: 'hidden' },
  lineTop: { flexDirection: 'row', alignItems: 'flex-start' },
  // Tautan rata kanan di dalam kartu ringkasan (Log Q-302)
  linkEnd: { alignItems: 'flex-end' },
});
