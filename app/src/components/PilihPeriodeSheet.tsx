import { useRef, useState, type ComponentRef } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { earliestDataYear } from '@/db/laporan-data';
import { dayState, isFuture, monthGrid, monthTitle, NAMA_BULAN_PENDEK, NAMA_HARI_PENDEK, sameDay, tapDay, type DayRange } from '@/domain/kalender';
import { formatTanggalPanjang } from '@/domain/tanggal';
import { useAppTheme } from '@/theme/ThemeContext';
import { colors, size } from '@/theme/tokens';
import { ActionButton } from './ActionButton';
import { AppButton } from './AppButton';
import { AppText } from './AppText';
import { FilterChips } from './FilterChips';
import { pressFeedback } from './feedback';
import { BottomSheet } from './Sheet';
import { useToast } from './Toast';
import { useEqualButtons } from './useEqualButtons';

/**
 * L-02 Pilih Periode (Fitur 3 §3.2): kalender satu bulan dengan dua ketukan (Tanggal Mulai lalu Tanggal Akhir), bukan
 * dua kolom tanggal yang diketik (usulan AI, Log Q-197): user awam tidak perlu mengetik format DD/MM/YYYY, dan tanggal
 * yang tidak ada / setelah hari ini tidak mungkin terpilih. Keterangan di bawah kalender selalu menuliskan rentang yang
 * akan dipakai dengan nama hari dan bulan lengkap. Pesan (mis. tanggal setelah hari ini) berupa toast yang
 * tampil di atas lembar (Log Q-200).
 */
