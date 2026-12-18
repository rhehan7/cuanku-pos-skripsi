import { Pressable, StyleSheet, View } from 'react-native';

import { raised } from '@/theme/raised';
import { useAppTheme } from '@/theme/ThemeContext';
import { colors, size } from '@/theme/tokens';
import { AppText } from './AppText';
import { pressFeedback } from './feedback';
import { Icon } from './Icon';
import { PressOverlay } from './PressOverlay';

/**
 * Baris daftar: nama + keterangan kecil; bisa ditekan (Klasik timbul, B.4), › menandakan ada pilihan. Dipakai Kelola
 * Kategori dan Kelola Pelanggan.
 */
export function NameRow({ name, detail, onPress }: { name: string; detail: string; onPress: () => void }) {
  const { mode, t } = useAppTheme();
  const klasik = mode === 'klasik';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${detail}`}
      onPressIn={() => pressFeedback(mode)}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        { borderRadius: t.radius.card, borderWidth: t.border.card, elevation: t.elevation.card, padding: t.space.md, gap: t.space.sm },
        klasik && raised('neutral', pressed),
      ]}
    >
      {({ pressed }) => (
        <>
          <View style={[styles.flex, { gap: 2 }]}>
            <AppText variant="bodyStrong">{name}</AppText>
            <AppText variant="caption" num>
              {detail}
            </AppText>
          </View>
          {/* Klasik: baris sudah timbul (= bisa ditekan), jadi tanpa › (sama dengan Hutang & Riwayat, Log Q-449) */}
          {!klasik && <Icon name="chevron-right" size={24} color={colors.onSurfaceVariant} />}
          {pressed && <PressOverlay contentColor={colors.onSurface} radius={t.radius.card} />}
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: size.listItemMin, backgroundColor: colors.surfaceContainerLowest, borderColor: colors.outline, overflow: 'hidden' },
});
