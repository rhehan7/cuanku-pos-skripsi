import { Pressable, StyleSheet, View, type TextStyle } from 'react-native';

import { useAppTheme } from '@/theme/ThemeContext';
import { raised } from '@/theme/raised';
import { colors, fonts, size, state } from '@/theme/tokens';
import { AppText } from './AppText';
import { LIST_PRESS_DELAY, pressFeedback } from './feedback';
import { useCloseKeypad } from './keypadClose';
import { Icon, type IconName } from './Icon';
import { PressOverlay } from './PressOverlay';
import { badgeLabel, StatusBadge, type BadgeKind } from './StatusBadge';

interface ChoiceListProps<T extends string> {
  /** `labelStyle`/`descriptionStyle`: mis. pilihan ditulis dalam ukurannya sendiri (Ukuran huruf). */
  /** `disabled`: alasan pilihan belum bisa dipilih (rata, redup, gembok; alasannya dijelaskan saat ditekan lewat `onDisabledPress`). */
  /** `badge`: badge status di bawah keterangan, mis. Menipis / Habis di daftar Pilih Produk. */
  /** `action`: tombol ikon di ujung kanan baris, terpisah dari memilih, mis. ✏ ubah periode (Log Q-320). */
  options: {
    value: T;
    label: string;
    description?: string;
    disabled?: string;
    badge?: BadgeKind;
    labelStyle?: TextStyle;
    descriptionStyle?: TextStyle;
    action?: { icon: IconName; accessibilityLabel: string; onPress: () => void };
  }[];
  value: T;
  onChange: (value: T) => void;
  accessibilityLabel: string;
  /** Pilihan nonaktif ditekan: pemanggil menjelaskan alasannya ("jangan pernah diam"). */
  onDisabledPress?: (value: T, reason: string) => void;
}

/**
 * Daftar pilihan tunggal bersusun (K-03 v5b): untuk 3+ pilihan atau label panjang, yang tidak muat sebagai
 * tombol segmen sejajar di layar 360 dp (label terpotong/patah). Setiap pilihan satu baris penuh, dengan
 * keterangan singkat — lebih mudah dibaca user awam. Terpilih: garis `primary` tebal + ikon centang bulat.
 */
export function ChoiceList<T extends string>({ options, value, onChange, accessibilityLabel, onDisabledPress }: ChoiceListProps<T>) {
  const { mode, t } = useAppTheme();
  const klasik = mode === 'klasik';
  const closeKeypad = useCloseKeypad();

  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={accessibilityLabel} style={{ gap: t.space.sm }}>
      {options.map((option) => {
        const selected = option.value === value;
        const off = !!option.disabled;
        const borderWidth = selected ? t.border.fieldFocus : t.border.field;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected, disabled: off }}
            aria-checked={selected}
            aria-disabled={off}
            accessibilityLabel={`${option.label}${option.description ? `. ${option.description}` : ''}${option.badge ? `. ${badgeLabel(option.badge)}` : ''}${option.disabled ? `. Terkunci: ${option.disabled}` : ''}`}
            onPressIn={off ? undefined : () => pressFeedback(mode)}
            // Jeda: jari yang mulai menggulir daftar tidak membuat HP bergetar (Log Q-290)
            unstable_pressDelay={LIST_PRESS_DELAY}
            // Nonaktif tetap bisa ditekan untuk menjelaskan alasannya, tanpa getar (bukan aksi)
            onPress={() => {
              closeKeypad();
              if (option.disabled) onDisabledPress?.(option.value, option.disabled);
              else onChange(option.value);
            }}
            style={({ pressed }) => [
              styles.row,
              {
                gap: t.space.md,
                paddingVertical: t.space.sm,
                paddingHorizontal: t.space.md - (borderWidth - t.border.field),
                borderRadius: t.radius.field,
                borderWidth,
                borderColor: selected ? colors.primary : colors.outline,
                backgroundColor: off ? colors.surfaceContainer : selected && !klasik ? colors.secondaryContainer : colors.surfaceContainerLowest,
              },
              // Klasik: pilihan lain timbul (bisa ditekan), yang terpilih tampak tertekan masuk (claymorphism); nonaktif rata
              klasik && !off && raised('neutral', pressed || selected),
            ]}
          >
            {({ pressed }) => (
              <>
                {/* Gembok pada pilihan nonaktif di kedua mode (pemilik 03/11/2026) */}
                <Icon
                  name={off ? 'lock-outline' : selected ? 'check-circle' : 'circle-outline'}
                  size={26}
                  color={off ? colors.onSurfaceVariant : selected ? colors.primary : colors.outline}
                />
                <View style={styles.text}>
                  <AppText
                    variant="bodyStrong"
                    color={off ? 'onSurfaceVariant' : undefined}
                    style={[{ fontFamily: selected ? fonts.bodyBold : fonts.bodySemiBold }, option.labelStyle]}
                  >
                    {option.label}
                  </AppText>
                  {option.description ? (
                    <AppText variant="caption" style={option.descriptionStyle}>
                      {option.description}
                    </AppText>
                  ) : null}
                  {option.badge ? <StatusBadge kind={option.badge} /> : null}
                </View>
                {/* Aksi ikon terpisah (Log Q-320): sasaran sentuh sendiri 48 dp di ujung kanan, menekannya tidak memilih baris;
                    memudar saat ditekan (bukan latar), ikon saja sesuai permintaan pemilik */}
                {option.action ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={option.action.accessibilityLabel}
                    onPressIn={() => pressFeedback(mode)}
                    onPress={option.action.onPress}
                    style={({ pressed: actionPressed }) => [styles.action, { marginRight: -t.space.sm }, actionPressed && { opacity: state.linkPressed }]}
                  >
                    <Icon name={option.action.icon} size={22} color={colors.primary} />
                  </Pressable>
                ) : null}
                {pressed && !off && <PressOverlay contentColor={colors.onSurface} radius={t.radius.field} />}
              </>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: size.field, flexDirection: 'row', alignItems: 'center', overflow: 'hidden' },
  text: { flex: 1, minWidth: 0, gap: 2 },
  action: { width: size.touchMin, height: size.touchMin, alignItems: 'center', justifyContent: 'center' },
});
