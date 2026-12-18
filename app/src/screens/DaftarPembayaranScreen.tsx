import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PageList } from '@/components/PageList';
import { AppHeader } from '@/components/AppHeader';
import { AppText } from '@/components/AppText';
import { contentStyle } from '@/components/layout';
import { PeriodBar } from '@/components/PeriodBar';
import { DayBand, RecordRow } from '@/components/RecordRow';
import { ReportCard, ReportRow } from '@/components/ReportParts';
import { useActiveLoyaltyPeriod } from '@/components/useActiveLoyaltyPeriod';
import { useFocusData } from '@/components/useFocusData';
import { debtPaymentLines, qrisFeeLines, type DebtPaymentLine, type QrisFeeLine } from '@/db/laporan-data';
import { paymentLabel } from '@/domain/hutang';
import { dayKey } from '@/domain/laporan-halaman';
import { NO_CUSTOMER_LABEL } from '@/domain/pelanggan';
import { dayTitle, timeText } from '@/domain/riwayat';
import { formatRupiah } from '@/domain/rupiah';
import { useAppTheme } from '@/theme/ThemeContext';
import { size } from '@/theme/tokens';
import { ACCOUNT_LABEL } from '@/domain/arus-kas';
import type { PeriodParams } from '@/components/PeriodBar';
import { periodFromParams } from '@/components/reportPeriod';

/** Isi halaman: uang muka hutang, pembayaran hutang (cicilan), atau biaya QRIS (MDR) setiap pembayaran QRIS. */
type ListKind = 'DP' | 'CICILAN' | 'MDR';

type Item = { kind: 'day'; key: string; title: string } | { kind: 'row'; key: string; line: DebtPaymentLine | QrisFeeLine };

const TITLE: Record<ListKind, string> = { DP: 'Uang Muka Hutang', CICILAN: 'Pembayaran Hutang', MDR: 'Rincian Biaya QRIS' };

/**
 * Daftar Pembayaran (L-08), periode bisa diganti di sini (sama dengan halaman rincian Laporan). Tekan baris → Detail
 * Transaksi. Jumlahnya selalu = baris asalnya, jadi setiap angka Laporan bisa dirunut:
 * - `?macam=dp|cicilan&akun=TUNAI|QRIS` (Log Q-228 A), dari Rincian Uang Masuk → [Lihat pembayaran]: setiap uang muka /
 *   pembayaran hutang satu akun, berketerangan "Uang muka hutang" / "Cicilan ke-n"; pembayaran yang melunasi diberi
 *   badge "Lunas" di samping nomor transaksi.
 * - `?macam=mdr` (Log Q-231), dari Rincian Beban → Biaya QRIS (MDR) [Lihat rincian]: setiap pembayaran QRIS (penjualan,
 *   uang muka, cicilan) dengan biaya MDR yang tersimpan saat dibayar.
 */
export default function DaftarPembayaranScreen() {
  const params = useLocalSearchParams<PeriodParams & { akun?: string; macam?: string }>();
  const account = params.akun === 'QRIS' || params.macam === 'mdr' ? 'QRIS' : 'TUNAI';
  const kind: ListKind = params.macam === 'dp' ? 'DP' : params.macam === 'mdr' ? 'MDR' : 'CICILAN';
  const active = useActiveLoyaltyPeriod();
  const { period, custom, from, to } = periodFromParams(params, active);
  // Isi dibuat ulang saat periode berubah (key), jadi fungsi baca cukup dibuat sekali per periode
  return (
    <PaymentList
      key={`${account}-${kind}-${from.getTime()}-${to.getTime()}`}
      account={account}
      kind={kind}
      from={from}
      to={to}
      periodBar={<PeriodBar line period={period} custom={custom} active={active} from={from} to={to} onChange={(value) => router.setParams(value)} />}
    />
  );
}

const isFeeLine = (line: DebtPaymentLine | QrisFeeLine): line is QrisFeeLine => 'isSale' in line;

/** Keterangan baris: jenis pembayarannya; di Rincian Biaya QRIS ditambah biayanya ("Penjualan · biaya Rp280"). */
function lineNote(line: DebtPaymentLine | QrisFeeLine): string {
  if (!isFeeLine(line)) return paymentLabel(line);
  const what = line.isSale ? 'Penjualan' : paymentLabel(line);
  return `${what} · biaya ${formatRupiah(line.fee)}`;
}

