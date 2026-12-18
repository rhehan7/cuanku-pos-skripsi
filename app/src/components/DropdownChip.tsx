import { useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';

import { raised } from '@/theme/raised';
import { useAppTheme } from '@/theme/ThemeContext';
import { colors, fonts, size } from '@/theme/tokens';
import { AppText } from './AppText';
import { ChoiceList } from './ChoiceList';
import { pressFeedback } from './feedback';
import { Icon } from './Icon';
import { noBreak } from './noBreak';
import { BottomSheet } from './Sheet';

interface DropdownChipProps<T extends string> {
  /** Nama filter untuk judul sheet dan pembaca layar, mis. "Cara bayar". */
  label: string;
  options: { value: T; label: string }[];
  value: T;
  /** Nilai bawaan; pilihan lain ditandai (bingkai hijau tebal) supaya filter yang sedang aktif mudah terlihat. */
  defaultValue: T;
  /** Tulisan chip selama nilainya masih bawaan, mis. "Status" (lebih pendek dari "Semua Status"); bawaan: label pilihannya. */
  defaultLabel?: string;
  /** Mengisi lebar yang tersedia (mis. 2 kolom selebar layar), panah ▼ di ujung kanan; bawaan selebar tulisannya. */
  fill?: boolean;
  onChange: (value: T) => void;
}

/**
 * Dropdown ringkas berbentuk chip (Riwayat Transaksi versi spesifikasi, Klasik; pemilik 08/11/2026, Log Q-150): selebar
 * tulisannya ("Semua Status ▼"), ditekan → daftar pilihan di bottom sheet, memilih langsung menerapkan dan menutup.
 * Beberapa chip berdampingan dan turun baris bila tidak muat (bukan digulir ke samping: user awam bisa tidak tahu ada
 * pilihan yang tersembunyi di luar layar). Klasik timbul (bisa ditekan).
 */
export function DropdownChip<T extends string>({ label, options, value, defaultValue, defaultLabel, fill, onChange }: DropdownChipProps<T>) {
  const [open, setOpen] = useState(false);
  const current = options.find((option) => option.value === value)?.label ?? '';
  const active = value !== defaultValue;
  return (
    <>
      <DropdownButton
        text={active || !defaultLabel ? current : defaultLabel}
        accessibilityLabel={`${label}: ${current}`}
        accessibilityHint={`Buka pilihan ${label.toLowerCase()}`}
        active={active}
        fill={fill}
        onPress={() => setOpen(true)}
      />
      {open && (
        <BottomSheet visible title={`Pilih ${label.toLowerCase()}`} onClose={() => setOpen(false)}>
          <ChoiceList<T>
            accessibilityLabel={label}
            options={options}
            value={value}
            onChange={(picked) => {
              setOpen(false);
              onChange(picked);
            }}
          />
        </BottomSheet>
      )}
    </>
  );
}

/**
 * Tampilan tombol chip ▼ (dipakai DropdownChip dan tombol yang membuka lembar sendiri, mis. [Saring ▼] Riwayat Transaksi
 * Klasik, Log Q-267 a). `active` = ada pilihan yang bukan bawaan: bingkai hijau tebal + tulisan hijau.
 */
export function DropdownButton({
  text,
  accessibilityLabel,
  accessibilityHint,
  active,
  fill,
  onPress,
}: {
  text: string;
  accessibilityLabel: string;
  accessibilityHint?: string;
  active: boolean;
  fill?: boolean;
  onPress: () => void;
}) {
  const { mode, t } = useAppTheme();
  const klasik = mode === 'klasik';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      onPressIn={() => pressFeedback(mode)}
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        fill && styles.fill,
        {
          gap: t.space.xs,
          paddingLeft: t.space.md,
          paddingRight: t.space.sm,
          borderRadius: klasik ? t.radius.button : 999,
          borderWidth: active ? t.border.fieldFocus : t.border.button,
          borderColor: active ? colors.primary : klasik ? colors.outline : colors.outlineVariant,
          backgroundColor: active ? colors.primarySoft : colors.surfaceContainerLowest,
        },
        klasik && raised('neutral', pressed, t.border.button),
      ]}
    >
      <AppText variant="button" style={[fill && styles.fillText, { color: active ? colors.primary : colors.onSurface, fontFamily: active ? fonts.bodyBold : fonts.bodySemiBold }]}>
        {noBreak(text)}
      </AppText>
      <Icon name="chevron-down" size={22} color={active ? colors.primary : colors.onSurfaceVariant} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: { flexDirection: 'row', alignItems: 'center', minHeight: size.touchMin },
  fill: { flex: 1, minWidth: 0 },
  fillText: { flex: 1 },
});
