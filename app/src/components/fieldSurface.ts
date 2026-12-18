import type { ViewStyle } from 'react-native';

import { sunken } from '@/theme/raised';
import { useAppTheme } from '@/theme/ThemeContext';
import { useUat } from './UatChoices';

/**
 * Permukaan kolom isian Klasik untuk pembanding UAT (pemilik 18/11/2026, Log Q-284): `cekung` = kolom tampak masuk ke dalam
 * (kebalikan tombol timbul: "yang timbul = bisa ditekan, yang cekung = tempat mengisi"); `rata` = versi sekarang. Dipilih di
 * halaman Pembanding UAT, berlaku untuk semua kolom isian. Modern dan kolom terkunci tetap rata.
 */
export function useFieldSurface(locked = false): ViewStyle | null {
  const { mode } = useAppTheme();
  const { choices } = useUat();
  return mode === 'klasik' && choices.kolom === 'cekung' && !locked ? sunken() : null;
}
