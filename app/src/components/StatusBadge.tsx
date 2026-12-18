import { StyleSheet, View } from 'react-native';

import { useAppTheme } from '@/theme/ThemeContext';
import { colors, fonts } from '@/theme/tokens';
import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';

export type BadgeKind = 'available' | 'low' | 'out' | 'qris' | 'debtOpen' | 'debtPaid' | 'paidOff' | 'cancelled' | 'inPlan' | 'shopping' | 'boughtPending' | 'orderOpen';

const BADGES: Record<BadgeKind, { label: string; icon: IconName; bg: string; fg: string }> = {
  available: { label: 'Tersedia', icon: 'check-circle', bg: colors.successContainer, fg: colors.success },
  low: { label: 'Menipis', icon: 'alert', bg: colors.warningContainer, fg: colors.warning },
  out: { label: 'Habis', icon: 'close-circle', bg: colors.errorContainer, fg: colors.error },
  qris: { label: 'QRIS', icon: 'qrcode', bg: colors.secondaryContainer, fg: colors.onSecondaryContainer },
  debtOpen: { label: 'Hutang · Belum lunas', icon: 'clock-outline', bg: colors.warningContainer, fg: colors.warning },
  debtPaid: { label: 'Hutang · Lunas', icon: 'check', bg: colors.successContainer, fg: colors.success },
  // Daftar Pembayaran: pembayaran yang melunasi hutang, di samping nomor transaksi (pemilik 17/11/2026, Log Q-228)
  paidOff: { label: 'Lunas', icon: 'check', bg: colors.successContainer, fg: colors.success },
  cancelled: { label: 'Dibatalkan', icon: 'cancel', bg: colors.errorContainer, fg: colors.error },
  // P-03: produk sudah ada di Rencana Belanja aktif (anti-duplikasi)
  // Nota Pesanan (pratinjau Log Q-285): pesanan lewat WhatsApp yang belum dibayar
  orderOpen: { label: 'Pesanan · Belum dibayar', icon: 'clock-outline', bg: colors.warningContainer, fg: colors.warning },
  inPlan: { label: 'Sudah ada di Rencana', icon: 'clipboard-check-outline', bg: colors.secondaryContainer, fg: colors.onSecondaryContainer },
  // Tempat produk di alur belanja (Log Q-305), warna sama dengan "Sudah ada di Rencana": keterangan, bukan peringatan
  shopping: { label: 'Sedang dibelanjakan', icon: 'cart-outline', bg: colors.secondaryContainer, fg: colors.onSecondaryContainer },
  boughtPending: { label: 'Sudah dibeli, belum masuk stok', icon: 'cart-check', bg: colors.secondaryContainer, fg: colors.onSecondaryContainer },
};

/** Tulisan badge, mis. untuk label pembaca layar baris yang memuat badge. */
export const badgeLabel = (kind: BadgeKind): string => BADGES[kind].label;

/** Badge status & label K-01f: selalu ikon + teks + warna. Klasik bergaris tipis, Modern bulat penuh. */
export function StatusBadge({ kind }: { kind: BadgeKind }) {
  const { mode, t } = useAppTheme();
  const b = BADGES[kind];
  return (
    <View
      style={[
        styles.badge,
        {
          backgroundColor: b.bg,
          borderRadius: t.radius.badge,
          borderWidth: mode === 'klasik' ? 1 : 0,
          borderColor: b.fg,
          paddingHorizontal: t.space.sm,
        },
      ]}
    >
      <Icon name={b.icon} size={Math.round(t.text.caption * 1.05)} color={b.fg} />
      <AppText variant="caption" style={{ color: b.fg, fontFamily: fonts.bodyBold }} numberOfLines={1}>
        {b.label}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 4, paddingVertical: 2 },
});
