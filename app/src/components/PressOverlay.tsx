import { StyleSheet, View } from 'react-native';

import { useAppTheme } from '@/theme/ThemeContext';
import { colors } from '@/theme/tokens';

/**
 * Lapisan efek ditekan (K-01a). Modern: 12% warna konten (MD3).
 * Klasik: digelapkan 20% (scrim), lebih jelas bagi user awam.
 */
export function PressOverlay({ contentColor, radius }: { contentColor: string; radius: number }) {
  const { mode, t } = useAppTheme();
  return (
    <View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        {
          borderRadius: radius,
          backgroundColor: mode === 'klasik' ? colors.scrim : contentColor,
          opacity: t.pressedOpacity,
        },
      ]}
    />
  );
}
