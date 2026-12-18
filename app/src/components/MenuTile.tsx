import { Pressable, StyleSheet, View, type ViewStyle } from 'react-native';

import { useAppTheme } from '@/theme/ThemeContext';
import { raised } from '@/theme/raised';
import { colors, fonts, lineRatio } from '@/theme/tokens';
import { AppText } from './AppText';
import { pressFeedback } from './feedback';
import { Icon, type IconName } from './Icon';
import { PressOverlay } from './PressOverlay';

/** primary = aksi utama Dashboard; a/b/c = warna pastel di Modern (Klasik: putih netral). */
export type TileTone = 'primary' | 'a' | 'b' | 'c';

const MODERN: Record<TileTone, { bg: string; fg: string; icon: string; sub: string }> = {
  primary: { bg: colors.primary, fg: colors.onPrimary, icon: colors.primary, sub: colors.onPrimary },
  a: { bg: colors.primaryContainer, fg: colors.onPrimaryContainer, icon: colors.primary, sub: colors.onPrimaryContainer },
  b: { bg: colors.tertiaryContainer, fg: colors.onTertiaryContainer, icon: colors.tertiary, sub: colors.onTertiaryContainer },
  c: { bg: colors.surfaceAccent, fg: colors.onSurface, icon: colors.primary, sub: colors.onSurfaceVariant },
};

interface MenuTileProps {
  icon: IconName;
  label: string;
  /** Keterangan di bawah label, misalnya "Total". */
  sub?: string;
  /**
   * Nominal uang sesudah `sub` (mis. "Rp412.000"). Sebaris dengan `sub` bila muat; bila tidak, turun ke baris sendiri, dan
   * bila baris penuh pun tidak muat (huruf HP besar di layar kecil), hurufnya dikecilkan. Tidak pernah terpatah di tengah
   * angka: "Rp30.8 / 39.000" (uji 05/12/2026 Klasik 360×640 huruf 1,3, Log Q-484).
   */
  subAmount?: string;
  /** Keterangan berwarna peringatan + tebal (mis. "Belum pernah dicadangkan", Log Q-90 d); teksnya sendiri tetap menjelaskan. */
  subWarning?: boolean;
  tone?: TileTone;
  onPress?: () => void;
  style?: ViewStyle;
}

/** Tile menu Dashboard K-01h: selalu berlabel. Klasik (v2): putih bergaris, ikon 40. Modern: pastel, ikon dalam kotak putih. */
export function MenuTile({ icon, label, sub, subAmount, subWarning, tone = 'a', onPress, style }: MenuTileProps) {
  const { mode, t } = useAppTheme();
  const klasik = mode === 'klasik';
  const primary = tone === 'primary';

  const look = klasik
    ? {
        bg: primary ? colors.primary : colors.surfaceContainerLowest,
        fg: primary ? colors.onPrimary : colors.onSurface,
        icon: primary ? colors.onPrimary : colors.primary,
        sub: primary ? colors.onPrimary : colors.onSurfaceVariant,
      }
    : MODERN[tone];

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[label, [sub, subAmount].filter(Boolean).join(' ')].filter(Boolean).join(', ')}
      onPressIn={() => pressFeedback(mode)}
      onPress={onPress}
      style={({ pressed }) => [
        styles.tile,
        {
          minHeight: t.tileMin,
          padding: t.space.md,
          gap: t.space.sm,
          borderRadius: t.radius.tile,
          backgroundColor: look.bg,
          // Klasik: garis tepi jelas + timbul seperti tombol fisik (claymorphism). Modern: tanpa garis, bayangan
          // lembut saja supaya tile pastel tidak menyatu dengan latar (revisi pemilik U-01 v3)
          borderWidth: klasik ? 2 : 0,
          borderColor: primary ? colors.primary : colors.outline,
        },
        klasik ? raised(primary ? 'primary' : 'neutral', pressed, 2) : styles.modernShadow,
        style,
      ]}
    >
      {({ pressed }) => (
        <>
          {klasik ? (
            <Icon name={icon} size={40} color={look.icon} />
          ) : (
            <View style={styles.iconWrap}>
              <Icon name={icon} size={28} color={look.icon} />
            </View>
          )}
          <View>
            {/* Label bisa 2 baris (mis. "Rencana Belanja"): jarak baris dari token, tetap di atas tinggi asli font */}
            <AppText variant="bodyStrong" style={{ color: look.fg, lineHeight: Math.round(t.text.body * lineRatio.tile) }}>
              {label}
            </AppText>
            {sub && subAmount ? (
              // Baris yang bisa membungkus: "Total" lalu nominal; nominal satu baris saja (mengecil bila perlu, bukan terpatah)
              <View style={[styles.subWrap, { columnGap: t.space.xs }]}>
                <AppText variant="caption" num style={{ color: look.sub }}>
                  {sub}
                </AppText>
                <AppText variant="caption" num numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={[styles.shrink, { color: look.sub }]}>
                  {subAmount}
                </AppText>
              </View>
            ) : sub ? (
              <AppText variant="caption" num style={subWarning ? styles.subWarning : { color: look.sub }}>
                {sub}
              </AppText>
            ) : null}
          </View>
          {pressed && <PressOverlay contentColor={look.fg} radius={t.radius.tile} />}
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  subWarning: { color: colors.warning, fontFamily: fonts.bodySemiBold },
  tile: { justifyContent: 'space-between', overflow: 'hidden' },
  subWrap: { flexDirection: 'row', flexWrap: 'wrap' },
  shrink: { flexShrink: 1 },
  modernShadow: { boxShadow: '0 2px 10px 0 rgba(0,0,0,0.14)' },
  iconWrap: {
    width: 48,
    height: 48,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceContainerLowest,
  },
});
