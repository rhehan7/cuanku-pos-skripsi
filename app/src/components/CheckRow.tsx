import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { raised } from '@/theme/raised';
import { useAppTheme } from '@/theme/ThemeContext';
import { colors, fonts, size } from '@/theme/tokens';
import { AppText } from './AppText';
import { LIST_PRESS_DELAY, pressFeedback } from './feedback';
import { useCloseKeypad } from './keypadClose';
import { Icon, type IconName } from './Icon';
import { PressOverlay } from './PressOverlay';
import { useToast } from './Toast';

export type CheckState = 'unchecked' | 'checked' | 'mixed';

interface CheckRowProps {
  title: string;
  /** Teks keterangan, atau isi sendiri (mis. baris stok merah "⊗ Habis · Min 20 pcs", Log Q-267 b). */
  subtitle?: ReactNode;
  state: CheckState;
  /** null = tidak bisa dicentang (mis. Sudah ada di Rencana): baris rata, tanpa aksi. */
  onToggle: (() => void) | null;
  /** Di bawah keterangan, mis. label "Sudah ada di Rencana". */
  trailing?: ReactNode;
  /** Kalimat lengkap untuk pembaca layar. */
  accessibilityLabel: string;
  /**
   * Alasan tidak bisa dicentang: ditekan → dijelaskan lewat pesan ("jangan pernah diam", C.5), tanpa getar karena bukan
   * aksi. Tidak ditulis di bawah baris (sama dengan tombol nonaktif di Isi Jumlah, Log Q-89).
   */
  disabledReason?: string;
}

const ICON: Record<CheckState, IconName> = { unchecked: 'checkbox-blank-outline', checked: 'checkbox-marked', mixed: 'minus-box' };

/**
 * Baris centang (P-03a): satu baris penuh yang bisa ditekan untuk mencentang (target sentuh lebar, bukan kotak kecil).
 * Bahasa visual sama dengan daftar pilihan K-03c: Klasik baris belum dicentang timbul, yang dicentang tampak tertekan
 * dengan garis `primary` tebal (seperti saklar); Modern dicentang berlatar `secondaryContainer`. Tidak bisa dicentang:
 * rata, kotak bergaris miring abu-abu.
 */
export function CheckRow({ title, subtitle, state, onToggle, trailing, accessibilityLabel, disabledReason }: CheckRowProps) {
  const closeKeypad = useCloseKeypad();
  const toast = useToast();
  const { mode, t } = useAppTheme();
  const klasik = mode === 'klasik';
  const isChecked = state !== 'unchecked';
  const disabled = !onToggle;
  const borderWidth = isChecked && !disabled ? t.border.fieldFocus : t.border.field;

  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: state === 'mixed' ? 'mixed' : isChecked, disabled }}
      aria-checked={state === 'mixed' ? 'mixed' : isChecked}
      accessibilityLabel={accessibilityLabel}
      disabled={disabled && !disabledReason}
      onPressIn={disabled ? undefined : () => pressFeedback(mode)}
      // Jeda: jari yang mulai menggulir daftar tidak membuat HP bergetar (Log Q-290)
      unstable_pressDelay={LIST_PRESS_DELAY}
      onPress={() => {
        closeKeypad();
        if (onToggle) onToggle();
        else if (disabledReason) toast.show(disabledReason, 'info');
      }}
      style={({ pressed }) => [
        styles.row,
        {
          gap: t.space.md,
          paddingVertical: t.space.sm,
          paddingHorizontal: t.space.md - (borderWidth - t.border.field),
          borderRadius: t.radius.field,
          borderWidth,
          borderColor: isChecked && !disabled ? colors.primary : disabled ? colors.outlineVariant : colors.outline,
          backgroundColor: disabled ? colors.surfaceContainerLow : isChecked && !klasik ? colors.secondaryContainer : colors.surfaceContainerLowest,
        },
        // Klasik: belum dicentang timbul (bisa ditekan), dicentang tampak tertekan; tidak bisa dicentang tetap rata
        klasik && !disabled && raised('neutral', pressed || isChecked),
      ]}
    >
      {({ pressed }) => (
        <>
          <Icon
            name={disabled ? 'checkbox-blank-off-outline' : ICON[state]}
            size={28}
            color={disabled ? colors.outline : isChecked ? colors.primary : colors.onSurfaceVariant}
          />
          <View style={styles.text}>
            <AppText variant="bodyStrong" style={{ fontFamily: isChecked && !disabled ? fonts.bodyBold : fonts.bodySemiBold }}>
              {title}
            </AppText>
            {typeof subtitle === 'string' ? (
              <AppText variant="caption" num color="onSurface">
                {subtitle}
              </AppText>
            ) : (
              subtitle ?? null
            )}
            {/* Label di bawah keterangan, bukan di kanan: label panjang tidak menghimpit nama produk di layar sempit */}
            {trailing ? <View style={styles.badge}>{trailing}</View> : null}
          </View>
          {pressed && !disabled && <PressOverlay contentColor={colors.onSurface} radius={t.radius.field} />}
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: size.field, flexDirection: 'row', alignItems: 'center', overflow: 'hidden' },
  text: { flex: 1, minWidth: 0, gap: 2 },
  // Beberapa label (mis. Habis + Sudah ada di Rencana) berdampingan, turun baris bila tidak muat
  badge: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 2 },
});
