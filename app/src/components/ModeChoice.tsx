import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from './AppText';
import { defaultVibration, pressFeedback, setVibrationLevel } from './feedback';
import { Icon } from './Icon';
import { PressOverlay } from './PressOverlay';
import { raised } from '@/theme/raised';
import { useAppTheme } from '@/theme/ThemeContext';
import { colors, type UiMode } from '@/theme/tokens';

/**
 * Pilihan Tampilan Klasik/Modern dengan pratinjau kecil (spesifikasi D, B.4). Gambar pratinjau sengaja tidak
 * mengikuti mode yang sedang dipakai, supaya kedua gaya bisa dibandingkan.
 */
export function ModeChoice({ onChanged }: { onChanged: (pickedMode: UiMode) => void }) {
  const { mode, setMode, t } = useAppTheme();
  // Tanpa "(bawaan)": Klasik sudah tercentang saat aplikasi pertama dipakai, tanda centang cukup (pemilik 02/11/2026)
  const options: { value: UiMode; label: string; description: string }[] = [
    { value: 'klasik', label: 'Klasik', description: 'Tulisan lebih besar, tombol timbul berlabel. Untuk yang jarang memakai HP.' },
    { value: 'modern', label: 'Modern', description: 'Lebih ringan dan lega, ikon umum tanpa tulisan.' },
  ];
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel="Tampilan" style={[styles.modes, { gap: t.space.md }]}>
      {options.map((option) => {
        const selected = mode === option.value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected }}
            aria-checked={selected}
            accessibilityLabel={`${option.label}. ${option.description}`}
            onPressIn={() => pressFeedback(mode)}
            onPress={() => {
              if (selected) return;
              // Ganti tampilan = getar saat menekan kembali ke bawaan tampilan barunya (Klasik Kuat, Modern Mati; pemilik
              // 21/11/2026, Log Q-361); pengaturan lain tetap seperti yang tersimpan
              setVibrationLevel(defaultVibration(option.value));
              setMode(option.value);
              onChanged(option.value);
            }}
            style={({ pressed }) => [
              styles.modeCard,
              {
                borderRadius: t.radius.card,
                borderWidth: selected ? t.border.fieldFocus : t.border.field,
                borderColor: selected ? colors.primary : colors.outline,
                padding: t.space.md,
                gap: t.space.sm,
                backgroundColor: selected && mode === 'modern' ? colors.secondaryContainer : colors.surfaceContainerLowest,
              },
              mode === 'klasik' && raised('neutral', pressed || selected),
            ]}
          >
            {({ pressed }) => (
              <>
                <ModeThumb kind={option.value} />
                <View style={[styles.row, { gap: t.space.xs }]}>
                  <Icon name={selected ? 'check-circle' : 'circle-outline'} size={24} color={selected ? colors.primary : colors.outline} />
                  <AppText variant="bodyStrong" style={styles.flex}>
                    {option.label}
                  </AppText>
                </View>
                <AppText variant="caption">{option.description}</AppText>
                {pressed && <PressOverlay contentColor={colors.onSurface} radius={t.radius.card} />}
              </>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

/** Gambar kecil gaya tiap mode: Klasik = tombol putih bergaris dan timbul; Modern = kartu pastel bersudut bulat. */
function ModeThumb({ kind }: { kind: UiMode }) {
  const klasik = kind === 'klasik';
  return (
    <View style={styles.thumb}>
      <View
        style={
          klasik
            ? [styles.thumbTile, { borderRadius: 8, borderWidth: 2, borderColor: colors.outline, backgroundColor: colors.surfaceContainerLowest }, raised('neutral', false)]
            : [styles.thumbTile, { borderRadius: 16, backgroundColor: colors.primaryContainer, boxShadow: '0 2px 8px 0 rgba(0,0,0,0.14)' }]
        }
      >
        <Icon name="cash-register" size={klasik ? 26 : 20} color={colors.primary} />
        <AppText style={{ fontSize: klasik ? 15 : 12, fontWeight: '700', color: klasik ? colors.onSurface : colors.onPrimaryContainer }}>Kasir</AppText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center' },
  modes: { flexDirection: 'row', flexWrap: 'wrap' },
  modeCard: { flexGrow: 1, flexBasis: 150, overflow: 'hidden' },
  thumb: { height: 72, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.surfaceContainerLow, borderRadius: 8 },
  thumbTile: { width: 72, height: 52, alignItems: 'center', justifyContent: 'center', gap: 2 },
});
