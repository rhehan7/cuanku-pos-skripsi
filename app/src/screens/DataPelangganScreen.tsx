import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useDeferredValue, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { PageList } from '@/components/PageList';
import { AppButton } from '@/components/AppButton';
import { AppHeader } from '@/components/AppHeader';
import { AppText } from '@/components/AppText';
import { DebtLines, LoyaltyLine, ProfitNotes } from '@/components/LoyaltyParts';
import { ChoiceList } from '@/components/ChoiceList';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { DropdownChip } from '@/components/DropdownChip';
import { DropdownLine } from '@/components/DropdownLine';
import { FilterButton } from '@/components/FilterButton';
import { pressFeedback } from '@/components/feedback';
import { Icon } from '@/components/Icon';
import { contentStyle, useSearchRowSpace } from '@/components/layout';
import { noBreak } from '@/components/noBreak';
import { PelangganDialog } from '@/components/PelangganDialog';
import { PressOverlay } from '@/components/PressOverlay';
import { LoyaltyProfitHelpDialog } from '@/components/ProfitHelpDialog';
import { SearchField } from '@/components/SearchField';
import { BottomSheet } from '@/components/Sheet';
import { useToast } from '@/components/Toast';
import { useFocusData } from '@/components/useFocusData';
import { useOwnerPin } from '@/components/useOwnerPin';
import { debtsByCustomer, listPeriods, loyaltyTransactions, archivePeriod } from '@/db/loyalitas';
import { listCustomers } from '@/db/pelanggan';
import { customerMetrics, DEFAULT_SORT, needsProfitHelp, sortCustomers, SORT_OPTIONS, type CustomerMetrics, type LoyaltySort } from '@/domain/loyalitas';
import { defaultPeriod, PERIOD_STATUS_LABEL, periodRangeText, periodSentence, periodStatus, laterPeriods, showEditPeriod, type LoyaltyPeriod } from '@/domain/loyalitas-periode';
import { searchCustomers } from '@/domain/pelanggan';
import { formatRupiah } from '@/domain/rupiah';
import { raised } from '@/theme/raised';
import { useAppTheme } from '@/theme/ThemeContext';
import { colors, size } from '@/theme/tokens';

/**
 * Y-01/Y-03 Loyalitas Pelanggan = Data Pelanggan per periode (Fitur 5 §5.5; pemilik 17/11/2026, Log Q-242: menu Loyalitas
 * langsung ke sini, bukan halaman periode yang hanya berisi tombol). Atas: pilihan **Periode** (semua periode: Aktif,
 * Belum Dimulai, Selesai; menggantikan halaman Arsip), rentang + status, [Ubah Periode] bila periode terakhir Belum
 * Dimulai (§5.2); [Buat Periode Baru] di lembar Pilih periode, [Tambah] pelanggan di header (Log Q-310, Q-314). Bawaan periode Aktif (`defaultPeriod`); `?periode=` = periode lain (disimpan
 * di alamat, jadi kembali dari Detail Pelanggan tetap di periode itu). Tanpa periode: penjelasan + [Buat Periode Baru].
 * Lalu cari nama, [+ Tambah Pelanggan] (periode belum selesai), urutan "Urutkan: Nama A–Z ▾" (Log Q-212: Nama / Keuntungan / Total Pembelian / Transaksi; hanya urutan, tanpa
 * peringkat), kartu per pelanggan: Transaksi, Total Pembelian, Keuntungan diterima, Sisa hutang + keuntungannya yang
 * menunggu lunas (bila ada; Log Q-232, Q-374). Tautan "Cara hitung keuntungan ›" membuka penjelasannya (Log Q-374). Pembeli Tanpa Nama bukan kartu di daftar, tetapi baris tautan "Pembeli tanpa nama ›" tepat di atas
 * kartu pertama (pemilik 20/11/2026, Log Q-327; dulu kartu paling bawah), berlabel "Lihat pembeli tanpa nama ›" (Q-331). Tekan kartu / tautan → Detail Pelanggan (Y-04).
 */
