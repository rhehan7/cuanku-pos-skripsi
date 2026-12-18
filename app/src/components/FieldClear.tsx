import { Pressable, StyleSheet } from 'react-native';

import { useAppTheme } from '@/theme/ThemeContext';
import { colors, size } from '@/theme/tokens';
import { pressFeedback } from './feedback';
import { Icon } from './Icon';
import { useUat } from './UatChoices';

/**
 * Tombol ✕ di dalam kolom jumlah/uang untuk mengosongkan isinya: pembanding UAT (pemilik 18/11/2026, Log Q-286 D, Q-120).
 * Versi sekarang: isi dikosongkan lewat [Kosongkan] di keypad saja. Tampil hanya bila pembanding ✕ dipilih, kolom berisi,
 * dan kolomnya bisa dikosongkan (`onClear`). ✕ diletakkan di atas sisi kanan kolom sebagai tombol tersendiri (bukan tombol
 * di dalam tombol kolom), jadi kolom diberi jarak kanan seluas tombol ini.
 */
export function useFieldClear(onClear: (() => void) | undefined, empty: boolean, label: string) {
  const { mode } = useAppTheme();
  const { choices } = useUat();
  const show = choices.hapus === 'silang' && !!onClear && !empty;
  return {
    /** Jarak kanan isi kolom supaya angka/satuan tidak tertutup ✕. */
    pad: show ? { paddingRight: size.touchMin } : null,
    button: show ? (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Kosongkan ${label}`}
        onPressIn={() => pressFeedback(mode)}
        onPress={onClear}
        style={({ pressed }) => [styles.clear, pressed && { opacity: 0.5 }]}
      >
        <Icon name="close-circle" size={24} color={colors.onSurfaceVariant} />
      </Pressable>
    ) : null,
  };
}

const styles = StyleSheet.create({
  // Selebar bidang tekan 48 dp, setinggi kolom, menempel di sisi kanan dalam kolom
  clear: { position: 'absolute', right: 0, top: 0, bottom: 0, width: size.touchMin, alignItems: 'center', justifyContent: 'center' },
});
