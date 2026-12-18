import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PageList } from '@/components/PageList';
import { ActionButton } from '@/components/ActionButton';
import { AppButton } from '@/components/AppButton';
import { AppHeader } from '@/components/AppHeader';
import { AppText } from '@/components/AppText';
import { DropdownLine } from '@/components/DropdownLine';
import { pressFeedback } from '@/components/feedback';
import { Icon } from '@/components/Icon';
import { contentStyle, infoBoxStyle, useScrollEndSpace } from '@/components/layout';
import { noBreak } from '@/components/noBreak';
import { PelangganDialog } from '@/components/PelangganDialog';
import { PressOverlay } from '@/components/PressOverlay';
import { LoyaltyProfitHelpDialog } from '@/components/ProfitHelpDialog';
import { dayGroupGap, DayBand } from '@/components/RecordRow';
import { useToast } from '@/components/Toast';
import { useFocusData } from '@/components/useFocusData';
import { debtsByCustomer, listPeriods, loyaltyTransactions } from '@/db/loyalitas';
import { getCustomer } from '@/db/pelanggan';
import { formatShortDate } from '@/domain/kalender';
import { dayKey } from '@/domain/laporan-halaman';
import { ANONYMOUS, customerHistory, customerMetrics, groupByMonth, needsProfitHelp, type CustomerTxLine } from '@/domain/loyalitas';
import { periodSentence } from '@/domain/loyalitas-periode';
import { formatRupiah } from '@/domain/rupiah';
import { useAppTheme } from '@/theme/ThemeContext';
import { raised } from '@/theme/raised';
import { colors, size } from '@/theme/tokens';
import { DebtLines, LoyaltyLine, ProfitNotes } from '@/components/LoyaltyParts';

// Spasi tak-terputus: tanggal tidak terpatah di akhir baris ("Lunas 20 Nov" lalu "2026")
// Spasi tak terputus: tanggal tidak terpotong di akhir baris
const date = (when: Date) => formatShortDate(when).replace(/ /g, '\u00A0');

/**
 * Y-04 Detail Pelanggan (Fitur 5 §5.7): nama + [Ubah] di sampingnya (bukan untuk Pembeli Tanpa Nama, Log Q-376), metrik periode, Total
 * hutang + [Lihat hutang] (jalan pintas ke Hutang Pelanggan), riwayat transaksi periode ini berpita per bulan transaksi (Log
 * Q-526): transaksi hutang yang lunas
 * menulis "Transaksi 5 Mar 2026 · Lunas 2 Apr 2026" (Log Q-210), hutang yang belum lunas berlabel "Belum lunas" (juga hutang
 * dari periode lain yang belum lunas, supaya "Keuntungannya Rp… masuk setelah lunas" bisa ditelusuri, Log Q-374). Tekan
 * transaksi → Detail Transaksi (rincian cicilan ada di sana).
 */
