import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { useDeferredValue, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { preview } from '@/build/preview';
import { PageList } from '@/components/PageList';
import { AppHeader } from '@/components/AppHeader';
import { AppText } from '@/components/AppText';
import { DropdownButton, DropdownChip } from '@/components/DropdownChip';
import { FilterButton } from '@/components/FilterButton';
import { FilterChips } from '@/components/FilterChips';
import { contentStyle, useScrollEndSpace, useSearchListSpace, useSearchRowSpace } from '@/components/layout';
import { noBreak } from '@/components/noBreak';
import { PilihPeriodeSheet } from '@/components/PilihPeriodeSheet';
import { DayBand } from '@/components/RecordRow';
import { SearchField } from '@/components/SearchField';
import { useActiveLoyaltyPeriod } from '@/components/useActiveLoyaltyPeriod';
import { customLabel, FilterSheet, pickInitial, SPEC_DEFAULT, specPeriodOptions, toHistoryFilter, type Custom, type Method, type Payment, type SpecFilter, type Status } from '@/components/RiwayatFilter';
import { ProposedRow, SpecRow } from '@/components/RiwayatRows';
import { historySummary, searchTransactions } from '@/db/transaksi-baca';
import { dayKey, isSingleDay, parseDayKey, periodCaption } from '@/domain/laporan-halaman';
import {
  filterRange,
  groupByDay,
  HISTORY_PAGE,
  showFilter,
  summaryText,
  type HistoryFilter,
  type HistoryItem,
  type HistoryRow,
  type PeriodKey,
} from '@/domain/riwayat';
import { useAppTheme } from '@/theme/ThemeContext';
import { size } from '@/theme/tokens';

type Show = 'semua' | 'belum-lunas' | 'dibatalkan';

/** Daftar Riwayat yang sudah dibaca untuk satu filter: baris, baris + judul hari, letak judul hari (menempel), ringkasan. */
interface LoadedHistory {
  filterKey: string;
  tick: number;
  now: Date;
  rows: HistoryRow[];
  items: HistoryItem[];
  stickyDays: number[];
  summary: { valid: number; total: number; cancelled: number };
}

const dayIndexes = (items: readonly HistoryItem[], from = 0) => items.flatMap((item, i) => (item.kind === 'day' ? [from + i] : []));

/** Baca dari awal: `count` baris pertama + ringkasan filter (ringkasan hanya dibaca di sini, tidak setiap tahap). */
function readHistory(filterKey: string, tick: number, count: number): LoadedHistory {
  const parsedFilter = JSON.parse(filterKey) as HistoryFilter;
  const now = new Date();
  const rows = searchTransactions(parsedFilter, now, count);
  const items = groupByDay(rows, now);
  return { filterKey, tick, now, rows, items, stickyDays: dayIndexes(items), summary: historySummary(parsedFilter, now) };
}

/** Tahap berikutnya: 50 baris sesudah baris terakhir, disambung tanpa membuat ulang baris yang sudah ada. */
function readNextPage(prev: LoadedHistory): LoadedHistory {
  const last = prev.rows[prev.rows.length - 1];
  const next = searchTransactions(JSON.parse(prev.filterKey) as HistoryFilter, prev.now, HISTORY_PAGE, last);
  if (!next.length) return prev;
  const added = groupByDay(next, prev.now, last);
  return {
    ...prev,
    rows: [...prev.rows, ...next],
    items: [...prev.items, ...added],
    stickyDays: [...prev.stickyDays, ...dayIndexes(added, prev.items.length)],
  };
}

/**
 * T-12 Riwayat Transaksi (Fitur 2 §2.8), dari [Riwayat] di header Catat Transaksi. Dua versi dibuat untuk dibandingkan
 * pemilik (Log Q-149); pemilik memilih versi spesifikasi (Q-155), versi usulan disimpan sebagai pembanding UAT:
 * - Usulan (pembanding UAT, `/t12?versi=usulan`): cari; dua baris pilihan yang langsung terlihat (Periode: Hari ini · Kemarin · 7 hari · Bulan
 *   ini; Tampilkan: Semua · Belum lunas · Dibatalkan); ringkasan "n transaksi · Rp…" untuk mencocokkan laci; baris
 *   dikelompokkan per hari (jam + pelanggan + total, nomor + label kecil di bawah).
 * - Spesifikasi (bawaan, `/t12`): cari + filter Periode, Status, Cara bayar, Pembayaran (revisi Q-150: Modern =
 *   satu tombol filter → sheet [Atur Ulang] [Tampilkan n transaksi]; Klasik = dropdown ringkas yang turun baris); setiap
 *   baris jam + nomor, pelanggan + total + label.
 * - Kedua versi dikelompokkan per hari dengan judul berpita warna yang menempel di atas saat digulir (Q-150).
 * "Pilih periode" membuka kalender L-02 (sama dengan Laporan; pemilik 10/11/2026, Log Q-197 g); labelnya lalu menjadi
 *   rentang yang dipilih ("1–10 Nov"). Dibuka dari Laporan → [Lihat transaksi]: periode yang sama dengan laporannya.
 * Menekan baris → Detail Transaksi (T-13).
 */
export default function RiwayatScreen() {
  const { mode, t } = useAppTheme();
  // Jarak di atas baris kolom cari (Log Q-491) dan di bawahnya sampai daftar (setengahnya, Log Q-522)
  const searchSpace = useSearchRowSpace();
  const listSpace = useSearchListSpace();
  // Isi berakhir di atas bilah navigasi HP + jarak lega (Log Q-383)
  const endSpace = useScrollEndSpace();
  const klasik = mode === 'klasik';
  const params = useLocalSearchParams<{ versi?: string; periode?: string; dari?: string; sampai?: string; cara?: string }>();
  // Versi spesifikasi dipilih pemilik (08/11/2026, Log Q-155); versi usulan tetap ada sebagai pembanding UAT
  const spec = params.versi !== 'usulan';

  const [query, setQuery] = useState('');
  // Periode Loyalitas yang Aktif → pilihan [Periode aktif] (pemilik 18/11/2026, Log Q-279, sama dengan Laporan); null = tidak
  // ada periode Aktif atau Loyalitas dimatikan, pilihan itu tidak ditampilkan
  const active = useActiveLoyaltyPeriod();
  const activeRange: Custom = active ? { start: dayKey(active.start), end: dayKey(active.end) } : null;
  // Dibuka dari Laporan → [Lihat transaksi]: periode yang sama dengan laporannya (§3.3); selain itu Hari ini.
  // "Periode aktif" yang sudah tidak Aktif (mis. berakhir saat Laporan masih terbuka) → tanggal kirimannya sebagai periode pilihan
  const [initial] = useState<{ period: PeriodKey; custom: Custom }>(() => {
    const sent = parseDayKey(params.dari) && parseDayKey(params.sampai) ? { start: params.dari as string, end: params.sampai as string } : null;
    if (params.periode === 'periode-aktif' && activeRange) return { period: 'periode-aktif', custom: activeRange };
    if ((params.periode === 'pilih' || params.periode === 'periode-aktif') && sent) return { period: 'pilih', custom: sent };
    if (['hari-ini', 'minggu-ini', 'bulan-ini'].includes(params.periode ?? '')) return { period: params.periode as PeriodKey, custom: null };
    return { period: 'hari-ini', custom: null };
  });
  const [custom, setCustom] = useState<Custom>(initial.custom);
  const [period, setPeriod] = useState<PeriodKey>(initial.period);
  // Kalender Pilih Periode terbuka: untuk filter yang langsung berlaku, atau untuk draf sheet filter Modern
  const [picking, setPicking] = useState<'langsung' | 'draf' | null>(null);
  const [show, setShow] = useState<Show>('semua');
  // Spesifikasi
  const [status, setStatus] = useState<Status>('semua');
  // Dibuka dari Rincian Uang Masuk → [Lihat transaksi] akun Tunai/QRIS: langsung terfilter cara bayar itu (Log Q-201)
  const [method, setMethod] = useState<Method>(() => (params.cara === 'TUNAI' || params.cara === 'QRIS' ? params.cara : 'semua'));
  const [payment, setPayment] = useState<Payment>('semua');

  // Ketikan langsung tampil di kolom; daftar hasil diperbarui sesudahnya dan boleh disela ketikan berikutnya (React
  // useDeferredValue). Dulu setiap huruf menunggu seluruh daftar digambar ulang: ±130–200 ms per ketikan (Log Q-439)
  const searchQuery = useDeferredValue(query);
  const filter: HistoryFilter = spec ? toHistoryFilter({ period, custom, status, method, payment }, searchQuery) : { period, custom, query: searchQuery, ...showFilter(show) };
  const filterKey = JSON.stringify(filter);
  const range = filterRange(filter, new Date());

  /*
   * Daftar dibaca bertahap 50 baris (Log Q-439): halaman berikutnya hanya baris sesudah baris terakhir yang tampil, lalu
   * disambung ke daftar yang ada. Baris lama tetap objek yang sama, jadi tidak digambar ulang (dulu setiap tahap membaca
   * ulang semua baris dari awal: makin jauh digulir makin patah, 12–19% frame terlewat setelah ±600 baris di HP pemilik).
   * Dibaca ulang dari awal saat filter berubah; saat halaman tampil lagi (`tick`, mis. kembali dari Detail Transaksi yang
   * dibatalkan) dibaca ulang sebanyak yang sudah tampil supaya posisi gulir tetap.
   * Pola "sesuaikan state saat render" (dokumentasi React: menyimpan info dari render sebelumnya), bukan useEffect, supaya
   * tidak ada satu gambar dengan data lama.
   */
  const [tick, setTick] = useState(0);
  const navigation = useNavigation();
  useEffect(() => navigation.addListener('focus', () => setTick((event) => event + 1)), [navigation]);
  const [loaded, setLoaded] = useState(() => readHistory(filterKey, tick, HISTORY_PAGE));
  let data = loaded;
  if (loaded.filterKey !== filterKey || loaded.tick !== tick) {
    data = readHistory(filterKey, tick, loaded.filterKey === filterKey ? Math.max(loaded.rows.length, HISTORY_PAGE) : HISTORY_PAGE);
    setLoaded(data);
  }
  const loadMore = () => {
    if (data.rows.length < data.summary.valid + data.summary.cancelled) setLoaded(readNextPage(data));
  };
  // Filter versi spesifikasi sebagai satu objek; sheet Modern mengubah salinannya (draf) dan baru berlaku saat [Tampilkan]
  const specFilter: SpecFilter = { period, custom, status, method, payment };
  const applySpec = (chosenSpec: SpecFilter) => {
    setPeriod(chosenSpec.period);
    setCustom(chosenSpec.custom);
    setStatus(chosenSpec.status);
    setMethod(chosenSpec.method);
    setPayment(chosenSpec.payment);
  };
  const [draft, setDraft] = useState<SpecFilter | null>(null);
  // Tanggal pilihan bukan filter tersendiri (bagian dari Periode), jadi tidak dihitung dua kali
  const activeFilters = (['period', 'status', 'method', 'payment'] as const).filter((filterKey) => specFilter[filterKey] !== SPEC_DEFAULT[filterKey]).length;
  // Klasik: Periode punya tombolnya sendiri, jadi angka di [Saring] hanya menghitung Status, Cara bayar, Pembayaran
  const otherFilters = (['status', 'method', 'payment'] as const).filter((filterKey) => specFilter[filterKey] !== SPEC_DEFAULT[filterKey]).length;
  const periodOptions = specPeriodOptions(period, custom, !!active);
  // Memilih periode: [Periode aktif] membawa rentang periode Loyalitas itu; pilihan lain tanpa tanggal
  const periodWith = (specFilter: SpecFilter, periodKey: PeriodKey): SpecFilter => ({ ...specFilter, period: periodKey, custom: periodKey === 'periode-aktif' ? activeRange : null });
  // Kedua versi dikelompokkan per hari (pemilik 08/11/2026, Log Q-150); judul hari menempel di atas saat digulir
  const { items, stickyDays } = data;
  const onlyCancelled = spec ? status === 'DIBATALKAN' : show === 'dibatalkan';
  const count = onlyCancelled ? data.summary.cancelled : data.summary.valid;

  return (
    // Latar A (surfaceContainer) tetap untuk halaman daftar transaksi berpita tanggal, kedua mode (pemilik 18/11/2026, Log
    // Q-273 e): baris putih lebih menonjol; tidak ikut pratinjau warna latar Q-270
    <SafeAreaView style={[styles.flex, { backgroundColor: t.listBackground }]} edges={['left', 'right']}>
      <AppHeader
        title="Riwayat Transaksi"
        onBack={() => router.back()}
        // Spesifikasi, Klasik: [Atur Ulang] di header kanan, hanya bila ada filter yang diubah (Log Q-153, Q-154): tidak
        // memakan baris isi dan kolom cari tidak bergeser lebarnya saat tombol muncul/hilang
        action={
          spec && klasik && activeFilters > 0
            ? { icon: 'filter-remove-outline', label: 'Atur Ulang', accessibilityLabel: 'Atur ulang filter', onPress: () => applySpec(SPEC_DEFAULT) }
            : undefined
        }
      />

      {/* Bagian atas tetap: cari + filter (+ ringkasan versi usulan) */}
      {/* Jarak di bawah blok cari sampai pita tanggal pertama = setengah jarak di atasnya: satu kelompok dengan daftar (Log
          Q-522). Pita pertama tanpa jarak atasnya sendiri (DayBand `isFirst`), supaya tidak tertumpuk (Log Q-513) */}
      <View style={[contentStyle, { paddingHorizontal: size.screenGutter, paddingTop: searchSpace, paddingBottom: listSpace, gap: t.space.sm }]}>
        <View style={[styles.row, { gap: t.space.sm }]}>
          <View style={styles.flex}>
            <SearchField
              value={query}
              onChangeText={(typedText) => {
                setQuery(typedText);
              }}
              placeholder="Cari nama / no. transaksi"
              accessibilityLabel="Cari nama pelanggan atau nomor transaksi"
            />
          </View>
          {/* Spesifikasi, Modern: satu tombol filter di samping kolom cari → sheet filter (pemilik 08/11/2026, Log Q-150) */}
          {spec && !klasik && <FilterButton count={activeFilters} accessibilityLabel={activeFilters ? `Filter, ${activeFilters} aktif` : 'Filter'} onPress={() => setDraft(specFilter)} />}
        </View>
        {spec && klasik && (
          // Spesifikasi, Klasik: satu baris [Periode ▼] + [Saring ▼] (pemilik 17/11/2026, Log Q-267 a; sebelumnya dropdown 2 × 2,
          // Q-150/Q-151): daftar ±55 dp lebih tinggi. Periode paling sering diganti, jadi tetap langsung; Status, Cara bayar,
          // Pembayaran di lembar Saring (sama dengan lembar filter Modern tanpa Periode), jumlah yang aktif tertulis di tombolnya
          <View style={{ gap: t.space.sm }}>
            {/* stretch: [Periode ▼] dan [Saring ▼] selalu sama tinggi, juga saat "Periode Aktif" turun 2 baris di HP 360 (temuan uji Q-279) */}
            <View style={[styles.row, styles.stretch, { gap: t.space.sm }]}>
              <DropdownChip<PeriodKey>
                fill
                label="Periode"
                options={periodOptions}
                value={period}
                defaultValue="hari-ini"
                onChange={(value) => (value === 'pilih' ? setPicking('langsung') : applySpec(periodWith(specFilter, value)))}
              />
              <DropdownButton
                fill
                text={otherFilters ? `Saring (${otherFilters})` : 'Saring'}
                accessibilityLabel={otherFilters ? `Saring, ${otherFilters} aktif` : 'Saring: status, cara bayar, pembayaran'}
                accessibilityHint="Buka pilihan saring"
                active={otherFilters > 0}
                onPress={() => setDraft(specFilter)}
              />
            </View>
          </View>
        )}
        {!spec && (
          <>
            <FilterChips<PeriodKey>
              accessibilityLabel="Periode"
              options={[
                { value: 'hari-ini', label: 'Hari ini' },
                { value: 'kemarin', label: 'Kemarin' },
                { value: '7-hari', label: '7 hari' },
                { value: 'bulan-ini', label: 'Bulan ini' },
                { value: 'pilih', label: customLabel(custom, 'Pilih periode') },
              ]}
              value={period}
              onChange={(pickedValue) => {
                if (pickedValue === 'pilih') return setPicking('langsung');
                setPeriod(pickedValue);
                setCustom(null);
              }}
            />
            <FilterChips<Show>
              accessibilityLabel="Tampilkan"
              options={[
                { value: 'semua', label: 'Semua' },
                { value: 'belum-lunas', label: 'Belum lunas' },
                { value: 'dibatalkan', label: 'Dibatalkan' },
              ]}
              value={show}
              onChange={(pickedValue) => {
                setShow(pickedValue);
              }}
            />
            {/* Ringkasan untuk mencocokkan uang di laci (tanpa transaksi dibatalkan); keuntungan ada di Laporan */}
            <AppText variant="bodyStrong" num accessibilityLiveRegion="polite">
              {noBreak(summaryText(count, data.summary.total, onlyCancelled))}
            </AppText>
          </>
        )}
        {/* Periode lebih dari sehari: rentang tanggalnya ditulis (pemilik 11/11/2026, Log Q-202). Satu hari tidak perlu,
            karena pita tanggal di daftar sudah menyebutnya */}
        {!isSingleDay(range.from, range.to) && (
          <AppText color="onSurfaceVariant" accessibilityLiveRegion="polite">
            {/* Periode aktif: nama periodenya ikut ditulis, sama dengan Laporan */}
            {period === 'periode-aktif' && active ? `${active.name}. ${periodCaption(range.from, range.to)}` : periodCaption(range.from, range.to)}
          </AppText>
        )}
      </View>

      <PageList
        style={styles.flex}
        data={items}
        keyExtractor={(i) => i.key}
        stickyHeaderIndices={stickyDays}
        // Android: judul hari yang menempel + "lepas baris di luar layar" (bawaan FlatList Android) membuat aplikasi
        // berhenti dengan "addViewAt: failed to insert view" saat isi daftar berganti (pindah periode, data bertambah;
        // laporan pemilik 11/11/2026). Dimatikan: daftar sudah dibaca bertahap 50 baris, jadi tetap ringan
        removeClippedSubviews={false}
        // Baris yang muat di layar HP (kinerja 31/10/2026); sisanya digambar sambil digulir
        initialNumToRender={10}
        contentContainerStyle={[contentStyle, { paddingBottom: endSpace }]}
        onEndReachedThreshold={0.5}
        onEndReached={loadMore}
        ListEmptyComponent={
          <View style={{ padding: size.screenGutter, gap: t.space.xs }}>
            <AppText>{query.trim() ? 'Tidak ada transaksi yang cocok dengan pencarian.' : 'Belum ada transaksi di periode ini.'}</AppText>
            <AppText variant="caption">Coba pilih periode lain{query.trim() ? ' atau hapus pencarian' : ''}.</AppText>
          </View>
        }
        renderItem={({ item, index }) =>
          item.kind === 'day' ? (
            // Judul hari berupa pita berwarna (bukan teks biasa) supaya batas hari tidak terlewat saat digulir
            <DayBand title={item.title} attached={!klasik} inset={size.screenGutter} full={!spec} isFirst={index === 0} />
          ) : spec ? (
            <SpecRow row={item.row} lastOfDay={index === items.length - 1 || items[index + 1].kind === 'day'} />
          ) : (
            <ProposedRow row={item.row} />
          )
        }
        ListFooterComponent={
          // Alat pratinjau: hanya di build pengembangan (Log Q-378)
          preview ? <preview.RiwayatPreview isSpecVersion={spec} onSeeded={() => setTick((current) => current + 1)} /> : undefined
        }
        ListFooterComponentStyle={{ marginHorizontal: -size.screenGutter, marginTop: t.space.lg }}
      />
      {draft && (
        <FilterSheet
          withPeriod={!klasik}
          hasActive={!!active}
          draft={draft}
          onChange={setDraft}
          onChoosePeriod={(period) => setDraft(periodWith(draft, period))}
          onPickPeriod={() => setPicking('draf')}
          count={(() => {
            const sum = historySummary(toHistoryFilter(draft, query), new Date());
            return sum.valid + sum.cancelled;
          })()}
          onApply={() => {
            applySpec(draft);
            setDraft(null);
          }}
          onClose={() => setDraft(null)}
        />
      )}
      {/* Kalender L-02 (digambar terakhir: tampil di atas sheet filter bila dibuka dari sana) */}
      {picking && (
        <PilihPeriodeSheet
          initial={pickInitial(picking === 'draf' ? draft?.custom : custom)}
          onCancel={() => setPicking(null)}
          onApply={(pickedRange) => {
            const picked = { start: dayKey(pickedRange.start), end: dayKey(pickedRange.end) };
            if (picking === 'draf' && draft) setDraft({ ...draft, period: 'pilih', custom: picked });
            else {
              setPeriod('pilih');
              setCustom(picked);
            }
            setPicking(null);
          }}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center' },
  stretch: { alignItems: 'stretch' },
});