export default function DataPelangganScreen() {
  const { mode, t } = useAppTheme();
  // Jarak di atas & bawah kolom cari, sama di semua halaman (Log Q-500)
  const searchSpace = useSearchRowSpace();
  const klasik = mode === 'klasik';
  const toast = useToast();
  const { periode } = useLocalSearchParams<{ periode?: string }>();
  const load = useCallback(() => {
    const periods = listPeriods();
    const period = periods.find((period) => period.id === periode) ?? defaultPeriod(periods, new Date());
    return { periods, period, rows: period ? customerMetrics(loyaltyTransactions(period), period, listCustomers(), debtsByCustomer()) : [] };
  }, [periode]);
  const [data, reload] = useFocusData(load);
  const [sort, setSort] = useState<LoyaltySort>(DEFAULT_SORT);
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState(false);
  const [sorting, setSorting] = useState(false);
  const [pickingPeriod, setPickingPeriod] = useState(false);
  const [isHelpOpen, setHelpOpen] = useState(false);
  // Ubah / hapus periode meminta PIN pemilik bila menyala (Log Q-320: mengubah periode mengubah angka Loyalitas)
  const pin = useOwnerPin();
  // ✏ ditekan pada periode yang masih punya periode sesudahnya: diminta menghapus periode terakhir dulu (Log Q-320)
  const [laterBlock, setLaterBlock] = useState<{ period: LoyaltyPeriod; later: LoyaltyPeriod[] } | null>(null);
  const sortLabel = SORT_OPTIONS.find((option) => option.value === sort)?.label ?? '';
  const insets = useSafeAreaInsets();
  const { periods, period, rows } = data;
  // Ketikan langsung tampil di kolom; daftar hasil diperbarui sesudahnya dan boleh disela ketikan berikutnya (React
  // useDeferredValue). Dulu setiap huruf menunggu seluruh daftar digambar ulang: ±130–200 ms per ketikan (Log Q-439)
  const trimmedQuery = useDeferredValue(query).trim();
  // Pembeli Tanpa Nama bukan pelanggan: tidak di daftar, tetapi tautan sendiri di atas daftar (pemilik 20/11/2026, Log Q-327)
  const anonymous = rows.find((row) => row.customerId === null) ?? null;
  const customers = useMemo(() => rows.filter((row) => row.customerId !== null), [rows]);
  // Aturan cari nama pelanggan yang sama di semua halaman (cocok per kata, tanpa beda huruf besar/kecil & aksen, Log Q-444)
  const shown = useMemo(() => sortCustomers(searchCustomers(customers, trimmedQuery), sort), [customers, trimmedQuery, sort]);
  const newPeriod = () => router.navigate('/y02');
  if (!period) {
    // Belum ada periode sama sekali: dijelaskan + jalan membuatnya (bukan halaman kosong)
    return (
      <SafeAreaView style={[styles.flex, { backgroundColor: t.screenBackground }]} edges={['left', 'right']}>
        <AppHeader title="Loyalitas Pelanggan" onBack={() => router.back()} />
        <View style={[contentStyle, { padding: size.screenGutter, gap: t.space.md }]}>
          <AppText>Belum ada periode loyalitas. Buat periode dulu untuk melihat pembelian dan keuntungan dari setiap pelanggan.</AppText>
          <AppButton label="Buat Periode Baru" icon="plus" onPress={newPeriod} />
        </View>
      </SafeAreaView>
    );
  }
  const today = new Date();
  const status = periodStatus(period, today);
  /**
   * ✏ periode (Log Q-318, Q-320): Belum Dimulai atau Aktif. Masih ada periode sesudahnya → dijelaskan + tawaran menghapus
   * periode terakhir dulu (urutan tanpa celah); selain itu PIN (bila menyala) lalu halaman Ubah Periode.
   */
  const editPeriod = (targetPeriod: LoyaltyPeriod) => {
    setPickingPeriod(false);
    const later = laterPeriods(targetPeriod, periods);
    if (later.length) setLaterBlock({ period: targetPeriod, later });
    else pin.guard('untuk mengubah periode loyalitas', () => router.navigate({ pathname: '/y02', params: { id: targetPeriod.id } }));
  };
  const deleteLast = (block: { period: LoyaltyPeriod; later: LoyaltyPeriod[] }) => {
    setLaterBlock(null);
    const last = block.later[block.later.length - 1];
    pin.guard('untuk menghapus periode loyalitas', () => {
      if (!archivePeriod(last.id)) {
        toast.show(`${last.name} tidak bisa dihapus: mungkin sudah dimulai atau sudah dihapus. Daftar sudah diperbarui.`, 'error');
        reload();
        return;
      }
      const remaining = block.later.length - 1;
      toast.show(
        remaining ? `${last.name} dihapus. Masih ada ${remaining} periode sesudah ${block.period.name}; tekan ✏ lagi.` : `${last.name} dihapus. Sekarang ${block.period.name} bisa diubah.`,
        'success',
      );
      // Periode yang sedang dilihat ikut terhapus → kembali ke periode bawaan
      if (periode === last.id) router.setParams({ periode: undefined });
      reload();
      // Tidak ada lagi periode sesudahnya: langsung ke Ubah Periode (PIN sudah diminta barusan)
      if (!remaining) router.navigate({ pathname: '/y02', params: { id: block.period.id } });
    });
  };
  const openCustomer = (customerId: string | null) => router.navigate({ pathname: '/y04', params: { periode: period.id, pelanggan: customerId ?? 'tanpa-nama' } });

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: t.screenBackground }]} edges={['left', 'right']}>
      {/* Header: [Tambah Pelanggan] (pemilik 19/11/2026, Log Q-310: di akhir daftar harus menggulir jauh bila pelanggan banyak).
          [Buat Periode Baru] pindah ke lembar Pilih periode (Log Q-314): jarang dipakai, dan tempatnya bersama pilihan periode */}
      <AppHeader
        title="Loyalitas Pelanggan"
        onBack={() => router.back()}
        action={status !== 'SELESAI' ? { icon: 'account-plus-outline', label: 'Tambah', accessibilityLabel: 'Tambah pelanggan', onPress: () => setAdding(true) } : undefined}
      />
      <PageList
        data={shown}
        keyExtractor={(row) => row.customerId as string}
        initialNumToRender={5}
        keyboardShouldPersistTaps="handled"
        // Tanpa panel bawah: isian bawah ikut bilah navigasi HP supaya tombol terakhir tidak tertutup
        contentContainerStyle={[contentStyle, { padding: size.screenGutter, paddingTop: t.space.sm, paddingBottom: insets.bottom + t.space.xl, gap: t.space.md }]}
        ListHeaderComponent={
          <View style={{ gap: t.space.sm }}>
            {/* Baris periode + rentang tanggalnya satu kelompok (satu konteks): rentang langsung di bawah baris periode, jarak
                lebih besar ke kolom cari (pemilik 19/11/2026, Log Q-300) */}
            {/* Jarak ke kolom cari = jarak kolom cari semua halaman (pemilik 06/12/2026, Log Q-499, Q-500): kelompok ini sudah
                berjarak `sm` dari kolom cari (gap), jadi ditambah selisihnya */}
            <View style={{ marginBottom: searchSpace - t.space.sm }}>
              {/* Periode = baris polos "📅 nama periode ▼" (pemilik 19/11/2026, Log Q-299): isi utama halaman ini daftar pelanggan,
                  jadi pilihan periode tidak dibuat menonjol (sama dengan baris periode halaman rincian Laporan) */}
              <DropdownLine icon="calendar-month-outline" text={period.name} accessibilityLabel={`Pilih periode, sekarang ${period.name}`} onPress={() => setPickingPeriod(true)} />
              <View style={[styles.row, styles.wrap, { columnGap: t.space.sm }]}>
                <AppText num color={status === 'AKTIF' ? 'success' : 'onSurfaceVariant'} style={styles.flex}>{`${periodSentence(period)} · ${PERIOD_STATUS_LABEL[status]}`}</AppText>
              </View>
            </View>
            {/* Urutan (pemilik 17/11/2026, Log Q-248), sama dengan Riwayat Transaksi: Modern = tombol ikon setinggi kolom cari di
                sampingnya (angka kecil bila bukan bawaan, urutan yang dipakai ditulis di bawah); Klasik = dropdown berlabel
                "Urutkan: Keuntungan terbesar ▾" (aturan label penuh Klasik); bawaan Keuntungan terbesar (Log Q-280) */}
            {/* Di bawah kolom cari (dan tombol urutan Klasik) cukup jarak `sm` = setengah jarak di atasnya: satu kelompok dengan
                daftarnya (Log Q-522) */}
            <View style={[styles.row, { gap: t.space.sm }]}>
              <View style={styles.flex}>
                <SearchField value={query} onChangeText={setQuery} placeholder="Cari pelanggan" accessibilityLabel="Cari pelanggan" />
              </View>
              {!klasik && (
                <FilterButton
                  icon="sort"
                  count={sort !== DEFAULT_SORT ? 1 : 0}
                  accessibilityLabel={`Urutkan, sekarang ${sortLabel}`}
                  onPress={() => setSorting(true)}
                />
              )}
            </View>
            {klasik ? (
              <View style={[styles.row, styles.wrap]}>
                <DropdownChip<LoyaltySort> label="Urutkan" options={[...SORT_OPTIONS]} value={sort} defaultValue={DEFAULT_SORT} onChange={setSort} />
              </View>
            ) : (
              sort !== DEFAULT_SORT && <AppText variant="caption">{`Urut: ${sortLabel}`}</AppText>
            )}
            {/* Pembeli Tanpa Nama (Log Q-327 C): gabungan transaksi tanpa pelanggan, bukan satu orang, jadi bukan kartu di
                daftar pelanggan (dulu kartu terakhir, sulit ditemukan bila pelanggan banyak). Baris tautan polos tepat di atas
                kartu pertama, setelah kolom cari & urutan (urutan milik daftar); hanya bila ada transaksinya di periode ini */}
            {/* Cara hitung keuntungan (pemilik 27/11/2026, Log Q-374): baris tautan polos di atas "Lihat pembeli tanpa nama",
                hanya bila ada angka keuntungan dari hutang yang perlu dijelaskan; penjelasan lengkap di dialog (tidak memakan
                tempat di atas daftar) */}
            {/* Baris tautan menempel satu sama lain, tanpa jarak `sm` (pemilik 06/12/2026, Log Q-499: "jarak antara baris
                tautan … lebih berdekatan"); tiap baris tetap 40 dp + area sentuh 4 dp di luar kelompok. Kelompok hanya digambar
                bila ada tautannya, supaya tidak menambah jarak kosong */}
            {(needsProfitHelp(rows) || !!anonymous) && (
            <View>
            {needsProfitHelp(rows) && (
              <DropdownLine
                kind="link"
                icon="information-outline"
                text="Cara hitung keuntungan"
                accessibilityLabel="Cara hitung keuntungan"
                onPress={() => setHelpOpen(true)}
              />
            )}
            {anonymous && (
              <DropdownLine
                kind="link"
                icon="account-off-outline"
                // Diawali "Lihat" seperti tautan lain di aplikasi ("Lihat transaksi hari ini", "Lihat hutang"): jelas bisa
                // ditekan dan membuka halaman lain (pemilik 20/11/2026, Log Q-331)
                text="Lihat pembeli tanpa nama"
                accessibilityLabel={`Lihat pembeli tanpa nama, ${anonymous.count} transaksi`}
                onPress={() => openCustomer(null)}
              />
            )}
            </View>
            )}
          </View>
        }
        ListEmptyComponent={<AppText color="onSurfaceVariant">{trimmedQuery ? `Tidak ada pelanggan bernama “${query.trim()}”.` : 'Belum ada pelanggan. Tambahkan pelanggan, atau catat transaksi atas nama pelanggan.'}</AppText>}
        renderItem={({ item }) => <CustomerCard row={item} onPress={() => openCustomer(item.customerId)} />}
      />
      {pickingPeriod && (
        <BottomSheet
          visible
          title="Pilih periode"
          onClose={() => setPickingPeriod(false)}
          // Membuat periode baru dari lembar ini (Log Q-314): tombol berlabel penuh, selalu terlihat di bawah daftar periode
          footer={
            <AppButton
              label="Buat Periode Baru"
              icon="calendar-plus-outline"
              variant="secondary"
              onPress={() => {
                setPickingPeriod(false);
                newPeriod();
              }}
            />
          }
        >
          <ChoiceList<string>
            accessibilityLabel="Pilih periode"
            // Terbaru di atas; keterangan = rentang + status, supaya periode lama (arsip) mudah dikenali
            // ✏ di ujung kanan baris periode yang bisa diubah (pemilik 19/11/2026, Log Q-320: ikon saja, di lembar ini)
            options={[...periods].reverse().map((period) => ({
              value: period.id,
              label: period.name,
              description: `${periodRangeText(period)} · ${PERIOD_STATUS_LABEL[periodStatus(period, today)]}`,
              action: showEditPeriod(period, today) ? { icon: 'pencil-outline' as const, accessibilityLabel: `Ubah ${period.name}`, onPress: () => editPeriod(period) } : undefined,
            }))}
            value={period.id}
            onChange={(id) => {
              setPickingPeriod(false);
              router.setParams({ periode: id });
            }}
          />
        </BottomSheet>
      )}
      {laterBlock && (
        <ConfirmDialog
          visible
          danger
          title="Hapus dulu periode sesudahnya"
          confirmLabel={`Hapus ${laterBlock.later[laterBlock.later.length - 1].name}`}
          onCancel={() => setLaterBlock(null)}
          onConfirm={() => deleteLast(laterBlock)}
        >
          <AppText>
            {`${laterBlock.later.map((period) => period.name).join(', ')} sudah dibuat setelah ${laterBlock.period.name}. Supaya urutan periode tidak bercelah, ${laterBlock.period.name} baru bisa diubah setelah periode sesudahnya dihapus. ${laterBlock.later[laterBlock.later.length - 1].name} belum dimulai, jadi belum ada transaksi yang dihitung di dalamnya.`}
          </AppText>
        </ConfirmDialog>
      )}
      {pin.element}
      {isHelpOpen && <LoyaltyProfitHelpDialog onClose={() => setHelpOpen(false)} />}
      {sorting && (
        <BottomSheet visible title="Urutkan pelanggan" onClose={() => setSorting(false)}>
          <ChoiceList<LoyaltySort>
            accessibilityLabel="Urutkan pelanggan"
            options={[...SORT_OPTIONS]}
            value={sort}
            onChange={(picked) => {
              setSort(picked);
              setSorting(false);
            }}
          />
        </BottomSheet>
      )}
      {adding && (
        <PelangganDialog
          mode="tambah"
          initialName={query}
          onSaved={(customer) => {
            setAdding(false);
            setQuery('');
            reload();
            toast.show(noBreak(`Pelanggan ${customer.name} ditambahkan.`), 'success');
          }}
          onCancel={() => setAdding(false)}
        />
      )}
    </SafeAreaView>
  );
}