export default function DetailPelangganScreen() {
  const { mode, t } = useAppTheme();
  const endSpace = useScrollEndSpace();
  const toast = useToast();
  const { periode, pelanggan } = useLocalSearchParams<{ periode?: string; pelanggan?: string }>();
  const customerId = pelanggan && pelanggan !== 'tanpa-nama' ? pelanggan : null;
  const load = useCallback(() => {
    const period = listPeriods().find((period) => period.id === periode) ?? null;
    const customer = customerId ? getCustomer(customerId) : null;
    if (!period) return null;
    // Hanya transaksi pelanggan ini yang menyentuh periode (Log Q-439)
    const transactions = loyaltyTransactions(period, customerId);
    const metrics = customerMetrics(transactions, period, customer ? [customer] : [], debtsByCustomer()).find((customerMetric) => customerMetric.customerId === customerId) ?? null;
    return { period, customer, metrics, history: groupByMonth(customerHistory(transactions, customerId, period)) };
  }, [periode, customerId]);
  const [data, reload] = useFocusData(load);
  const [editing, setEditing] = useState(false);
  const [isHelpOpen, setHelpOpen] = useState(false);
  if (!data || (customerId && !data.customer)) {
    return (
      <SafeAreaView style={[styles.flex, { backgroundColor: t.screenBackground }]} edges={['left', 'right']}>
        <AppHeader title="Detail Pelanggan" onBack={() => router.back()} />
        <View style={[contentStyle, { padding: size.screenGutter }]}>
          <AppText>Pelanggan atau periode ini sudah tidak ada. Kembali ke Data Pelanggan.</AppText>
        </View>
      </SafeAreaView>
    );
  }
  const { period, customer, metrics, history } = data;
  const name = customer?.name ?? ANONYMOUS;

  return (
    // Latar A, sama dengan daftar lain yang berpita (Log Q-273 e): pita yang menempel di atas tidak tampak berbeda latarnya
    <SafeAreaView style={[styles.flex, { backgroundColor: t.listBackground }]} edges={['left', 'right']}>
      <AppHeader title="Detail Pelanggan" onBack={() => router.back()} />
      <PageList
        data={history}
        keyExtractor={(item) => item.key}
        // Pita bulan menempel di atas saat digulir; indeks +1 karena ListHeaderComponent ikut dihitung sebagai anak pertama
        stickyHeaderIndices={history.flatMap((item, index) => (item.kind === 'month' ? [index + 1] : []))}
        // Android: pita menempel + lepas baris di luar layar membuat aplikasi berhenti (temuan Riwayat 11/11/2026)
        removeClippedSubviews={false}
        initialNumToRender={8}
        // Baris terakhir berhenti di atas bilah navigasi HP (temuan pemilik 07/12/2026, Log Q-525)
        contentContainerStyle={[contentStyle, { padding: size.screenGutter, paddingBottom: endSpace }]}
        ListHeaderComponent={
          <View style={{ gap: t.space.sm, marginBottom: t.space.sm }}>
            {/* Nama + tombol ubah di sampingnya (pemilik 27/11/2026, Log Q-376; dulu tombol lebar [Edit Pelanggan]): ikon sama
                dengan [Ubah] di Kelola Pelanggan & Rencana Belanja; Klasik berlabel "Ubah", Modern ikon saja */}
            <View style={[styles.row, { gap: t.space.sm }]}>
              <AppText variant="section" style={styles.flex}>
                {name}
              </AppText>
              {customer && <ActionButton icon="square-edit-outline" label="Ubah" accessibilityLabel="Ubah data pelanggan" primary onPress={() => setEditing(true)} />}
            </View>
            <AppText num color="onSurfaceVariant">{`${period.name}. ${periodSentence(period)}`}</AppText>
            <View style={[infoBoxStyle, { borderRadius: t.radius.card, padding: t.space.md, gap: t.space.xs }]}>
              {/* Urutan dan nama baris sama dengan kartu Data Pelanggan (Log Q-374): "Keuntungan diterima" (dulu "Total
                  Keuntungan") supaya jelas bukan angka keuntungan Laporan */}
              <LoyaltyLine label="Jumlah Transaksi" value={String(metrics?.count ?? 0)} />
              <LoyaltyLine label="Total Pembelian" value={formatRupiah(metrics?.purchases ?? 0)} />
              <LoyaltyLine label="Keuntungan diterima" value={formatRupiah(metrics?.profit ?? 0)} strong />
              {metrics && <ProfitNotes row={metrics} />}
              {customer && metrics && <DebtLines debt={metrics.debt} pendingProfit={metrics.pendingProfit} />}
            </View>
            {/* Penjelasan cara hitung, sama dengan Data Pelanggan (Log Q-374) */}
            {metrics && needsProfitHelp([metrics]) && (
              <DropdownLine kind="link" icon="information-outline" text="Cara hitung keuntungan" accessibilityLabel="Cara hitung keuntungan" onPress={() => setHelpOpen(true)} />
            )}
            {customer && (metrics?.debt ?? 0) > 0 && (
              <AppButton label="Lihat hutang" icon="notebook-outline" variant="text" navigate edge="end" onPress={() => router.navigate({ pathname: '/t17', params: { pelanggan: customer.id } })} />
            )}
            <AppText variant="section" accessibilityRole="header">
              Riwayat transaksi
            </AppText>
          </View>
        }
        ListEmptyComponent={<AppText color="onSurfaceVariant">Belum ada transaksi di periode ini.</AppText>}
        // Pita per bulan transaksi (pemilik 09/12/2026, Log Q-526); kalimat tanggal di kartu tetap lengkap
        renderItem={({ item, index }) =>
          item.kind === 'month' ? (
            <DayBand title={item.title} attached={mode !== 'klasik'} isFirst={index === 0} />
          ) : (
            <TxRow line={item.line} periodStart={period.start} isLastOfMonth={index === history.length - 1 || history[index + 1].kind === 'month'} />
          )
        }
      />
      {isHelpOpen && <LoyaltyProfitHelpDialog onClose={() => setHelpOpen(false)} />}
      {editing && customer && (
        <PelangganDialog
          mode="ubah"
          customer={customer}
          onSaved={() => {
            setEditing(false);
            reload();
            toast.show('Data pelanggan disimpan. Transaksi lamanya ikut memakai data baru.', 'success');
          }}
          onCancel={() => setEditing(false)}
          onMissing={() => {
            setEditing(false);
            toast.show('Pelanggan ini sudah tidak ada (mungkin baru dihapus).', 'info');
            router.back();
          }}
          onUnchanged={() => {
            setEditing(false);
            toast.show('Tidak ada yang diubah.', 'info');
          }}
        />
      )}
    </SafeAreaView>
  );
}

