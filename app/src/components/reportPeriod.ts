import { dayKey, parseDayKey, REPORT_PERIODS, reportRange, type ReportPeriod } from '@/domain/laporan-halaman';
import type { PeriodParams } from './PeriodBar';
import type { ActiveLoyaltyRange } from './useActiveLoyaltyPeriod';

/* Periode Laporan di alamat halaman: dipakai Laporan, Rincian Laporan, dan Daftar Pembayaran. */

/**
 * Periode dari alamat halaman; tidak sah → Hari ini (bawaan, Q-194 j). `active` = periode Loyalitas Aktif
 * (`useActiveLoyaltyPeriod`); "Periode aktif" tanpa periode Aktif (mis. sudah selesai) → Hari ini.
 */
export function periodFromParams(params: PeriodParams, active: ActiveLoyaltyRange | null, now = new Date()) {
  const known = REPORT_PERIODS.some((period) => period.value === params.p) || params.p === 'periode-aktif';
  const period: ReportPeriod = known ? (params.p as ReportPeriod) : 'hari-ini';
  const start = parseDayKey(params.dari);
  const end = parseDayKey(params.sampai);
  const custom = start && end && end >= start ? { start, end } : null;
  const effective: ReportPeriod = (period === 'pilih' && !custom) || (period === 'periode-aktif' && !active) ? 'hari-ini' : period;
  return { period: effective, custom, ...reportRange(effective, now, custom, active) };
}

/**
 * Periode untuk Riwayat Transaksi dari Laporan / rinciannya (§3.3). "Periode aktif" dikirim apa adanya (Riwayat juga punya
 * pilihan itu sejak 18/11/2026, Log Q-279) beserta tanggalnya: bila di Riwayat periode itu sudah tidak Aktif, tanggalnya
 * dipakai sebagai periode pilihan (Log Q-236).
 */
export function historyPeriodParams(params: PeriodParams, from: Date, to: Date): { periode: string; dari: string; sampai: string } {
  if (params.p !== 'periode-aktif') return { periode: params.p ?? 'hari-ini', dari: params.dari ?? '', sampai: params.sampai ?? '' };
  return { periode: 'periode-aktif', dari: dayKey(from), sampai: dayKey(new Date(to.getFullYear(), to.getMonth(), to.getDate() - 1)) };
}

/** Parameter alamat dari periode yang sedang dipakai (dibawa ke halaman rincian dan Riwayat). */
export const paramsOf = (period: ReportPeriod, custom: { start: Date; end: Date } | null): PeriodParams => ({
  p: period,
  dari: custom ? dayKey(custom.start) : undefined,
  sampai: custom ? dayKey(custom.end) : undefined,
});

/** Bulan pendek untuk baris Penjualan per Hari ("10 Nov"). */
const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
export const shortDay = (key: string) => {
  const date = parseDayKey(key);
  return date ? `${date.getDate()} ${BULAN[date.getMonth()]}` : key;
};
