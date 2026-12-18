import { StyleSheet, Switch, View } from 'react-native';

import { useAppTheme } from '@/theme/ThemeContext';
import { colors } from '@/theme/tokens';
import { AppText } from './AppText';
import { pressFeedback } from './feedback';

interface SettingSwitchProps {
  /** Nama pengaturan (tebal). Tanpa nama: judul bagian di atasnya sudah menamai sakelar ini (`accessibilityLabel` wajib). */
  label?: string;
  /** Tanpa `label`: keterangan tampil sebagai teks biasa (ukuran isi), bukan teks kecil. */
  description?: string;
  accessibilityLabel?: string;
  value: boolean;
  onChange: (value: boolean) => void;
}

/**
 * Pengaturan dengan dua keadaan (sakelar); di Klasik ditulis "Aktif"/"Mati" di samping sakelar. Dipakai Pengaturan Toko
 * dan halaman Backup & Restore (Backup otomatis tanpa nama ganda di bawah judul kartu, Log Q-404/Q-406).
 */
export function SettingSwitch({ label, description, accessibilityLabel, value, onChange }: SettingSwitchProps) {
  const { mode, t } = useAppTheme();
  return (
    <View style={[styles.row, { gap: t.space.md }]}>
      {/* Tanpa nama & keterangan (sakelar di samping judul kartu, Log Q-467): hanya Aktif/Mati + sakelar */}
      {label || description ? (
        <View style={[styles.flex, { gap: 2 }]}>
          {label ? <AppText variant="bodyStrong">{label}</AppText> : null}
          {description ? <AppText variant={label ? 'caption' : 'body'}>{description}</AppText> : null}
        </View>
      ) : null}
      {mode === 'klasik' && <AppText variant="bodyStrong">{value ? 'Aktif' : 'Mati'}</AppText>}
      <Switch
        accessibilityLabel={accessibilityLabel ?? label}
        value={value}
        onValueChange={(nextValue) => {
          pressFeedback(mode);
          onChange(nextValue);
        }}
        trackColor={{ true: colors.primary, false: colors.outline }}
        thumbColor={colors.surfaceContainerLowest}
        style={styles.switch}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center' },
  switch: { transform: [{ scale: 1.2 }] },
});
