import { type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppButton } from './AppButton';
import { AppText } from './AppText';
import { FilterChips } from './FilterChips';
import { BottomSheet } from './Sheet';
import { useEqualButtons } from './useEqualButtons';
import { shortRange } from '@/domain/kalender';
import { parseDayKey } from '@/domain/laporan-halaman';
import type { HistoryFilter, PeriodKey } from '@/domain/riwayat';
import { useAppTheme } from '@/theme/ThemeContext';

/** Filter Riwayat Transaksi versi spesifikasi (T-12, Fitur 2 §2.8, Log Q-150): jenis pilihan, nilai bawaan, dan lembar Filter. */

export type Status = 'semua' | 'VALID' | 'DIBATALKAN';
export type Method = 'semua' | 'TUNAI' | 'QRIS' | 'HUTANG';
export type Payment = 'semua' | 'LUNAS' | 'BELUM_LUNAS';

/** Periode pilihan (L-02): Tanggal Mulai & Akhir "YYYY-MM-DD"; null = belum dipilih. */
export type Custom = HistoryFilter['custom'];

export interface SpecFilter {
  period: PeriodKey;
  custom: Custom;
  status: Status;
  method: Method;
  payment: Payment;
}
export const SPEC_DEFAULT: SpecFilter = { period: 'hari-ini', custom: null, status: 'semua', method: 'semua', payment: 'semua' };
/** Filter versi spesifikasi → filter data ("semua" = tanpa syarat). */
export const toHistoryFilter = (specFilter: SpecFilter, query: string): HistoryFilter => ({
  period: specFilter.period,
  custom: specFilter.custom,
  query,
  status: specFilter.status === 'semua' ? undefined : specFilter.status,
  method: specFilter.method === 'semua' ? undefined : specFilter.method,
  payment: specFilter.payment === 'semua' ? undefined : specFilter.payment,
});
const SPEC_PERIODS: { value: PeriodKey; label: string }[] = [
  { value: 'hari-ini', label: 'Hari Ini' },
  { value: 'minggu-ini', label: 'Minggu Ini' },
  { value: 'bulan-ini', label: 'Bulan Ini' },
];
/** Label pilihan "Pilih Sendiri" (Log Q-281): rentang yang sedang dipakai ("1–10 Nov"), atau ajakan memilih. */
export const customLabel = (customRange: Custom, fallback: string) => {
  const start = parseDayKey(customRange?.start);
  const end = parseDayKey(customRange?.end);
  return start && end ? shortRange(start, end) : fallback;
};
// Pilihan di sheet dropdown Klasik menyebut nama filternya ("Semua Status"); di chip cukup nama filternya (Q-150)
const SPEC_STATUS: { value: Status; label: string }[] = [
  { value: 'semua', label: 'Semua Status' },
  { value: 'VALID', label: 'Valid' },
  { value: 'DIBATALKAN', label: 'Dibatalkan' },
];
const SPEC_METHODS: { value: Method; label: string }[] = [
  { value: 'semua', label: 'Semua Cara Bayar' },
  { value: 'TUNAI', label: 'Tunai' },
  { value: 'QRIS', label: 'QRIS' },
  { value: 'HUTANG', label: 'Hutang' },
];
const SPEC_PAYMENTS: { value: Payment; label: string }[] = [
  { value: 'semua', label: 'Semua Pembayaran' },
  { value: 'LUNAS', label: 'Lunas' },
  { value: 'BELUM_LUNAS', label: 'Belum Lunas' },
];
// Sheet Modern: sudah ada judul kelompok, jadi cukup "Semua"
const SHEET_STATUS = SPEC_STATUS.map((status) => (status.value === 'semua' ? { ...status, label: 'Semua' } : status));
const SHEET_METHODS = SPEC_METHODS.map((method) => (method.value === 'semua' ? { ...method, label: 'Semua' } : method));
const SHEET_PAYMENTS = SPEC_PAYMENTS.map((payment) => (payment.value === 'semua' ? { ...payment, label: 'Semua' } : payment));

/**
 * Pilihan Periode versi spesifikasi: Hari Ini, Minggu Ini, Bulan Ini, [Periode aktif] (hanya bila ada periode Loyalitas
 * Aktif, Log Q-279; urutan sama dengan Laporan), Pilih Sendiri (Log Q-281). Labelnya menjadi rentang tanggal hanya saat
 * periode pilihan yang dipakai (rentang Periode aktif tidak ditulis di sana).
 */