/** Kartu satu pelanggan: seluruh kartu bisa ditekan (Klasik timbul, "yang timbul = bisa ditekan"). */
function CustomerCard({ row, onPress }: { row: CustomerMetrics; onPress: () => void }) {
  const { mode, t } = useAppTheme();
  const klasik = mode === 'klasik';
  const idle = row.count === 0 && row.profit === 0;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${row.name}, ${row.count} transaksi, Total Pembelian ${formatRupiah(row.purchases)}, Keuntungan diterima ${formatRupiah(row.profit)}${row.profitFromEarlier ? `, termasuk ${formatRupiah(row.profitFromEarlier)} dari hutang sebelum periode ini` : ''}${row.debt ? `, sisa hutang ${formatRupiah(row.debt)}` : ''}${row.debt && row.pendingProfit > 0 ? `, keuntungannya ${formatRupiah(row.pendingProfit)} masuk setelah lunas` : ''}`}
      onPressIn={() => pressFeedback(mode)}
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        { borderRadius: t.radius.card, borderWidth: klasik ? t.border.card : 0, elevation: t.elevation.card, padding: t.space.md, gap: t.space.xs },
        klasik && raised('neutral', pressed),
      ]}
    >
      {({ pressed }) => (
        <>
          <View style={[styles.row, { gap: t.space.sm }]}>
            <AppText variant="bodyStrong" style={styles.flex}>
              {row.name}
            </AppText>
            {/* Klasik: baris sudah timbul (= bisa ditekan), jadi tanpa › (sama dengan Hutang & Riwayat, Log Q-449) */}
            {!klasik && <Icon name="chevron-right" size={24} color={colors.onSurfaceVariant} />}
          </View>
          {/* Urutan (pemilik 27/11/2026, Log Q-374; menggantikan urutan Q-239): transaksi → pembelian → keuntungan diterima →
              sisa hutang + keuntungannya yang menunggu lunas. Hutang di akhir karena keduanya keadaan hari ini (juga hutang
              sebelum periode), jadi bisa ada walau Pembelian periode ini Rp0 */}
          {/* Tanpa transaksi & keuntungan di periode ini: satu baris, bukan deretan angka 0 (pemilik 17/11/2026, Log Q-257 d);
              sisa hutang tetap tampil karena itu hutang lama yang masih harus ditagih */}
          {idle ? (
            <AppText color="onSurfaceVariant">Belum ada transaksi di periode ini</AppText>
          ) : (
            <>
              <LoyaltyLine label="Transaksi" value={String(row.count)} />
              <LoyaltyLine label="Total Pembelian" value={formatRupiah(row.purchases)} />
              <LoyaltyLine label="Keuntungan diterima" value={formatRupiah(row.profit)} strong />
              <ProfitNotes row={row} />
            </>
          )}
          <DebtLines debt={row.debt} pendingProfit={row.pendingProfit} />
          {pressed && !klasik && <PressOverlay contentColor={colors.onSurface} radius={t.radius.card} />}
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  wrap: { flexWrap: 'wrap' },
  card: { backgroundColor: colors.surfaceContainerLowest, borderColor: colors.outline },
});
