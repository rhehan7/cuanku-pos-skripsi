import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useAppTheme } from '@/theme/ThemeContext';
import { colors, fonts, size } from '@/theme/tokens';
import { AppText } from './AppText';
import { pressFeedback } from './feedback';
import { Icon } from './Icon';
import { PressOverlay } from './PressOverlay';

interface HintBubbleProps {
  children: ReactNode;
  /** [Mengerti]: menutup petunjuk untuk selamanya di HP ini. */
  onDismiss: () => void;
  /** Jarak ujung panah dari tepi kanan gelembung, supaya menunjuk tombol yang dimaksud. */
  arrowRight?: number;
  /** false: tanpa panah (mis. di dalam panel keypad, Q-19). */
  arrow?: boolean;
  /** 'top': gelembung di BAWAH elemen yang ditunjuk, panah ke atas (tooltip mengambang Isi Jumlah T-03). Bawaan 'bottom'. */
  arrowSide?: 'top' | 'bottom';
  /**
   * Panah ke bawah dipanjangkan sekian dp (batang + ujung segitiga), supaya gelembung bisa diletakkan di atas label kolom
   * dan tetap menunjuk tombol di baris kolom (pemilik 04/11/2026: label dan kolom tetap menyatu).
   */
  stem?: number;
}

/**
 * Tooltip / petunjuk sekali pakai K-03: gelembung gelap (`inverseSurface`) yang tampil DI ATAS elemen
 * yang ditunjuk, dengan panah ke bawah. Di atas (bukan di bawah) supaya tidak tertutup keypad yang naik
 * dari bawah layar. Selalu ada tombol berlabel [Mengerti] (bukan hanya ✕).
 */
export function HintBubble({ children, onDismiss, arrowRight = 32, arrow = true, arrowSide = 'bottom', stem = 0 }: HintBubbleProps) {
  const { mode, t } = useAppTheme();
  const klasik = mode === 'klasik';
  const radius = klasik ? 8 : 16;

  return (
    <View
      accessibilityLiveRegion="polite"
      accessibilityRole="alert"
      // Ketukan di gelembung (selain [Mengerti]) ditahan di sini, supaya tidak dianggap "menekan di luar kolom" yang
      // menutup keypad (pemilik 04/11/2026: mengetuk tooltip tidak menutup keypad)
      onStartShouldSetResponder={() => true}
      style={arrow && (arrowSide === 'top' ? styles.wrapTop : styles.wrap)}
    >
      <View style={[styles.bubble, { borderRadius: radius, paddingVertical: t.space.sm, paddingLeft: t.space.md, paddingRight: t.space.sm, gap: t.space.sm }]}>
        <Icon name="lightbulb-on-outline" size={22} color={colors.inversePrimary} style={styles.icon} />
        <AppText variant="caption" style={[styles.flex, { color: colors.inverseOnSurface }]}>
          {children}
        </AppText>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Mengerti, tutup petunjuk"
          onPressIn={() => pressFeedback(mode)}
          onPress={onDismiss}
          style={[
            styles.button,
            {
              borderRadius: t.radius.button,
              borderWidth: klasik ? t.border.button : 0,
              paddingHorizontal: t.space.md,
            },
          ]}
        >
          {({ pressed }) => (
            <>
              <AppText variant="button" style={{ color: colors.inversePrimary, fontFamily: fonts.bodyBold }}>
                Mengerti
              </AppText>
              {pressed && <PressOverlay contentColor={colors.inverseOnSurface} radius={t.radius.button} />}
            </>
          )}
        </Pressable>
      </View>
      {arrow && arrowSide === 'top' && <View style={[styles.arrow, styles.arrowTop, { right: arrowRight - 8 }]} />}
      {arrow && arrowSide === 'bottom' && stem === 0 && <View style={[styles.arrow, { right: arrowRight - 8 }]} />}
      {/* Panah panjang: batang dari tepi bawah gelembung, menembus baris label (tanpa menambah tinggi), diakhiri segitiga */}
      {arrow && arrowSide === 'bottom' && stem > 0 && (
        <>
          <View style={[styles.stem, { right: arrowRight - STEM / 2, bottom: 8 - stem, height: stem + 2 }]} />
          <View style={[styles.head, { right: arrowRight - HEAD, bottom: -stem }]} />
        </>
      )}
    </View>
  );
}

/** Lebar batang dan setengah lebar ujung segitiga panah panjang. */
const STEM = 4;
const HEAD = 8;

const styles = StyleSheet.create({
  wrap: { paddingBottom: 8 },
  wrapTop: { paddingTop: 8 },
  bubble: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.inverseSurface },
  // Panah: persegi kecil diputar 45°, menempel di bawah gelembung, menunjuk ke bawah
  arrow: {
    position: 'absolute',
    bottom: 2,
    width: 16,
    height: 16,
    backgroundColor: colors.inverseSurface,
    transform: [{ rotate: '45deg' }],
  },
  arrowTop: { bottom: undefined, top: 2 },
  stem: { position: 'absolute', width: STEM, backgroundColor: colors.inverseSurface },
  // Segitiga dari garis tepi: hanya tepi atas yang berwarna, tepi kiri-kanan transparan → ujung menunjuk ke bawah
  head: {
    position: 'absolute',
    width: 0,
    height: 0,
    borderLeftWidth: HEAD,
    borderRightWidth: HEAD,
    borderTopWidth: 10,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderTopColor: colors.inverseSurface,
  },
  icon: { alignSelf: 'flex-start', marginTop: 2 },
  flex: { flex: 1 },
  button: {
    minHeight: size.touchMin,
    justifyContent: 'center',
    borderColor: colors.inversePrimary,
    overflow: 'hidden',
  },
});
