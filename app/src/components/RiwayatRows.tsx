import { router } from 'expo-router';
import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from './AppText';
import { pressFeedback } from './feedback';
import { Icon } from './Icon';
import { noBreak } from './noBreak';
import { PressOverlay } from './PressOverlay';
import { RecordRow } from './RecordRow';
import { StatusBadge, type BadgeKind } from './StatusBadge';
import { NO_CUSTOMER_LABEL } from '@/domain/pelanggan';
import { rowLabel, timeText, type HistoryRow } from '@/domain/riwayat';
import { formatRupiah } from '@/domain/rupiah';
import { raised } from '@/theme/raised';
import { useAppTheme } from '@/theme/ThemeContext';
import { colors, size } from '@/theme/tokens';

/** Baris daftar Riwayat Transaksi (T-12): versi usulan (pembanding UAT) dan versi spesifikasi. */

const BADGE: Record<string, BadgeKind> = { QRIS: 'qris', 'Hutang · Belum lunas': 'debtOpen', 'Hutang · Lunas': 'debtPaid', Dibatalkan: 'cancelled' };
const badgeOf = (row: HistoryRow): BadgeKind | null => {
  const label = rowLabel(row);
  return label ? BADGE[label] : null;
};

/** Tekan baris → Detail Transaksi (T-13). */
const openDetail = (row: HistoryRow) => router.navigate({ pathname: '/t13', params: { id: row.id } });

/** Baris versi usulan: jam + pelanggan kiri, total kanan; nomor + label kecil di bawah. Klasik timbul (bisa ditekan). */
export const ProposedRow = memo(function ProposedRow({ row }: { row: HistoryRow }) {
  const onPress = () => openDetail(row);
  const { mode, t } = useAppTheme();
  const klasik = mode === 'klasik';
  const badge = badgeOf(row);
  const cancelled = row.status === 'DIBATALKAN';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${timeText(row.createdAt)}, ${row.customerName ?? NO_CUSTOMER_LABEL}, ${formatRupiah(row.total)}${badge ? `, ${rowLabel(row)}` : ''}, ${row.number}`}
      onPressIn={() => pressFeedback(mode)}
      onPress={onPress}
      style={({ pressed }) => [
        styles.item,
        { paddingHorizontal: size.screenGutter, paddingVertical: t.space.sm, gap: 2 },
        klasik
          ? [
              {
                marginHorizontal: size.screenGutter,
                marginBottom: t.space.sm,
                paddingHorizontal: t.space.md,
                borderRadius: t.radius.card,
                borderWidth: t.border.button,
                borderColor: colors.outline,
              },
              raised('neutral', pressed, t.border.button),
            ]
          : styles.divider,
      ]}
    >
      {({ pressed }) => (
        <>
          <View style={[styles.row, { gap: t.space.sm }]}>
            <AppText variant="bodyStrong" num>
              {timeText(row.createdAt)}
            </AppText>
            {/* Nama panjang turun baris, tidak dipotong */}
            <AppText style={styles.flex}>{row.customerName ?? NO_CUSTOMER_LABEL}</AppText>
            <AppText variant="bodyStrong" num color={cancelled ? 'onSurfaceVariant' : 'onSurface'} style={cancelled ? styles.struck : undefined}>
              {noBreak(formatRupiah(row.total))}
            </AppText>
            {!klasik && <Icon name="chevron-right" size={20} color={colors.onSurfaceVariant} />}
          </View>
          {/* Label rata kanan di bawah total (pemilik 08/11/2026, Log Q-153): mata tertuju ke nama pelanggan; Modern
              memberi jarak selebar panah › supaya label sejajar dengan total */}
          <View style={[styles.row, styles.wrap, { gap: t.space.sm }]}>
            <AppText variant="caption" num color="onSurfaceVariant">
              {row.number}
            </AppText>
            {badge && (
              <View style={[styles.pushRight, !klasik && { marginRight: 20 + t.space.sm }]}>
                <StatusBadge kind={badge} />
              </View>
            )}
          </View>
          {pressed && !klasik && <PressOverlay contentColor={colors.onSurface} radius={0} />}
        </>
      )}
    </Pressable>
  );
});

/** Baris versi spesifikasi (§2.8): jam + nomor; pelanggan + total + label (komponen bersama RecordRow). */
export const SpecRow = memo(function SpecRow({ row, lastOfDay }: { row: HistoryRow; lastOfDay: boolean }) {
  const badge = badgeOf(row);
  return (
    <RecordRow
      time={timeText(row.createdAt)}
      number={row.number}
      name={row.customerName ?? NO_CUSTOMER_LABEL}
      amount={formatRupiah(row.total)}
      badge={badge}
      accessibilityLabel={`${timeText(row.createdAt)}, ${row.number}, ${row.customerName ?? NO_CUSTOMER_LABEL}, ${formatRupiah(row.total)}${badge ? `, ${rowLabel(row)}` : ''}`}
      onPress={() => openDetail(row)}
      lastOfDay={lastOfDay}
    />
  );
});

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center' },
  wrap: { flexWrap: 'wrap' },
  pushRight: { marginLeft: 'auto' },
  item: { overflow: 'hidden', backgroundColor: colors.surfaceContainerLowest },
  divider: { borderBottomWidth: size.line, borderBottomColor: colors.outlineVariant },
  struck: { textDecorationLine: 'line-through' },
});