function PaymentList({ account, kind, from, to, periodBar }: { account: 'TUNAI' | 'QRIS'; kind: ListKind; from: Date; to: Date; periodBar: React.ReactNode }) {
  const { mode, t } = useAppTheme();
  const [load] = useState(() => (): (DebtPaymentLine | QrisFeeLine)[] => (kind === 'MDR' ? qrisFeeLines(from, to) : debtPaymentLines(from, to, account, kind)));
  const [lines] = useFocusData(load);
  const now = new Date();

  // Pita tanggal di depan setiap hari baru (urutan tetap: terbaru di atas), sama dengan Riwayat Transaksi
  const items: Item[] = [];
  let currentDay = '';
  for (const line of lines) {
    const key = dayKey(line.paidAt);
    if (key !== currentDay) {
      currentDay = key;
      items.push({ kind: 'day', key: `d|${key}`, title: dayTitle(line.paidAt, now) });
    }
    items.push({ kind: 'row', key: line.id, line });
  }
  const amountTotal = lines.reduce((sum, line) => sum + line.amount, 0);
  const feeTotal = lines.reduce((sum, line) => sum + line.fee, 0);

  return (
    // Latar A tetap, sama dengan Riwayat Transaksi (pemilik 18/11/2026, Log Q-273 e)
    <SafeAreaView style={[styles.flex, { backgroundColor: t.listBackground }]} edges={['left', 'right', 'bottom']}>
      <AppHeader title={TITLE[kind]} onBack={() => router.back()} />
      <PageList
        data={items}
        keyExtractor={(item) => item.key}
        // Indeks +1: ListHeaderComponent (periode + total) ikut dihitung sebagai anak pertama daftar
        stickyHeaderIndices={items.flatMap((item, index) => (item.kind === 'day' ? [index + 1] : []))}
        // Android: pita menempel + "lepas baris di luar layar" membuat aplikasi berhenti ("addViewAt failed", temuan di
        // Riwayat 11/11/2026), jadi dimatikan; isi daftar per periode tidak panjang
        removeClippedSubviews={false}
        initialNumToRender={10}
        contentContainerStyle={[contentStyle, { paddingBottom: t.space.xl }]}
        ListHeaderComponent={
          // Jarak atas & periode ↔ kartu kecil; jarak ke pita tanggal pertama diberi pita itu sendiri (Log Q-298)
          <View style={{ paddingHorizontal: size.screenGutter, paddingTop: t.space.sm, paddingBottom: t.space.xs, gap: t.space.sm }}>
            {periodBar}
            <ReportCard grouped>
              {kind === 'MDR' ? (
                <>
                  <ReportRow label="Total biaya QRIS (MDR)" value={formatRupiah(feeTotal)} strong />
                  {/* Asal angka (pemilik 14/11/2026, Log Q-231): biaya dihitung dari setiap pembayaran QRIS saat dibayar */}
                  <AppText variant="caption">
                    Dari {lines.length} pembayaran QRIS senilai {formatRupiah(amountTotal)}, dihitung saat dibayar.
                  </AppText>
                </>
              ) : (
                <>
                  <ReportRow label={kind === 'DP' ? 'Total uang muka' : 'Total pembayaran hutang'} value={formatRupiah(amountTotal)} strong />
                  <AppText variant="caption">
                    {lines.length} pembayaran ke {ACCOUNT_LABEL[account]}
                  </AppText>
                </>
              )}
            </ReportCard>
          </View>
        }
        ListEmptyComponent={
          <AppText color="onSurfaceVariant" style={{ paddingHorizontal: size.screenGutter }}>
            Tidak ada pembayaran di periode ini.
          </AppText>
        }
        renderItem={({ item, index }) =>
          item.kind === 'day' ? (
            <DayBand title={item.title} attached={mode !== 'klasik'} inset={size.screenGutter} />
          ) : (
            <RecordRow
              time={timeText(item.line.paidAt)}
              number={item.line.number}
              numberBadge={item.line.isPayoff ? 'paidOff' : undefined}
              name={item.line.customerName ?? NO_CUSTOMER_LABEL}
              amount={formatRupiah(item.line.amount)}
              note={lineNote(item.line)}
              accessibilityLabel={`${timeText(item.line.paidAt)}, ${item.line.number}, ${item.line.customerName ?? NO_CUSTOMER_LABEL}, ${formatRupiah(item.line.amount)}, ${lineNote(item.line)}${item.line.isPayoff ? ', lunas' : ''}. Buka transaksinya`}
              onPress={() => router.navigate({ pathname: '/t13', params: { id: item.line.transactionId } })}
              lastOfDay={index === items.length - 1 || items[index + 1].kind === 'day'}
            />
          )
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
});
