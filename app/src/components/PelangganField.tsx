import { Pressable, StyleSheet, View } from 'react-native';

import type { Customer } from '@/domain/pelanggan';
import { useAppTheme } from '@/theme/ThemeContext';
import { colors, size } from '@/theme/tokens';
import { AppText } from './AppText';
import { pressFeedback } from './feedback';
import { BorderLabeled, useBorderLabel } from './FieldLabel';
import { useFieldSurface } from './fieldSurface';
import { Icon } from './Icon';

interface PelangganFieldProps {
  customer: Customer | null;
  /** Membuka Pilih Pelanggan (T-06). */
  onPress: () => void;
  /** ✕ (Modern): kosongkan pilihan. Tidak ada → tanpa ✕ (mis. Hutang wajib bernama). */
  onClear?: () => void;
  /** Tulisan saat belum ada pelanggan, mis. "Tanpa nama" (Keranjang) / "Pilih pelanggan" (Hutang). */
  emptyLabel?: string;
  /** Wajib diisi tetapi masih kosong (mis. Hutang): garis tepi merah. */
  error?: boolean;
  /**
   * Judul "Pelanggan" di atas kolom (bukan di sampingnya), seperti kolom lain di halaman Pembayaran (Log Q-163). Bawaan:
   * sebaris (Keranjang, supaya panel bawahnya tetap pendek).
   */
  stacked?: boolean;
}

/**
 * Kolom Pelanggan (§2.4), dipakai Keranjang dan Pembayaran → Hutang (Log Q-140): kolom pilihan, bukan isian teks;
 * ditekan → Pilih Pelanggan. Kolom isian = rata (tidak timbul) di Klasik. ✕ hanya di Modern; di Klasik pilihan dikosongkan
 * lewat [Tanpa nama] di sheet, supaya kolom tidak berisi dua tombol kecil (Log Q-113 b).
 *
 * Tombol tidak boleh berada di dalam tombol lain (di web = <button> di dalam <button>, HTML tidak sah; bug pemilik
 * 08/11/2026). Jadi kolom = bingkai biasa berisi tiga bagian berdampingan: [nama] (membuka daftar), [✕] (Modern), [▼]
 * (membuka daftar juga; tidak dibacakan terpisah karena sama dengan bagian nama).
 */
export function PelangganField({ customer, onPress, onClear, emptyLabel = 'Tanpa nama', error, stacked }: PelangganFieldProps) {
  const { mode, t } = useAppTheme();
  // Pembanding UAT kolom cekung (Klasik, Log Q-284)
  const surface = useFieldSurface();
  const klasik = mode === 'klasik';
  const name = customer?.name ?? emptyLabel;
  /*
   * Judul di garis tepi kolom (Modern, aturan semua kolom Modern Q-258) hanya untuk versi bertumpuk (Pembayaran → Hutang),
   * supaya seragam dengan "Bayar sebagian" di halaman yang sama (pemilik 06/12/2026, Log Q-510). Klasik tetap di atas kolom;
   * versi sebaris (Keranjang, Edit Transaksi) tetap "Pelanggan [nama ▼]"
   */
  const isBorderLabel = useBorderLabel() && !!stacked;
  const picker = (
    <View
      style={[
        styles.picker,
        stacked && styles.full,
        {
          // Bertumpuk: setinggi dan segaris tepi kolom lain di bawahnya ("Bayar sebagian"), Log Q-510
          minHeight: stacked ? size.field : size.touchMin,
          borderRadius: t.radius.field,
          borderWidth: error ? t.border.fieldFocus : t.border.field,
          borderColor: error ? colors.error : klasik || stacked ? colors.outline : colors.outlineVariant,
        },
        surface,
      ]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Pelanggan: ${name}`}
        accessibilityHint="Buka daftar pelanggan"
        onPressIn={() => pressFeedback(mode)}
        onPress={onPress}
        style={[styles.name, { paddingLeft: t.space.md, paddingVertical: t.space.xs }]}
      >
        <AppText color={customer ? 'onSurface' : error ? 'error' : 'onSurfaceVariant'}>{name}</AppText>
      </Pressable>
      {customer && onClear && !klasik && (
        <Pressable accessibilityRole="button" accessibilityLabel="Kosongkan pelanggan" onPressIn={() => pressFeedback(mode)} onPress={onClear} style={styles.clear}>
          <Icon name="close" size={22} color={colors.onSurfaceVariant} />
        </Pressable>
      )}
      <Pressable accessible={false} importantForAccessibility="no" aria-hidden onPressIn={() => pressFeedback(mode)} onPress={onPress} style={[styles.chevron, { paddingRight: t.space.md }]}>
        <Icon name="chevron-down" size={24} color={colors.onSurfaceVariant} />
      </Pressable>
    </View>
  );
  if (isBorderLabel) {
    return (
      <BorderLabeled label="Pelanggan" error={error}>
        {picker}
      </BorderLabeled>
    );
  }
  return (
    <View style={[stacked ? undefined : styles.row, { gap: stacked ? t.space.xs : t.space.sm }]}>
      <AppText variant={stacked ? 'bodyStrong' : 'body'}>Pelanggan</AppText>
      {picker}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  picker: { flex: 1, flexDirection: 'row', alignItems: 'stretch', backgroundColor: colors.surfaceContainerLowest },
  // Bertumpuk: kolom selebar wadah dengan tinggi sendiri (bukan flex 1 di dalam kolom)
  full: { flex: 0, alignSelf: 'stretch' },
  name: { flex: 1, justifyContent: 'center' },
  clear: { width: size.touchMin, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' },
  chevron: { paddingLeft: 4, justifyContent: 'center' },
});