export function specPeriodOptions(period: PeriodKey, custom: Custom, hasActive: boolean): { value: PeriodKey; label: string }[] {
  return [
    ...SPEC_PERIODS,
    ...(hasActive ? [{ value: 'periode-aktif' as const, label: 'Periode Aktif' }] : []),
    { value: 'pilih' as const, label: customLabel(period === 'pilih' ? custom : null, 'Pilih Sendiri') },
  ];
}

/** Rentang awal kalender: periode pilihan yang sedang dipakai, atau hari ini. */
export function pickInitial(customRange: Custom): { start: Date; end: Date } {
  const start = parseDayKey(customRange?.start);
  const end = parseDayKey(customRange?.end);
  return start && end ? { start, end } : { start: new Date(), end: new Date() };
}

/**
 * Sheet filter versi spesifikasi, Modern (pemilik 08/11/2026, Log Q-150): empat kelompok pilihan langsung terlihat
 * (chip, tanpa halaman pilihan kedua); [Atur Ulang] mengembalikan semua ke bawaan; [Tampilkan n transaksi] menerapkan
 * dan menyebut hasilnya lebih dulu. Menutup tanpa [Tampilkan] tidak mengubah apa pun.
 */
export function FilterSheet({
  withPeriod,
  hasActive,
  draft,
  onChange,
  onChoosePeriod,
  onPickPeriod,
  count,
  onApply,
  onClose,
}: {
  /** Klasik: Periode sudah punya tombol sendiri di atas daftar (Log Q-267 a), jadi lembar Saring tanpa Periode. */
  withPeriod: boolean;
  /** Ada periode Loyalitas Aktif → pilihan [Periode Aktif] (Log Q-279). */
  hasActive: boolean;
  draft: SpecFilter;
  onChange: (specFilter: SpecFilter) => void;
  /** Hari Ini / Minggu Ini / Bulan Ini / Periode Aktif (rentang Periode Aktif diisi halaman). */
  onChoosePeriod: (period: PeriodKey) => void;
  onPickPeriod: () => void;
  count: number;
  onApply: () => void;
  onClose: () => void;
}) {
  const { t } = useAppTheme();
  // [Atur Ulang] dan [Tampilkan n transaksi] berdampingan selalu sama tinggi, juga saat label turun 2 baris (Klasik)
  const equalButtons = useEqualButtons();
  const group = (title: string, node: ReactNode) => (
    <View style={{ gap: t.space.sm }}>
      <AppText variant="bodyStrong">{title}</AppText>
      {node}
    </View>
  );
  return (
    <BottomSheet
      visible
      title={withPeriod ? 'Filter' : 'Saring'}
      onClose={onClose}
      footer={
        <View style={[styles.row, { gap: t.space.sm }]}>
          <View style={styles.flex}>
            {/* Tanpa Periode: Atur Ulang tidak mengubah periode yang dipilih di tombol Periode */}
            <AppButton label="Atur Ulang" variant="secondary" onPress={() => onChange(withPeriod ? SPEC_DEFAULT : { ...SPEC_DEFAULT, period: draft.period, custom: draft.custom })}
              minHeight={equalButtons.minHeight}
              onLabelLayout={equalButtons.track('atur')}
            />
          </View>
          <View style={styles.wide}>
            <AppButton label={`Tampilkan ${count} transaksi`} onPress={onApply} minHeight={equalButtons.minHeight} onLabelLayout={equalButtons.track('tampilkan')} />
          </View>
        </View>
      }
    >
      <View style={{ gap: t.space.lg }}>
        {withPeriod && group(
          'Periode',
          <FilterChips<PeriodKey>
            accessibilityLabel="Periode"
            options={specPeriodOptions(draft.period, draft.custom, hasActive)}
            value={draft.period}
            onChange={(value) => (value === 'pilih' ? onPickPeriod() : onChoosePeriod(value))}
          />,
        )}
        {group(
          'Status',
          <FilterChips<Status> accessibilityLabel="Status" options={SHEET_STATUS} value={draft.status} onChange={(value) => onChange({ ...draft, status: value })} />,
        )}
        {group(
          'Cara bayar',
          <FilterChips<Method>
            accessibilityLabel="Cara bayar"
            options={SHEET_METHODS}
            value={draft.method}
            onChange={(value) => onChange({ ...draft, method: value })}
          />,
        )}
        {group(
          'Pembayaran',
          <FilterChips<Payment>
            accessibilityLabel="Pembayaran"
            options={SHEET_PAYMENTS}
            value={draft.payment}
            onChange={(value) => onChange({ ...draft, payment: value })}
          />,
        )}
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center' },
  wide: { flex: 1.6, minWidth: 0 },
});