export function PilihPeriodeSheet({
  initial,
  onCancel,
  onApply,
  single,
  allowFuture,
  sheetTitle,
  presets,
}: {
  initial: { start: Date; end: Date };
  onCancel: () => void;
  onApply: (range: { start: Date; end: Date }) => void;
  /** Satu tanggal saja (Tanggal di Catat Pengeluaran/Pemasukan, L-07): satu ketukan memilih. */
  single?: boolean;
  /**
   * Tanggal setelah hari ini boleh dipilih (mis. Tanggal Selesai periode Loyalitas, Fitur 5 §5.4); daftar tahun sampai 2 tahun
   * ke depan. Bawaan tidak boleh: Laporan dan catatan kas hanya untuk hari yang sudah lewat.
   */
  allowFuture?: boolean;
  /** Judul lembar; bawaan "Pilih Tanggal" / "Pilih Periode". */
  sheetTitle?: string;
  /**
   * Pilihan cepat di atas kalender (pemilik 17/11/2026, Log Q-269 / Q-267 d), mis. [Periode aktif] di Laporan Modern atau
   * [Hari ini] [Minggu ini] [Bulan ini] di halaman rincian: satu ketukan langsung memakai periode itu (pemanggil menutup lembar).
   */
  presets?: { options: { value: string; label: string }[]; value: string; onPick: (value: string) => void };
}) {
  const { mode, t } = useAppTheme();
  // [Batal] dan [Terapkan] berdampingan selalu sama tinggi (aturan semua pasangan tombol lebar, useEqualButtons)
  const equalButtons = useEqualButtons();
  const now = new Date();
  // Pesan tombol yang ditolak: toast mengambang di atas lembar (ToastHost di dalam lembar), tidak terpotong di HP kecil
  // dan tidak menggeser isi kalender (pemilik 11/11/2026, Log Q-200; sebelumnya kotak pesan di dalam lembar)
  const toast = useToast();
  const say = (text: string) => toast.show(text, 'info');
  // Tahun yang punya data (tahun data pertama … tahun ini), dibaca sekali saat lembar dibuka
  const [years] = useState(() => {
    const first = earliestDataYear(now);
    const last = now.getFullYear() + (allowFuture ? 2 : 0);
    return Array.from({ length: last - first + 1 }, (_, i) => first + i);
  });
  const [range, setRange] = useState<DayRange>(initial);
  const [month, setMonth] = useState({
    year: initial.end.getFullYear(),
    month: initial.end.getMonth(),
  });
  const weeks = monthGrid(month.year, month.month);
  const atThisMonth = month.year === now.getFullYear() && month.month === now.getMonth();
  const title = monthTitle(month.year, month.month);
  // Bulan setelah bulan ini belum ada datanya: dijelaskan, bukan diam
  const next = () => (atThisMonth && !allowFuture ? say('Bulan depan belum ada datanya.') : shift(1));
  // Tampilan pilih bulan & tahun (menekan judul bulan): melompat jauh tanpa menekan ‹ › berkali-kali (pemilik 11/11/2026)
  const [pickingMonth, setPickingMonth] = useState(false);
  const [year, setYear] = useState(month.year);
  const shift = (steps: number) => {
    setMonth(({ year, month: shownMonth }) => ({
      year: new Date(year, shownMonth + steps, 1).getFullYear(),
      month: new Date(year, shownMonth + steps, 1).getMonth(),
    }));
  };

  const summary = single
    ? formatTanggalPanjang(range.start)
    : range.end
      ? sameDay(range.start, range.end)
        ? formatTanggalPanjang(range.start)
        : `${formatTanggalPanjang(range.start)} sampai ${formatTanggalPanjang(range.end)}`
      : `Mulai ${formatTanggalPanjang(range.start)}. Tekan tanggal akhir, atau tanggal yang sama untuk satu hari.`;

  return (
    <BottomSheet
      visible
      title={sheetTitle ?? (single ? 'Pilih Tanggal' : 'Pilih Periode')}
      onClose={onCancel}
      footer={
        <View style={[styles.row, { gap: t.space.sm }]}>
          <View style={styles.flex}>
            <AppButton label="Batal" variant="secondary" onPress={onCancel} minHeight={equalButtons.minHeight} onLabelLayout={equalButtons.track('batal')} />
          </View>
          <View style={styles.flex}>
            <AppButton
              label="Terapkan"
              minHeight={equalButtons.minHeight}
              onLabelLayout={equalButtons.track('terapkan')}
              disabled={!range.end}
              disabledReason="Tekan tanggal akhir dulu."
              reasonBelow={false}
              onPress={() => range.end && onApply({ start: range.start, end: range.end })}
            />
          </View>
        </View>
      }
    >
      <View style={{ gap: t.space.sm }}>
        {presets && (
          <View style={{ gap: t.space.sm, paddingBottom: t.space.xs }}>
            <FilterChips<string> accessibilityLabel="Pilihan periode" options={presets.options} value={presets.value} onChange={presets.onPick} />
            {/* Tebal & ukuran isi (pemilik 19/11/2026, Log Q-316): user bingung melihat kalender karena tidak memperhatikan baris ini */}
            <AppText variant="bodyStrong">Atau pilih tanggal mulai dan akhir di kalender:</AppText>
          </View>
        )}
        {/* Modern: ‹ judul › sebaris (ikon familiar); Klasik: judul, lalu dua tombol berlabel di bawahnya (muat di HP 360) */}
        {pickingMonth ? (
          <MonthYearPicker
            year={year}
            years={years}
            selected={month}
            now={now}
            allowFuture={allowFuture}
            onYear={setYear}
            say={say}
            onPick={(pickedMonth) => {
              setMonth({ year, month: pickedMonth });
              setPickingMonth(false);
            }}
          />
        ) : mode === 'klasik' ? (
          <>
            <MonthTitle title={title} onPress={() => (setYear(month.year), setPickingMonth(true))} />
            <View style={[styles.row, styles.between2]}>
              <ActionButton icon="chevron-left" label="Bulan lalu" onPress={() => shift(-1)} />
              <ActionButton icon="chevron-right" label="Bulan depan" onPress={next} />
            </View>
          </>
        ) : (
          <View style={[styles.row, { gap: t.space.sm }]}>
            <ActionButton icon="chevron-left" label="Bulan lalu" onPress={() => shift(-1)} />
            <View style={[styles.flex, styles.centerItems]}>
              <MonthTitle title={title} onPress={() => (setYear(month.year), setPickingMonth(true))} />
            </View>
            <ActionButton icon="chevron-right" label="Bulan depan" onPress={next} />
          </View>
        )}
        {!pickingMonth && (
          <>
            <View style={styles.row}>
              {NAMA_HARI_PENDEK.map((dayName) => (
                <AppText key={dayName} variant="caption" style={[styles.flex, styles.center]}>
                  {dayName}
                </AppText>
              ))}
            </View>
            {weeks.map((week, i) => (
              <View key={i} style={styles.row}>
                {week.map((day, j) => {
                  if (!day) return <View key={j} style={styles.cell} />;
                  const state = dayState(range, day);
                  const ends = state === 'start' || state === 'end' || state === 'single';
                  const future = !allowFuture && isFuture(day, now);
                  const today = sameDay(day, now);
                  // Pita yang terpotong di awal/akhir baris minggu disambung sampai tepi layar dengan ujung siku (tidak
                  // membulat), supaya terbaca bersambung dengan pita baris sebelumnya/berikutnya (pemilik 21/11/2026, Log Q-349)
                  const atRowStart = j === 0;
                  const atRowEnd = j === week.length - 1;
                  const corner = t.radius.button;
                  return (
                    <Pressable
                      key={j}
                      accessibilityRole="button"
                      accessibilityLabel={`${formatTanggalPanjang(day)}${today ? ', hari ini' : ''}${future ? ', belum bisa dipilih' : ''}`}
                      accessibilityState={{
                        selected: !!state,
                        disabled: future,
                      }}
                      onPressIn={future ? undefined : () => pressFeedback(mode)}
                      onPress={() =>
                        future ? say('Tanggal setelah hari ini belum bisa dipilih.') : setRange((current) => (single ? { start: day, end: day } : tapDay(current, day)))
                      }
                      style={[
                        styles.cell,
                        // Pita rentang (pemilik 21/11/2026, Log Q-349): tanggal di antara mulai & akhir berwarna muda tanpa celah
                        state === 'between' && styles.between,
                      ]}
                    >
                      {/* Sambungan pita ke tepi layar (selebar jarak tepi lembar) untuk tanggal di antara yang ada di ujung baris */}
                      {state === 'between' && atRowStart && <View style={[styles.bleed, { left: -BAND_BLEED }]} />}
                      {state === 'between' && atRowEnd && <View style={[styles.bleed, { right: -BAND_BLEED }]} />}
                      {/* Tanggal mulai/akhir menyatu dengan pita: separuh sel di sisi dalam diberi warna pita di belakang kotak
                          hijau tua (kotak sedikit lebih sempit dari sel), jadi pita tampak bersambung sampai ke kotaknya; bila
                          kotaknya di ujung baris, pita di sampingnya diteruskan sampai tepi layar */}
                      {(state === 'start' || state === 'end') && (
                        <View
                          style={[
                            styles.halfBand,
                            state === 'start' ? { left: '50%', right: atRowEnd ? -BAND_BLEED : 0 } : { right: '50%', left: atRowStart ? -BAND_BLEED : 0 },
                          ]}
                        />
                      )}
                      {ends && <View style={[styles.selected, { borderRadius: corner }]} />}
                      <AppText
                        num
                        variant={ends ? 'bodyStrong' : 'body'}
                        style={[styles.center, { color: ends ? colors.onPrimary : future ? colors.outline : colors.onSurface }]}
                      >
                        {day.getDate()}
                      </AppText>
                      {/* Hari ini = kotak kecil bersudut tumpul di bawah angka (pemilik 21/11/2026, Log Q-349), bukan bingkai
                          yang memotong pita */}
                      {today && <View style={[styles.todayMark, { backgroundColor: ends ? colors.onPrimary : colors.primary }]} />}
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </>
        )}
        <AppText accessibilityLiveRegion="polite">{summary}</AppText>
      </View>
    </BottomSheet>
  );
}

/** Judul bulan yang bisa ditekan ("November 2026 ▾") → pilihan bulan & tahun. Klasik: tombol berbingkai timbul. */
function MonthTitle({ title, onPress }: { title: string; onPress: () => void }) {
  return (
    <View style={styles.centerItems}>
      <AppButton
        label={title}
        accessibilityLabel={`${title}. Tekan untuk memilih bulan dan tahun lain`}
        icon="menu-down"
        variant="text"
        compact
        onPress={onPress}
      />
    </View>
  );
}

/**
 * Pilihan bulan & tahun: daftar tahun yang bisa digulir ke samping (hanya tahun yang punya data, tahun ini paling kanan;
 * pemilik 11/11/2026), lalu 12 bulan dalam 3 kolom. Bulan setelah bulan ini dijelaskan saat ditekan. Memilih bulan kembali
 * ke kalender bulan itu.
 */
function MonthYearPicker({
  year,
  years,
  selected,
  now,
  allowFuture,
  onYear,
  onPick,
  say,
}: {
  year: number;
  years: number[];
  selected: { year: number; month: number };
  now: Date;
  allowFuture?: boolean;
  onYear: (year: number) => void;
  onPick: (month: number) => void;
  say: (text: string) => void;
}) {
  const { mode, t } = useAppTheme();
  const rows = [0, 1, 2, 3].map((rowIndex) => [0, 1, 2].map((columnIndex) => rowIndex * 3 + columnIndex));
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const scrolled = useRef(false);
  return (
    <View style={{ gap: t.space.sm }}>
      <AppText variant="bodyStrong">Tahun</AppText>
      {/* Tahun ini di ujung kanan dan langsung terlihat (digulir ke akhir saat tampil) */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator
        ref={scroll}
        // Sekali saja saat daftar pertama kali terukur, supaya memilih tahun lain tidak membuat daftar melompat
        onContentSizeChange={() => {
          if (scrolled.current) return;
          scrolled.current = true;
          scroll.current?.scrollToEnd({ animated: false });
        }}
        contentContainerStyle={{ gap: t.space.sm }}
      >
        {years.map((optionYear) => {
          const isCurrentYear = optionYear === year;
          return (
            <Pressable
              key={optionYear}
              accessibilityRole="button"
              accessibilityLabel={`Tahun ${optionYear}`}
              accessibilityState={{ selected: isCurrentYear }}
              onPressIn={() => pressFeedback(mode)}
              onPress={() => onYear(optionYear)}
              style={[styles.yearCell, { borderRadius: t.radius.button, paddingHorizontal: t.space.lg }, isCurrentYear ? styles.selected : styles.monthIdle]}
            >
              <AppText num variant={isCurrentYear ? 'bodyStrong' : 'body'} style={{ color: isCurrentYear ? colors.onPrimary : colors.onSurface }}>
                {optionYear}
              </AppText>
            </Pressable>
          );
        })}
      </ScrollView>
      <AppText variant="bodyStrong">Bulan</AppText>
      {rows.map((row, i) => (
        <View key={i} style={[styles.row, { gap: t.space.sm }]}>
          {row.map((monthIndex) => {
            const future = !allowFuture && (year > now.getFullYear() || (year === now.getFullYear() && monthIndex > now.getMonth()));
            const isSelected = year === selected.year && monthIndex === selected.month;
            return (
              <Pressable
                key={monthIndex}
                accessibilityRole="button"
                accessibilityLabel={`${monthTitle(year, monthIndex)}${future ? ', belum bisa dipilih' : ''}`}
                accessibilityState={{ selected: isSelected, disabled: future }}
                onPressIn={future ? undefined : () => pressFeedback(mode)}
                onPress={() => (future ? say('Bulan setelah bulan ini belum ada datanya.') : onPick(monthIndex))}
                style={[styles.monthCell, { borderRadius: t.radius.button }, isSelected ? styles.selected : styles.monthIdle]}
              >
                <AppText
                  variant={isSelected ? 'bodyStrong' : 'body'}
                  style={[styles.center, { color: isSelected ? colors.onPrimary : future ? colors.outline : colors.onSurface }]}
                >
                  {NAMA_BULAN_PENDEK[monthIndex]}
                </AppText>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

// Kotak tanggal mulai/akhir 4 dp lebih sempit di kiri-kanan dari selnya: celah itu terisi pita, jadi di ujung baris tetap
// tampak potongan pita yang menyambung ke baris berikutnya (pemilik 21/11/2026, Log Q-349)
const SELECTED_INSET = 4;
// Pita di ujung baris diteruskan sejauh jarak tepi isi lembar bawah (padding ScrollView BottomSheet) = sampai tepi layar
const BAND_BLEED = size.screenGutter;

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center' },
  center: { textAlign: 'center' },
  between2: { justifyContent: 'space-between' },
  centerItems: { alignItems: 'center' },
  monthCell: {
    flex: 1,
    minHeight: size.touchMin,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthIdle: { borderWidth: size.line, borderColor: colors.outlineVariant },
  yearCell: { minHeight: size.touchMin, alignItems: 'center', justifyContent: 'center' },
  cell: {
    flex: 1,
    minHeight: size.touchMin,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Kotak hijau tua tanggal mulai/akhir, di atas separuh pita
  selected: { position: 'absolute', top: 0, right: SELECTED_INSET, bottom: 0, left: SELECTED_INSET, backgroundColor: colors.primary },
  between: { backgroundColor: colors.primaryContainer },
  halfBand: { position: 'absolute', top: 0, bottom: 0, backgroundColor: colors.primaryContainer },
  bleed: { position: 'absolute', top: 0, bottom: 0, width: BAND_BLEED, backgroundColor: colors.primaryContainer },
  // Penanda hari ini: kotak 4 dp bersudut tumpul (perbandingan sudut ≈ kotak tanggal terpilih; 6 dp terlalu besar, pemilik)
  todayMark: { position: 'absolute', bottom: 6, width: 4, height: 4, borderRadius: 1 },
});