/**
 * Satu transaksi di riwayat; seluruh baris bisa ditekan → Detail Transaksi. Bentuknya sama dengan baris Riwayat Transaksi
 * (pemilik 09/12/2026, Log Q-529): Modern = satu kartu per bulan bersama pitanya, baris dipisah garis; Klasik = kartu timbul
 * terpisah (yang timbul = bisa ditekan).
 */
function TxRow({ line, periodStart, isLastOfMonth }: { line: CustomerTxLine; periodStart: string; isLastOfMonth: boolean }) {
  const { mode, t } = useAppTheme();
  const klasik = mode === 'klasik';
  // Hutang yang menyeberang batas periode menyebut sisi mana yang di luar periode ini (Log Q-247 B, Q-374)
  const paid = line.paidOffAt ? date(line.paidOffAt) : '';
  const side = dayKey(line.createdAt) < periodStart ? 'sebelum' : 'sesudah';
  // Bagian tanggal transaksi + status hutang. Status menempel ke "·" di depannya (spasi tak-terputus), jadi bila tidak muat
  // sebaris, "· Lunas 6 Des 2026" turun bersama (pemilik 10/12/2026, Log Q-530). Lunas hijau, Belum lunas merah
  const [made, status] =
    line.place === 'pendingOutside'
      ? [`Transaksi ${date(line.createdAt)} (${side} periode ini)`, 'Belum\u00A0lunas']
      : line.open
        ? [date(line.createdAt), 'Belum\u00A0lunas']
        : line.place === 'fromEarlier'
          ? [`Transaksi ${date(line.createdAt)} (sebelum periode ini)`, `Lunas\u00A0${paid}`]
          : line.place === 'paidLater'
            ? [`Transaksi ${date(line.createdAt)}`, `Lunas\u00A0${paid} (sesudah periode ini)`]
            : line.paidOffAt
              ? [`Transaksi ${date(line.createdAt)}`, `Lunas\u00A0${paid}`]
              : [date(line.createdAt), null];
  const when = status ? `${made} · ${status}` : made;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${line.number}, ${when}, ${formatRupiah(line.total)}`}
      onPressIn={() => pressFeedback(mode)}
      onPress={() => router.navigate({ pathname: '/t13', params: { id: line.id } })}
      // Klasik: kartu timbul berbingkai tegas, tanpa › (Log Q-449). Modern: baris di dalam kartu bulan; baris terakhir menutup
      // kartu dengan sudut bulat bawah dan jarak ke pita berikutnya (sama dengan RecordRow)
      style={({ pressed }) => [
        styles.tx,
        { gap: 2 },
        klasik
          ? [{ borderRadius: t.radius.card, padding: t.space.md, marginBottom: t.space.sm, borderWidth: t.border.card, borderColor: colors.outline }, raised('neutral', pressed)]
          : [
              { paddingHorizontal: t.group.pad, paddingVertical: t.space.md },
              isLastOfMonth ? { borderBottomLeftRadius: t.group.radius, borderBottomRightRadius: t.group.radius, marginBottom: dayGroupGap(t) } : styles.divider,
            ],
      ]}
    >
      {({ pressed }) => (
        <>
          <View style={[styles.row, { gap: t.space.sm }]}>
            <AppText num color={line.open ? 'error' : 'onSurfaceVariant'} style={styles.flex}>
              {noBreak(made)}
              {status && <AppText num color={line.open ? 'error' : 'success'}>{` ·\u00A0${status}`}</AppText>}
            </AppText>
            {!klasik && <Icon name="chevron-right" size={22} color={colors.onSurfaceVariant} />}
          </View>
          <View style={[styles.row, { gap: t.space.sm }]}>
            {/* Total selalu utuh; keterangan keuntungan yang turun baris bila tidak muat (dulu "Rp670.00" lalu "0", Log Q-525) */}
            <AppText variant="bodyStrong" num>
              {formatRupiah(line.total)}
            </AppText>
            {/* Hutang belum lunas: keuntungannya belum diterima, ditulis kecil (Log Q-232; pemilik 17/11/2026 tetap perlu) */}
            <AppText num variant={line.open || line.place === 'paidLater' ? 'caption' : 'body'} color="onSurfaceVariant" style={styles.profit}>
              {line.open
                ? `Keuntungan ${formatRupiah(line.profit)} setelah lunas`
                : line.place === 'paidLater'
                  ? `Keuntungan ${formatRupiah(line.profit)} di periode lunasnya`
                  : `Keuntungan ${formatRupiah(line.profit)}`}
            </AppText>
          </View>
          {pressed && <PressOverlay contentColor={colors.onSurface} radius={klasik ? t.radius.card : 0} />}
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  profit: { flex: 1, textAlign: 'right' },
  tx: { backgroundColor: colors.surfaceContainerLowest, overflow: 'hidden' },
  divider: { borderBottomWidth: size.line, borderBottomColor: colors.outlineVariant },
});

