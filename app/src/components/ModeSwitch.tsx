import { useAppTheme } from '@/theme/ThemeContext';
import type { UiMode } from '@/theme/tokens';
import { Segmented } from './Segmented';
import { resetAllOnceHints } from './useOnceHint';

/**
 * Pilihan mode tampilan untuk pratinjau; nanti di Pengaturan Toko → Tampilan (U-02).
 * Ganti mode = dianggap membuka aplikasi pertama kali: petunjuk "sekali saja" (tooltip Modern) muncul lagi
 * (pemilik 04/11/2026). Data lain tidak diatur ulang.
 */
export function ModeSwitch({ dense }: { dense?: boolean } = {}) {
  const { mode, setMode } = useAppTheme();
  return (
    <Segmented<UiMode>
      dense={dense}
      accessibilityLabel="Mode tampilan"
      value={mode}
      onChange={(next) => {
        if (next !== mode) resetAllOnceHints();
        setMode(next);
      }}
      options={[
        { value: 'klasik', label: 'Klasik' },
        { value: 'modern', label: 'Modern' },
      ]}
    />
  );
}
