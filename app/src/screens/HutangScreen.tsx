import { router, useLocalSearchParams } from 'expo-router';
import { memo, useCallback, useDeferredValue, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { preview } from '@/build/preview';
import { PageList } from '@/components/PageList';
import { AppHeader } from '@/components/AppHeader';
import { AppText } from '@/components/AppText';
import { pressFeedback } from '@/components/feedback';
import { Icon } from '@/components/Icon';
import { contentStyle, useScrollEndSpace, useSearchListSpace, useSearchRowSpace } from '@/components/layout';
import { noBreak } from '@/components/noBreak';
import { PressOverlay } from '@/components/PressOverlay';
import { SearchField } from '@/components/SearchField';
import { useFocusData } from '@/components/useFocusData';
import { listDebts } from '@/db/hutang';
import { listCustomers } from '@/db/pelanggan';
import { totalDebt, type CustomerDebt } from '@/domain/hutang';
import { searchCustomers } from '@/domain/pelanggan';
import { formatRupiah } from '@/domain/rupiah';
import { raised } from '@/theme/raised';
import { useAppTheme } from '@/theme/ThemeContext';
import { colors, size } from '@/theme/tokens';

/** Hutang per pelanggan + nama pelanggan (termasuk yang sudah diarsip tetap bernama). Fungsi tetap untuk useFocusData. */
const loadDebts = () => {
  const names = new Map(listCustomers().map((customer) => [customer.id, customer.name]));
  return listDebts().map((debt) => ({ ...debt, name: names.get(debt.customerId) ?? 'Pelanggan' }));
};

/**
 * T-16 Hutang Pelanggan — daftar (Fitur 2 §2.12), dari kartu Hutang di Dashboard: "Total semua hutang" di atas, cari
 * nama (tanpa membedakan huruf besar/kecil), hanya pelanggan yang masih punya sisa, dari sisa terbesar. Tekan baris →
 * detail hutang pelanggan (T-17); `versi` diteruskan supaya kedua versi T-17 bisa dibandingkan (Log Q-160).
 */
export default function HutangScreen() {
  const { t } = useAppTheme();
  // Jarak di atas kolom cari (Log Q-500) dan di bawahnya sampai daftar (setengahnya, Log Q-522)
  const searchSpace = useSearchRowSpace();
  const listSpace = useSearchListSpace();
  // Baris terakhir berhenti di atas bilah navigasi HP (Log Q-383, Q-525)
  const endSpace = useScrollEndSpace();
  const params = useLocalSearchParams<{ versi?: string }>();
  const [debts, reload] = useFocusData(loadDebts);
  const [query, setQuery] = useState('');
  // Ketikan langsung tampil; daftar disaring sesudahnya dan boleh disela ketikan berikutnya (useDeferredValue, Log Q-439)
  // Cocok per kata, tanpa beda huruf besar/kecil & aksen: aturan cari nama pelanggan yang sama di semua halaman (Log Q-444)
  const trimmedQuery = useDeferredValue(query).trim();
  const shown = useMemo(() => searchCustomers(debts, trimmedQuery), [debts, trimmedQuery]);

  // Tetap sama antar-render (useCallback): baris yang tidak berubah tidak digambar ulang saat daftar disaring (memo)
  const versi = params.versi;
  const open = useCallback(
    (customerDebt: CustomerDebt) => router.navigate({ pathname: '/t17', params: { pelanggan: customerDebt.customerId, ...(versi ? { versi } : {}) } }),
    [versi],
  );

  return (
    // Latar A + baris kartu putih, sama dengan Riwayat Transaksi dan Pesanan (pemilik 19/11/2026, Log Q-297)
    <SafeAreaView style={[styles.flex, { backgroundColor: t.listBackground }]} edges={['left', 'right']}>
      <AppHeader title="Hutang Pelanggan" onBack={() => router.back()} />
      {/* Daftar tanpa jarak atas sendiri: jarak di bawah kolom cari milik blok ini */}
      <View style={[contentStyle, { paddingHorizontal: size.screenGutter, paddingTop: t.space.md, paddingBottom: debts.length > 0 ? listSpace : t.space.sm, gap: t.space.sm }]}>
        {/* Bila label dan angka tidak muat sebaris (huruf sistem besar + angka puluhan juta), angka turun ke baris berikutnya
            rata kanan; dulu label dipaksa sempit sehingga katanya patah "semu-a huta-ng" (uji malam huruf 1,3, 04/12/2026) */}
        <View style={[styles.totalRow, { columnGap: t.space.sm }]}>
          {/* "Total" saja (pemilik 06/12/2026, Log Q-506; sebelumnya "Total semua hutang", Q-167): judul halaman sudah
              menyebut hutang pelanggan */}
          <AppText variant="section" style={styles.totalLabel}>
            Total
          </AppText>
          <AppText variant="amount" num style={styles.totalAmount}>
            {formatRupiah(totalDebt(debts))}
          </AppText>
        </View>
        {debts.length > 0 && <View style={{ marginTop: searchSpace - t.space.sm }}><SearchField value={query} onChangeText={setQuery} placeholder="Cari pelanggan" accessibilityLabel="Cari nama pelanggan" /></View>}
      </View>
      <PageList
        style={styles.flex}
        data={shown}
        keyExtractor={(debt) => debt.customerId}
        initialNumToRender={10}
        contentContainerStyle={[contentStyle, { paddingBottom: endSpace }]}
        ListEmptyComponent={
          <View style={{ padding: size.screenGutter, gap: t.space.xs }}>
            <AppText>{trimmedQuery ? 'Tidak ada pelanggan berhutang dengan nama itu.' : 'Tidak ada hutang. Semua pelanggan sudah lunas.'}</AppText>
            {!trimmedQuery && <AppText variant="caption">Hutang muncul di sini saat transaksi disimpan dengan cara bayar Hutang.</AppText>}
          </View>
        }
        renderItem={({ item, index }) => <DebtRow name={item.name} debt={item} first={index === 0} last={index === shown.length - 1} onOpen={open} />}
        ListFooterComponent={
          // Alat pratinjau: hanya di build pengembangan (Log Q-378)
          preview ? <preview.HutangPreview onSeeded={reload} /> : undefined
        }
        ListFooterComponentStyle={{ marginTop: t.space.lg }}
      />
    </SafeAreaView>
  );
}

/**
 * Baris pelanggan berhutang: nama + "n transaksi belum lunas", sisa di kanan. Klasik timbul (bisa ditekan). Modern: semua
 * baris satu kartu putih berjarak tepi, sudut kelompok di baris pertama & terakhir (gaya Riwayat Transaksi, Log Q-297).
 */
const DebtRow = memo(function DebtRow({ name, debt, first, last, onOpen }: { name: string; debt: CustomerDebt; first: boolean; last: boolean; onOpen: (debt: CustomerDebt) => void }) {
  const { mode, t } = useAppTheme();
  const klasik = mode === 'klasik';
  const count = debt.open.length;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name}, sisa hutang ${formatRupiah(debt.remaining)}, ${count} transaksi belum lunas`}
      onPressIn={() => pressFeedback(mode)}
      onPress={() => onOpen(debt)}
      style={({ pressed }) => [
        styles.item,
        { paddingVertical: t.space.sm, gap: 2 },
        klasik
          ? [{ marginHorizontal: size.screenGutter, marginBottom: t.space.sm, paddingHorizontal: t.space.md, borderRadius: t.radius.card, borderWidth: t.border.button, borderColor: colors.outline }, raised('neutral', pressed, t.border.button)]
          : [
              { marginHorizontal: size.screenGutter, paddingHorizontal: t.group.pad },
              first && { borderTopLeftRadius: t.group.radius, borderTopRightRadius: t.group.radius },
              last ? { borderBottomLeftRadius: t.group.radius, borderBottomRightRadius: t.group.radius } : styles.divider,
            ],
      ]}
    >
      {({ pressed }) => (
        <>
          <View style={[styles.row, { gap: t.space.sm }]}>
            <AppText variant="bodyStrong" style={styles.flex}>
              {name}
            </AppText>
            <AppText variant="bodyStrong" num>
              {noBreak(formatRupiah(debt.remaining))}
            </AppText>
            {!klasik && <Icon name="chevron-right" size={20} color={colors.onSurfaceVariant} />}
          </View>
          <AppText variant="caption" color="onSurfaceVariant">
            {`${count} transaksi belum lunas`}
          </AppText>
          {pressed && !klasik && <PressOverlay contentColor={colors.onSurface} radius={0} />}
        </>
      )}
    </Pressable>
  );
});

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center' },
  totalRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' },
  totalLabel: { flexGrow: 1 },
  totalAmount: { marginLeft: 'auto' },
  item: { overflow: 'hidden', backgroundColor: colors.surfaceContainerLowest },
  divider: { borderBottomWidth: size.line, borderBottomColor: colors.outlineVariant },
});
