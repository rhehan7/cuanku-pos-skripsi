import { router } from 'expo-router';
import { memo } from 'react';
import { StyleSheet, View } from 'react-native';

import type { ShoppingItem } from '@/db/belanja';
import { formatStock } from '@/domain/produk';
import { formatRupiah } from '@/domain/rupiah';
import { useAppTheme } from '@/theme/ThemeContext';
import { colors, size } from '@/theme/tokens';
import { ActionButton } from './ActionButton';
import { AppButton } from './AppButton';
import { AppText } from './AppText';
import { Icon } from './Icon';
import { noBreak } from './noBreak';
import { dayGroupGap } from './RecordRow';

/* Baris dan pita yang dipakai bersama tab Riwayat Belanja dan Cari Riwayat Belanja. */

/** Satu produk di Riwayat Belanja (juga di halaman Cari Riwayat Belanja, Log Q-306). memo: tidak digambar ulang saat hasil cari berubah (Log Q-439). */
export const ShoppingRow = memo(function ShoppingRow({ item, first, last, highlighted }: { item: ShoppingItem; first: boolean; last: boolean; highlighted: boolean }) {
  const { mode, t } = useAppTheme();
  const klasik = mode === 'klasik';
  const qty = (quantity: number) => formatStock({ unit: item.unit, stock: quantity });
  // Total Biaya wajib untuk Barang Masuk: tanpa biaya, [Masukkan ke stok] tetap bisa ditekan tetapi hanya menjelaskan
  const noCost = item.cost === null;
  return (
    <View
      style={[
        styles.item,
        { padding: t.group.pad, gap: t.space.sm, borderTopWidth: first ? 0 : 1 },
        // Produk pertama menempel ke pita belanja (tanpa sudut atas); kelompok ditutup sudut kelompok + jarak ke belanja berikutnya
        last && { borderBottomLeftRadius: t.group.radius, borderBottomRightRadius: t.group.radius, marginBottom: dayGroupGap(t) },
        klasik && styles.itemBorder,
        highlighted && { borderWidth: 3, borderColor: colors.primary },
      ]}
    >
      <AppText variant="bodyStrong">{item.name}</AppText>
      <AppText num color="onSurfaceVariant">
        {noBreak(`Target ${qty(item.target)} · Didapat ${qty(item.got)}`)}
      </AppText>
      <AppText num>{noBreak(`Total Biaya ${item.cost === null ? '— (belum diisi)' : formatRupiah(item.cost)}`)}</AppText>
      {item.inStock ? (
        <View style={[styles.row, { gap: t.space.xs }]}>
          <Icon name="check-circle" size={20} color={colors.success} />
          <AppText variant="bodyStrong" color="success">
            Stok Sudah Disesuaikan
          </AppText>
        </View>
      ) : (
        // [Edit] (48) setinggi [Masukkan ke stok] (Klasik 56): tombol berdampingan sama tinggi (tahap responsif, Log Q-370)
        <View style={[styles.row, styles.end, styles.stretch, { gap: t.space.sm }]}>
          <ActionButton icon="square-edit-outline" label="Edit" accessibilityLabel={`Edit ${item.name}`} onPress={() => router.navigate({ pathname: '/r03-ubah', params: { id: item.id } })} />
          {/* Berlabel di kedua mode (ikonnya tidak umum); tanpa Total Biaya tetap bisa ditekan untuk menjelaskan */}
          <AppButton
            compact
            variant="secondary"
            icon="package-variant-closed-plus"
            label="Masukkan ke stok"
            accessibilityLabel={`Masukkan ke stok ${item.name}`}
            disabled={noCost}
            disabledReason={`Total Biaya ${item.name} belum diisi. Isi dulu lewat Edit.`}
            reasonBelow={false}
            onPress={() => router.navigate({ pathname: '/p09', params: { id: item.productId, belanja: item.id } })}
          />
        </View>
      )}
    </View>
  );
});

/**
 * Pita satu belanja "Pasar Induk · 5 Okt 2026 · Rp86.000" yang menyatu dengan daftar produknya di bawahnya (pemilik
 * 19/11/2026, Log Q-309; sama dengan pita tanggal Riwayat Transaksi): sudut kelompok hanya di atas, tanpa jarak ke produk
 * pertama, sudut ditulis per sisi (web). Isian berlatar halaman di atas pita (bukan margin) supaya baris yang lewat di
 * belakangnya tidak terlihat saat pita menempel; jarak atasnya sama untuk SEMUA pita (temuan pemilik 17/11/2026).
 */
export const ShoppingBand = memo(function ShoppingBand({ title }: { title: string }) {
  const { t } = useAppTheme();
  return (
    <View style={{ backgroundColor: t.screenBackground, paddingTop: t.space.sm }}>
      <View
        style={[
          styles.row,
          styles.head,
          { gap: t.space.xs, paddingHorizontal: t.group.pad, paddingVertical: t.space.sm, borderTopLeftRadius: t.group.radius, borderTopRightRadius: t.group.radius },
        ]}
        accessibilityRole="header"
      >
        <Icon name="cart-check" size={20} color={colors.primary} />
        <AppText variant="bodyStrong" num style={styles.flex}>
          {title}
        </AppText>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  stretch: { flexDirection: 'row', alignItems: 'stretch' },
  end: { justifyContent: 'flex-end' },
  head: { backgroundColor: colors.primarySoft, borderWidth: size.line, borderColor: colors.outlineVariant },
  item: { backgroundColor: colors.surfaceContainerLowest, borderColor: colors.outlineVariant },
  itemBorder: { borderLeftWidth: size.line, borderRightWidth: size.line, borderColor: colors.outline },
});
