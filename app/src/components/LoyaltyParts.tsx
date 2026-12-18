import { StyleSheet, View } from 'react-native';

import type { CustomerMetrics } from '@/domain/loyalitas';
import { formatRupiah } from '@/domain/rupiah';
import { useAppTheme } from '@/theme/ThemeContext';
import { AppText } from './AppText';

/* Baris angka yang dipakai bersama Loyalitas Pelanggan dan Detail Pelanggan. */

/**
 * Penjelas "Keuntungan diterima" (Log Q-247 B): keuntungan dari hutang sebelum periode ini yang lunas di periode ini, dalam
 * kurung huruf kecil (pemilik 18/11/2026, Log Q-276 c). Dipakai kartu Data Pelanggan dan Detail Pelanggan.
 */
export function ProfitNotes({ row }: { row: Pick<CustomerMetrics, 'profitFromEarlier'> }) {
  return row.profitFromEarlier > 0 ? <AppText variant="caption">{`(termasuk ${formatRupiah(row.profitFromEarlier)} dari hutang sebelum periode ini)`}</AppText> : null;
}

/**
 * Sisa hutang (keadaan hari ini, Log Q-239) + baris pelengkapnya "Keuntungannya Rp… masuk setelah lunas" (pemilik
 * 27/11/2026, Log Q-374): keuntungan semua hutang yang belum lunas, juga dari periode lain. Keterikatannya dengan Sisa hutang
 * ditunjukkan tanpa ikon: akhiran "-nya" merujuk ke baris di atasnya, menjorok, dan huruf kecil abu-abu (panah ↳ simbol
 * teknis yang bisa dikira tombol oleh user awam). Dipakai kartu Data Pelanggan dan Detail Pelanggan.
 */
export function DebtLines({ debt, pendingProfit }: { debt: number; pendingProfit: number }) {
  const { t } = useAppTheme();
  if (debt <= 0) return null;
  return (
    <>
      <LoyaltyLine label="Sisa hutang" value={formatRupiah(debt)} warn />
      {pendingProfit > 0 && (
        <AppText variant="caption" num style={{ paddingLeft: t.space.md }}>
          {`Keuntungannya ${formatRupiah(pendingProfit)} masuk setelah lunas`}
        </AppText>
      )}
    </>
  );
}

/** Satu baris angka kartu Loyalitas. */
export function LoyaltyLine({ label, value, strong, warn }: { label: string; value: string; strong?: boolean; warn?: boolean }) {
  const { t } = useAppTheme();
  return (
    <View style={[styles.row, { gap: t.space.sm }]}>
      <AppText color="onSurfaceVariant" style={styles.flex}>
        {label}
      </AppText>
      <AppText variant={strong ? 'bodyStrong' : 'body'} color={warn ? 'error' : 'onSurface'} num>
        {value}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
});
