import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/AppText';
import { pressFeedback } from '@/components/feedback';
import { Icon, type IconName } from '@/components/Icon';
import { useIsShortScreen } from '@/components/layout';
import { useAppTheme } from '@/theme/ThemeContext';
import { colors, size } from '@/theme/tokens';

/**
 * Tombol saring / urutkan Modern di samping kolom cari, setinggi kolomnya (Riwayat Transaksi Log Q-150; Loyalitas Log
 * Q-248). `count` > 0 = ada pilihan yang bukan bawaan: bingkai hijau + angka kecil di sudut. Klasik memakai dropdown
 * berlabel (aturan label penuh Klasik), bukan tombol ini.
 */
export function FilterButton({ count, onPress, accessibilityLabel, icon = 'tune' }: { count: number; onPress: () => void; accessibilityLabel: string; icon?: IconName }) {
  const { mode, t } = useAppTheme();
  // Layar pendek: setinggi kolom cari yang juga diringkas (48 dp), ikon lebih kecil (Log Q-481)
  const isShort = useIsShortScreen();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPressIn={() => pressFeedback(mode)}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        isShort && styles.buttonShort,
        {
          borderRadius: t.radius.field,
          borderWidth: count ? t.border.fieldFocus : t.border.field,
          borderColor: count ? colors.primary : colors.outlineVariant,
          backgroundColor: count ? colors.primarySoft : colors.surfaceContainerLowest,
        },
        pressed && { opacity: 0.7 },
      ]}
    >
      <Icon name={icon} size={isShort ? 20 : 24} color={count ? colors.primary : colors.onSurfaceVariant} />
      {count > 0 && (
        <View style={styles.badge}>
          <AppText variant="caption" num style={{ color: colors.onPrimary }}>
            {count}
          </AppText>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { width: size.field, height: size.field, alignItems: 'center', justifyContent: 'center' },
  buttonShort: { width: size.touchMin, height: size.touchMin },
  badge: {
    position: 'absolute',
    top: -6,
    right: -6,
    minWidth: 22,
    height: 22,
    paddingHorizontal: 4,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
  },
});
