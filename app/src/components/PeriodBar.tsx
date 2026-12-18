import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { dayKey, periodCaption, periodLine, REPORT_PERIODS, type ReportPeriod } from '@/domain/laporan-halaman';
import { useAppTheme } from '@/theme/ThemeContext';
import { ActionButton } from './ActionButton';
import { AppText } from './AppText';
import { DropdownLine } from './DropdownLine';
import { FilterChips } from './FilterChips';
import { PilihPeriodeSheet } from './PilihPeriodeSheet';
import { Segmented } from './Segmented';
import type { ActiveLoyaltyRange } from './useActiveLoyaltyPeriod';

/** Periode di alamat halaman (`p`, `dari`, `sampai`): disimpan di sana supaya Kembali tetap di periode yang sama. */
export type PeriodParams = { p?: string; dari?: string; sampai?: string };

/**
 * Pilihan periode Laporan dan halaman rinciannya (§3.2; pemilik 11/11/2026, Log Q-199):
 * - Klasik: chip berlabel (semua pilihan terlihat jelas, besar).
 * - Modern: satu bilah segmen [Hari | Minggu | Bulan] + tombol kalender di sampingnya (pemilik 17/11/2026, Log Q-269;
 *   menggantikan dua bilah Q-259). Kalender membuka lembar Pilih Periode yang juga berisi [Periode aktif]; tombolnya
 *   berlatar hijau muda saat periode pilihan / periode aktif dipakai. Kembali ke Hari ini cukup menekan [Hari].
 * Di bawahnya selalu tertulis rentang tanggal yang dihitung. Memilih periode memanggil `onChange` dengan parameter alamat.
 * `line` (halaman rincian, kedua mode; Log Q-267 d, Q-298): satu baris polos "📅 Hari ini · 17 November 2026 ▼" (DropdownLine) yang
 * membuka lembar berisi semua pilihan + kalender; periode biasanya sudah dipilih di Laporan, jadi bilah lengkap hanya
 * memakan tempat.
 * `active`: periode Loyalitas Aktif → pilihan tambahan [Periode aktif] (pemilik 17/11/2026, Log Q-236); null → tidak ada.
 */
export function PeriodBar({
  period,
  custom,
  active,
  from,
  to,
  onChange,
  line,
}: {
  line?: boolean;
  period: ReportPeriod;
  custom: { start: Date; end: Date } | null;
  active: ActiveLoyaltyRange | null;
  from: Date;
  to: Date;
  onChange: (periodParams: PeriodParams) => void;
}) {
  const { mode, t } = useAppTheme();
  const [picking, setPicking] = useState(false);
  const choose = (reportPeriod: ReportPeriod) => onChange({ p: reportPeriod, dari: undefined, sampai: undefined });
  const preset = (reportPeriod: ReportPeriod) => (reportPeriod === 'pilih' ? setPicking(true) : choose(reportPeriod));
  // [Periode aktif] sebelum [Pilih periode], hanya bila ada periode Loyalitas Aktif
  const presets: { value: ReportPeriod; label: string }[] = active
    ? [...REPORT_PERIODS.slice(0, 3), { value: 'periode-aktif', label: 'Periode aktif' }, REPORT_PERIODS[3]]
    : [...REPORT_PERIODS];

  // Pilihan cepat di dalam lembar kalender: baris rincian = semua pilihan; Laporan Modern = [Periode aktif] saja
  const quick = line ? presets.filter((preset) => preset.value !== 'pilih') : mode !== 'klasik' && active ? presets.filter((preset) => preset.value === 'periode-aktif') : [];
  const caption = period === 'periode-aktif' && active ? `${active.name}. ${periodCaption(from, to)}` : periodCaption(from, to);
  const sheet = picking && (
    <PilihPeriodeSheet
      initial={custom ?? { start: from, end: new Date(to.getFullYear(), to.getMonth(), to.getDate() - 1) }}
      presets={
        quick.length
          ? {
              options: quick,
              value: period,
              onPick: (picked) => {
                setPicking(false);
                choose(picked as ReportPeriod);
              },
            }
          : undefined
      }
      onCancel={() => setPicking(false)}
      onApply={(range) => {
        setPicking(false);
        onChange({ p: 'pilih', dari: dayKey(range.start), sampai: dayKey(range.end) });
      }}
    />
  );

  if (line) {
    return (
      <>
        {/* Baris polos tanpa bingkai (pemilik 19/11/2026, Log Q-298). Label "Ubah periode" tetap (dipakai uji); pembaca layar
            juga mendengar kalimat periode lengkap (mis. nama periode aktif) lewat petunjuknya */}
        <DropdownLine
          icon="calendar-month-outline"
          text={periodLine(period, from, to)}
          accessibilityLabel="Ubah periode"
          accessibilityHint={`Periode sekarang: ${caption}`}
          onPress={() => setPicking(true)}
        />
        {sheet}
      </>
    );
  }

  return (
    <View style={{ gap: t.space.sm }}>
      {mode === 'klasik' ? (
        <FilterChips<ReportPeriod> accessibilityLabel="Periode" options={presets} value={period} onChange={preset} />
      ) : (
        // Satu bilah [Hari | Minggu | Bulan] + tombol kalender (pemilik 17/11/2026, Log Q-269). Baris memakai alignItems
        // stretch: tombol kalender setinggi bilah segmen (dulu ikon kalender lebih pendek dari bilah, Log Q-259)
        <View style={[styles.stretch, { gap: t.space.sm }]}>
          <View style={styles.flex}>
            <Segmented<ReportPeriod>
              accessibilityLabel="Periode"
              // Label pendek supaya muat sebaris di HP 360 (keterangan tanggal di bawahnya menjelaskan rentangnya); pembaca
              // layar tetap membaca "Hari ini", "Minggu ini", "Bulan ini"
              options={REPORT_PERIODS.filter((period) => period.value !== 'pilih').map((period) => ({ value: period.value, label: period.label.replace(' ini', ''), a11y: period.label }))}
              value={period}
              onChange={preset}
            />
          </View>
          {/* Berlatar hijau muda (seperti segmen terpilih) saat periode pilihan / periode aktif yang dipakai */}
          <ActionButton
            icon="calendar-month-outline"
            label="Pilih periode"
            accessibilityLabel={active ? 'Periode aktif atau pilih tanggal lewat kalender' : 'Pilih tanggal lewat kalender'}
            outlined
            selected={period === 'pilih' || period === 'periode-aktif'}
            onPress={() => setPicking(true)}
          />
        </View>
      )}
      {/* Periode aktif: namanya ditulis dulu supaya jelas periode mana yang dipakai */}
      <AppText color="onSurfaceVariant" accessibilityLiveRegion="polite">
        {caption}
      </AppText>
      {sheet}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  stretch: { flexDirection: 'row', alignItems: 'stretch' },
});
