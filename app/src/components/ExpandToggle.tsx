import { useEffect, useState, type ReactNode } from 'react';
import { Animated, Easing, Pressable, StyleSheet, View, type Insets, type StyleProp, type ViewStyle } from 'react-native';

import { useAppTheme } from '@/theme/ThemeContext';
import { colors, state } from '@/theme/tokens';
import { AppButton } from './AppButton';
import { pressFeedback } from './feedback';
import { Icon } from './Icon';

/**
 * Tanda pembuka bagian yang terbuka di bawahnya (Log Q-449/Q-451): › saat tertutup, berputar halus 90° ke bawah menjadi ˅
 * saat dibuka (pemilik 02/12/2026: "perubahan icon menjadi '˅' itu kayak menandakan 'ini loh bagian/komponen tambahan yang
 * baru munculnya', jadi kayak menunjuk ke bawah"), kembali saat ditutup. Animasi di sisi Android (native driver), tidak
 * membebani JS.
 * Warna mengikuti tulisan di sampingnya (pemilik 03/12/2026, Log Q-454): tulisan hitam → abu tua seperti › baris lain di
 * aplikasi (bawaan); tulisan aksi hijau ("Tampilkan") → hijau.
 */
export function ExpandChevron({ isOpen, size = 24, color = colors.onSurfaceVariant }: { isOpen: boolean; size?: number; color?: string }) {
  const [turn] = useState(() => new Animated.Value(isOpen ? 1 : 0));
  useEffect(() => {
    Animated.timing(turn, { toValue: isOpen ? 1 : 0, duration: 200, easing: Easing.out(Easing.ease), useNativeDriver: true }).start();
  }, [isOpen, turn]);
  const rotate = turn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '90deg'] });
  return (
    <Animated.View style={{ transform: [{ rotate }] }}>
      <Icon name="chevron-right" size={size} color={color} />
    </Animated.View>
  );
}

/**
 * Baris pembuka bagian di bawahnya (daftar cadangan di HP, riwayat edit, bagian untuk pemilik). Pemilik 02/12/2026, Log Q-449:
 * - Klasik: isi baris (tulisan) rata + tombol kecil timbul berlabel ([Lihat] / [Tutup]) di kanan, sama dengan pola
 *   "Hutang sebelumnya [Lihat]": yang timbul = bisa ditekan, berlabel penuh untuk user awam (bukan ikon ˅ saja).
 * - Modern: seluruh baris bisa ditekan, › berputar menjadi ˅ saat dibuka (`ExpandChevron`).
 * `accessibilityLabel` = nama bagiannya; status dibuka/ditutup dibacakan lewat `expanded` / label tombol.
 */
export function ExpandToggle({
  isOpen,
  onToggle,
  accessibilityLabel,
  openLabel = 'Tutup',
  closedLabel = 'Lihat',
  style,
  hitSlop,
  chevronSize,
  chevronColor,
  children,
}: {
  isOpen: boolean;
  onToggle: () => void;
  accessibilityLabel: string;
  openLabel?: string;
  closedLabel?: string;
  style?: StyleProp<ViewStyle>;
  hitSlop?: Insets;
  chevronSize?: number;
  chevronColor?: string;
  children: ReactNode;
}) {
  const { mode, t } = useAppTheme();
  if (mode === 'klasik') {
    const label = isOpen ? openLabel : closedLabel;
    return (
      <View style={[styles.row, { gap: t.space.sm }, style]}>
        {children}
        <AppButton label={label} accessibilityLabel={`${accessibilityLabel}. ${label}`} variant="secondary" compact onPress={onToggle} />
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ expanded: isOpen }}
      accessibilityLabel={accessibilityLabel}
      onPressIn={() => pressFeedback(mode)}
      onPress={onToggle}
      hitSlop={hitSlop}
      style={({ pressed }) => [styles.row, { gap: t.space.xs }, style, pressed && { opacity: state.linkPressed }]}
    >
      {children}
      <ExpandChevron isOpen={isOpen} size={chevronSize} color={chevronColor} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
});
