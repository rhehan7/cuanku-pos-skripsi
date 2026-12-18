import { Pressable, StyleSheet, View } from 'react-native';

import { useAppTheme } from '@/theme/ThemeContext';
import { colors, size } from '@/theme/tokens';
import { AppText } from './AppText';
import { LIST_PRESS_DELAY, pressFeedback } from './feedback';
import { Icon } from './Icon';
import { noBreak } from './noBreak';
import { PressOverlay } from './PressOverlay';
import { StatusBadge, type BadgeKind } from './StatusBadge';

interface ListRowProps {
  /** Baris atas kiri, misalnya "09 Okt · 17:42". */
  meta: string;
  /** Baris atas kanan, misalnya nomor transaksi. */
  metaRight?: string;
  title: string;
  /** Sudah diformat, misalnya "Rp57.500". */
  amount: string;
  labels?: BadgeKind[];
  /** Dibatalkan: nominal redup. */
  muted?: boolean;
  /** Garis pemisah di atas baris (semua kecuali baris pertama). */
  divider?: boolean;
  onPress?: () => void;
}

/** Item daftar K-01g: tinggi min 72, nominal Bold rata kanan, › menandakan bisa ditekan. */
export function ListRow({ meta, metaRight, title, amount, labels, muted, divider, onPress }: ListRowProps) {
  const { mode, t } = useAppTheme();
  const klasik = mode === 'klasik';

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={amount ? `${title}, ${amount}` : title}
      onPressIn={() => pressFeedback(mode)}
      // Jeda: jari yang mulai menggulir daftar tidak membuat HP bergetar (Log Q-290)
      unstable_pressDelay={LIST_PRESS_DELAY}
      onPress={onPress}
      style={[styles.row, { paddingVertical: t.space.sm, paddingLeft: size.screenGutter, paddingRight: t.space.sm, gap: t.space.sm }]}
    >
      {({ pressed }) => (
        <>
          {/* Klasik: pemisah selebar layar; Modern: menjorok 16 di dalam kartu */}
          {divider && <View style={[styles.divider, klasik ? styles.dividerFull : styles.dividerInset]} />}
          <View style={[styles.flex, { gap: 2 }]}>
            {/* Huruf besar di layar sempit: nomor transaksi turun ke baris berikutnya, tidak dipatah */}
            <View style={[styles.line, styles.wrap]}>
              <AppText variant="caption" num style={styles.shrink}>{meta}</AppText>
              {metaRight ? <AppText variant="caption" num style={styles.noShrink}>{noBreak(metaRight)}</AppText> : null}
            </View>
            <View style={styles.line}>
              {/* Nama tidak pernah dipotong: turun baris sebanyak yang perlu (user awam perlu nama lengkap, Log Q-80 a) */}
              <AppText variant="bodyStrong" style={styles.flex}>{title}</AppText>
              <AppText variant="bodyStrong" num rupiah color={muted ? 'onSurfaceVariant' : 'onSurface'} style={styles.noShrink}>{amount}</AppText>
            </View>
            {labels?.length ? (
              <View style={[styles.labels, { gap: t.space.xs }]}>
                {labels.map((label) => <StatusBadge key={label} kind={label} />)}
              </View>
            ) : null}
          </View>
          <Icon name="chevron-right" size={24} color={colors.onSurfaceVariant} />
          {pressed && <PressOverlay contentColor={colors.onSurface} radius={0} />}
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: size.listItemMin, flexDirection: 'row', alignItems: 'center' },
  flex: { flex: 1, minWidth: 0 },
  line: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 },
  wrap: { flexWrap: 'wrap', columnGap: 8, rowGap: 0 },
  shrink: { flexShrink: 1 },
  noShrink: { flexShrink: 0 },
  labels: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 2 },
  divider: { position: 'absolute', top: 0, height: size.line, backgroundColor: colors.outlineVariant },
  dividerFull: { left: 0, right: 0 },
  dividerInset: { left: size.screenGutter, right: size.screenGutter },
});
