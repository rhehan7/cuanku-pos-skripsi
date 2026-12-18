import { Pressable, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { raised } from '@/theme/raised';
import { useAppTheme } from '@/theme/ThemeContext';
import { colors, size } from '@/theme/tokens';
import { AppText } from './AppText';
import { pressFeedback } from './feedback';
import { Icon, type IconName } from './Icon';
import { useGutter, useIsShortScreen } from './layout';
import { PressOverlay } from './PressOverlay';

/** Tinggi FAB + jarak bawah: ruang kosong di akhir daftar supaya item terakhir tidak tertutup FAB. */
export const FAB_SPACE = size.buttonPrimary + 32;

interface FabProps {
  icon: IconName;
  /** Klasik: selalu tertulis. Modern: hanya untuk pembaca layar (ikon umum, B.4). */
  label: string;
  onPress: () => void;
  /** Tinggi bar yang menempel di bawah layar (mis. bar keranjang T-01): FAB melayang tepat di atasnya. */
  bottomOffset?: number;
  /**
   * Modern: FAB lebar (MD3 extended FAB) = ikon + label di sampingnya, untuk ikon yang belum tentu dikenali user awam
   * (mis. Scan barcode, aturan Q-21b). Bentuknya sama dengan Klasik tetapi tanpa timbul (pemilik 04/11/2026: tulisan
   * kecil di bawah ikon di dalam lingkaran tampak janggal dan terlalu kecil untuk dibaca).
   */
  extended?: boolean;
}

/**
 * Tombol aksi mengambang (FAB) di kanan bawah, di atas isi halaman. Klasik: lebar, ikon + label, timbul `primary`
 * (yang timbul = bisa ditekan). Modern: bulat, ikon saja, bayangan lembut; atau lebar berlabel (`extended`).
 */
export function Fab({ icon, label, onPress, bottomOffset = 0, extended }: FabProps) {
  const { mode, t } = useAppTheme();
  const klasik = mode === 'klasik';
  const wide = klasik || !!extended;
  const insets = useSafeAreaInsets();
  const gutter = useGutter();
  // Layar pendek: label di bawah ikon supaya tombol tidak melebar menutupi kartu produk (pemilik 05/12/2026, Log Q-481)
  const isShort = useIsShortScreen();
  const isStacked = wide && isShort;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPressIn={() => pressFeedback(mode)}
      onPress={onPress}
      style={({ pressed }) => [
        styles.fab,
        // Bar di bawah sudah memuat area navigasi HP (insets.bottom), jadi bila ada bar cukup tingginya + jarak
        { right: gutter, bottom: (bottomOffset ? bottomOffset : insets.bottom) + t.space.md, height: size.buttonPrimary },
        isStacked && styles.stacked,
        klasik
          ? [
              // Resep timbul sama dengan tile Catat Transaksi dan tombol utama: garis tepi 2 sewarna isi + sisi bawah
              // timbul → sisi bawah hijau tua 4 dp (tanpa garis tepi hanya 2 dp, tampak samar)
              { borderRadius: t.radius.button, borderWidth: t.border.button, borderColor: colors.primary, paddingHorizontal: isStacked ? t.space.md : t.space.lg, gap: isStacked ? 0 : t.space.sm },
              raised('primary', pressed, t.border.button),
            ]
          : [
              styles.modern,
              wide
                ? { borderRadius: t.radius.button, paddingHorizontal: isStacked ? t.space.md : t.space.lg, gap: isStacked ? 0 : t.space.sm }
                : { borderRadius: 999, width: size.buttonPrimary },
            ],
      ]}
    >
      {({ pressed }) => (
        <>
          <Icon name={icon} size={isStacked ? 24 : wide ? 26 : 28} color={colors.onPrimary} />
          {wide && (
            <AppText variant="button" style={[{ color: colors.onPrimary }, isStacked && styles.stackedLabel]}>
              {label}
            </AppText>
          )}
          {pressed && <PressOverlay contentColor={colors.onPrimary} radius={wide ? t.radius.button : 999} />}
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fab: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
    overflow: 'hidden',
  },
  modern: { boxShadow: '0 3px 8px 0 rgba(0,0,0,0.24)' },
  // Layar pendek: ikon di atas label (tinggi tombol tetap)
  stacked: { flexDirection: 'column' },
  stackedLabel: { fontSize: 14, lineHeight: 17 },
});
