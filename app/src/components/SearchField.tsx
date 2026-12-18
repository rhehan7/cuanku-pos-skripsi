import { useState, type ComponentRef, type Ref } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { raised } from '@/theme/raised';
import { useAppTheme } from '@/theme/ThemeContext';
import { colors, fonts, size } from '@/theme/tokens';
import { AppText } from './AppText';
import { pressFeedback } from './feedback';
import { Icon } from './Icon';
import { useFieldSurface } from './fieldSurface';
import { noFocusRing, useIsShortScreen } from './layout';
import { PressOverlay } from './PressOverlay';

interface SearchFieldProps {
  value: string;
  onChangeText: (text: string) => void;
  /** Ajakan, mis. "Cari nama atau barcode" (bukan contoh isian, jadi tanpa "Contoh:"). */
  placeholder: string;
  /** Nama kolom untuk pembaca layar. */
  accessibilityLabel: string;
  /** Untuk mengaktifkan kolom dari luar, mis. setelah [Cari Manual] di Scan (T-02). */
  inputRef?: Ref<ComponentRef<typeof TextInput>>;
}

/**
 * Kolom cari (P-01a, K-01d + K-01b): bingkai seperti kolom isian, ikon kaca pembesar di kiri, keyboard bawaan (teks
 * bebas: nama atau barcode). Saat ada ketikan muncul tombol kosongkan: Klasik [✕ Hapus] berbingkai dan timbul di
 * LUAR kolom, setinggi kolom (di dalam kolom terlalu mepet: kolom 56, tombol minimal 48); Modern ✕ saja di dalam
 * kolom (ikon umum, B.4).
 */
export function SearchField({ value, onChangeText, placeholder, accessibilityLabel, inputRef }: SearchFieldProps) {
  const { mode, t, fontLimit } = useAppTheme();
  // Layar pendek: kolom cari 48 dp (ukuran sentuh minimum), bukan 56, supaya daftar di bawahnya lebih banyak terlihat
  // (pemilik 05/12/2026, Log Q-481)
  const isShort = useIsShortScreen();
  // Pembanding UAT kolom cekung (Klasik, Log Q-284)
  const surface = useFieldSurface();
  const klasik = mode === 'klasik';
  const [focused, setFocused] = useState(false);
  const borderWidth = focused ? t.border.fieldFocus : t.border.field;
  const filled = value !== '';
  const clear = () => onChangeText('');

  return (
    <View style={[styles.row, { gap: t.space.sm }]}>
      <View
        style={[
          styles.box,
          isShort && styles.short,
          {
            // Lebar garis berubah saat aktif: jarak dalam dikurangi supaya isi tidak bergeser
            paddingLeft: t.space.md - (borderWidth - t.border.field),
            paddingRight: (klasik || !filled ? t.space.md : t.space.xs) - (borderWidth - t.border.field),
            borderRadius: t.radius.field,
            borderWidth,
            borderColor: focused ? colors.primary : colors.outline,
            gap: t.space.sm,
          },
          surface,
        ]}
      >
        <Icon name="magnify" size={24} color={colors.onSurfaceVariant} />
        <TextInput
          ref={inputRef}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={colors.outline}
          accessibilityLabel={accessibilityLabel}
          autoCorrect={false}
          autoCapitalize="none"
          returnKeyType="search"
          maxFontSizeMultiplier={fontLimit.text}
          // Mengetuk kolom cari = membuka keyboard: bergetar (Log Q-290)
          onPressIn={() => pressFeedback(mode)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          style={[styles.input, { fontFamily: fonts.body, fontSize: t.text.body, color: colors.onSurface }, noFocusRing]}
        />
        {filled && !klasik && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Hapus ketikan pencarian"
            onPressIn={() => pressFeedback(mode)}
            onPress={clear}
            style={styles.clearModern}
          >
            {({ pressed }) => (
              <>
                <Icon name="close" size={24} color={colors.onSurface} />
                {pressed && <PressOverlay contentColor={colors.onSurface} radius={999} />}
              </>
            )}
          </Pressable>
        )}
      </View>
      {filled && klasik && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Hapus ketikan pencarian"
          onPressIn={() => pressFeedback(mode)}
          onPress={clear}
          style={({ pressed }) => [
            styles.clearKlasik,
            isShort && styles.short,
            { borderRadius: t.radius.button, borderWidth: t.border.button, paddingHorizontal: t.space.md, gap: t.space.xs },
            raised('neutral', pressed),
          ]}
        >
          {({ pressed }) => (
            <>
              <Icon name="close" size={22} color={colors.onSurface} />
              <AppText variant="bodyStrong">Hapus</AppText>
              {pressed && <PressOverlay contentColor={colors.onSurface} radius={t.radius.button} />}
            </>
          )}
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'stretch' },
  box: { flex: 1, minWidth: 0, minHeight: size.field, flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surfaceContainerLowest },
  input: { flex: 1, minWidth: 0, paddingVertical: 0, minHeight: 44 },
  short: { minHeight: size.touchMin },
  clearModern: { width: size.touchMin, height: size.touchMin, borderRadius: 999, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  clearKlasik: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: size.field,
    borderColor: colors.outline,
    backgroundColor: colors.surfaceContainerLowest,
    overflow: 'hidden',
  },
});
