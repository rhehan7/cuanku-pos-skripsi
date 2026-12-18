import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { preview } from '@/build/preview';
import { AppHeader } from '@/components/AppHeader';
import { ActionSheet } from '@/components/Sheet';
import { AppText } from '@/components/AppText';
import { InfoText } from '@/components/InfoText';
import { contentStyle } from '@/components/layout';
import { keepUnits, noBreak } from '@/components/noBreak';
import { PeriodBar, type PeriodParams } from '@/components/PeriodBar';
import { historyPeriodParams, paramsOf, periodFromParams, shortDay } from '@/components/reportPeriod';
import { useActiveLoyaltyPeriod } from '@/components/useActiveLoyaltyPeriod';
import { ReportProfitHelpDialog, reportHelpLabel } from '@/components/ProfitHelpDialog';
import { DetailLink, HelpLink, ReportCard, ReportRow, ReportRule, type ReportKind } from '@/components/ReportParts';
import { SalesChart } from '@/components/SalesChart';
import { useFocusData } from '@/components/useFocusData';
import { reportSource } from '@/db/laporan-data';
import { stockValueList } from '@/db/stok';
import { lossReason, profitLossRows } from '@/domain/laba-rugi';
import { buildReport, dayKey, salesSeries } from '@/domain/laporan-halaman';
import { formatStock } from '@/domain/produk';
import { formatMinusRupiah, formatRupiah } from '@/domain/rupiah';
import { FirstScreenSections } from '@/components/FirstScreenSections';
import { useAfterTransition } from '@/components/useAfterTransition';
import { IS_MEASURING, mark, measure } from '@/build/ukur';
import { useAppTheme } from '@/theme/ThemeContext';
import { colors, size } from '@/theme/tokens';
import { useStoreLink } from '@/sync/StoreLink';

/** Baris pratinjau di halaman utama; selebihnya di halaman rincian lewat [Lihat semua]. */
const PREVIEW = 3;

/**
 * L-01 Laporan (Fitur 3 §3.1–§3.6; keputusan pemilik 10–11/11/2026, Log Q-194–Q-199): pilihan periode, Ringkasan (3 angka
 * besar berbahasa sehari-hari), lalu kelompok Penjualan (dengan grafik per hari), Laba Rugi, Arus Kas, dan tombol catat.
 * Periode disimpan di alamat halaman, jadi kembali dari halaman rincian tetap di periode yang sama.
 */
export default function LaporanScreen() {
  const { t } = useAppTheme();
  const params = useLocalSearchParams<PeriodParams & { stok?: string }>();
  const active = useActiveLoyaltyPeriod();
  const { period, custom, from, to } = periodFromParams(params, active);
  // Alat pratinjau: menambah data contoh lalu membaca ulang isi Laporan (key berubah)
  const [tick, setTick] = useState(0);
  // [+ Catat] (pemilik 17/11/2026, Log Q-264): satu tombol yang membuka pilihan Catat Pengeluaran / Catat Pemasukan /
  // Pindah Uang; periode Laporan ikut dibawa ke halaman catat. Sejak 28/11/2026 (Log Q-391) di header, bukan tombol
  // melayang: jarang dipakai dibanding membaca Laporan, dan tombol melayang menutupi isi kartu
  const [catatOpen, setCatatOpen] = useState(false);
  // Kartu di bawah layar pertama (Laba Rugi, Arus Kas, Stok Barang) digambar setelah animasi masuk selesai, supaya halaman
  // langsung bergeser saat menu Laporan ditekan (pemilik 01/12/2026: "agak sedikit lambat/lag", Log Q-439). Dibaca di
  // tingkat halaman, bukan di isi per periode: mengganti periode langsung menampilkan semua kartu tanpa jeda
  const isAfterTransition = useAfterTransition();
  // Alat ukur (build EXPO_PUBLIC_UKUR=1 saja): mulai menggambar halaman dan saat tergambar pertama kali
  if (IS_MEASURING) mark('laporan: mulai gambar');
  useEffect(() => mark('laporan: selesai gambar pertama'), []);
  const catat = (jenis: string) => {
    setCatatOpen(false);
    router.navigate({ pathname: '/l07', params: { ...paramsOf(period, custom), jenis } });
  };

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: t.listBackground }]} edges={['left', 'right', 'bottom']}>
      <AppHeader
        title="Laporan"
        onBack={() => router.back()}
        action={{ icon: 'plus', label: 'Catat', accessibilityLabel: 'Catat uang', ambiguous: true, onPress: () => setCatatOpen(true) }}
      />
      <ScrollView contentContainerStyle={[contentStyle, { padding: size.screenGutter, gap: t.space.lg, paddingBottom: 48 }]}>
        {/* Jarak ke Ringkasan = space.md, lebih pendek dari jarak antarbagian (pemilik 18/11/2026, Log Q-273 c) */}
        <View style={{ marginBottom: t.space.md - t.space.lg }}>
          <PeriodBar period={period} custom={custom} active={active} from={from} to={to} onChange={(value) => router.setParams(value)} />
        </View>
        {/* Isi dibuat ulang saat periode berubah (key), sehingga data periode baru langsung dibaca tanpa salinan di state */}
        <ReportBody
          key={`${from.getTime()}-${to.getTime()}-${tick}`}
          from={from}
          to={to}
          params={paramsOf(period, custom)}
          stockOnTop={params.stok === 'atas'}
          isFullShown={isAfterTransition}
        />
        {/* Alat pratinjau: hanya di build pengembangan (Log Q-378) */}
        {preview && <preview.LaporanPreview onChanged={() => setTick((current) => current + 1)} />}
      </ScrollView>
      {catatOpen && (
        <ActionSheet
          visible
          title="Catat uang"
          onClose={() => setCatatOpen(false)}
          actions={[
            { label: 'Catat Pengeluaran', icon: 'cash-minus', onPress: () => catat('pengeluaran') },
            { label: 'Catat Pemasukan', icon: 'cash-plus', onPress: () => catat('pemasukan') },
            { label: 'Pindah Uang', icon: 'swap-horizontal', onPress: () => catat('pindah') },
          ]}
        />
      )}
    </SafeAreaView>
  );
}

/**
 * `stockOnTop` = pembanding UAT L-01 (pemilik 20/11/2026, Log Q-332): kartu Stok Barang tepat di bawah Ringkasan, bukan di
 * akhir; dibuka dari halaman Pembanding UAT dengan `?stok=atas` (tetap terbawa saat periode diganti).
 */
function ReportBody({ from, to, params, stockOnTop, isFullShown }: { from: Date; to: Date; params: PeriodParams; stockOnTop: boolean; isFullShown: boolean }) {
  const { mode, t } = useAppTheme();
  const klasik = mode === 'klasik';
  const { link } = useStoreLink();
  // Butir pembanding Loyalitas di dialog cara hitung hanya bila fitur Loyalitas aktif (Log Q-374)
  const loyaltyOn = !link || link.features.loyalitas;
  const [isHelpOpen, setHelpOpen] = useState(false);
  // Dibaca saat dibuat dan dibaca ulang saat halaman tampil lagi (mis. kembali dari Catat Pengeluaran)
  // Bergantung pada nilai waktunya (angka), bukan objek Date: halaman induk membuat Date baru setiap kali digambar ulang
  // (mis. saat animasi masuk selesai), dan fungsi baca yang "berubah" membuat seluruh data dibaca ulang (±170 ms dengan data
  // setahun, ditemukan alat ukur 01/12/2026, Log Q-439). Isi ini sudah dibuat ulang (key) bila periodenya berganti
  const fromTime = from.getTime();
  const toTime = to.getTime();
  const load = useCallback(() => {
    const start = new Date(fromTime);
    const end = new Date(toTime);
    const source = measure('laporan: semua bacaan', () => reportSource(start, end));
    return measure('laporan: hitung (buildReport)', () => buildReport(source, start, end));
  }, [fromTime, toTime]);
  const [report] = useFocusData(load);
  const { summary, days, products, cash } = report;
  const open = (pathname: string, extra: Record<string, string> = {}) => router.navigate({ pathname: pathname as never, params: { ...params, ...extra } });
  const series = salesSeries(days, from, to);
  const net = report.profit.netProfit;
  // Periode yang mencakup hari ini → saldo laci = sekarang; periode lampau → saldo pada akhir hari terakhirnya (Log Q-200)
  // Waktu dibaca sekali saat isi dibuat (isi dibuat ulang setiap periode berganti), supaya tampilan tetap murni
  const [openedAt] = useState(() => Date.now());
  const last = new Date(to.getFullYear(), to.getMonth(), to.getDate() - 1);
  // Uang toko = Kas Tunai + Saldo QRIS (pemilik 17/11/2026, Log Q-235 A); angka laci tetap ditulis kecil di bawahnya untuk
  // dicocokkan saat menghitung uang di laci
  const moneyLabel = to.getTime() > openedAt ? 'Uang toko sekarang' : `Uang toko pada akhir ${shortDay(dayKey(last))}`;
  const drawer = cash.accounts.TUNAI.closing;
  const qrisBalance = cash.accounts.QRIS.closing;
  const rows = profitLossRows(report.profit, klasik);
  // Ikon judul kartu Untung Rugi (Q-278): warnanya mengikuti hasil bersih periode (rugi = merah, tanda perhatian)
  const profitKind: ReportKind = net < 0 ? 'loss' : 'profit';
  // Stok Barang (pemilik 20/11/2026, Log Q-329): modal yang tertanam di barang. Kartu sendiri di akhir, bukan di Ringkasan:
  // Ringkasan menjawab tiga pertanyaan periode (Q-199), sedangkan angka ini keadaan saat ini dan bukan uang

  return (
    <>
      {/* Kartu yang terlihat di layar pertama digambar langsung (diukur, untuk ukuran layar apa pun); sisanya setelah animasi
          masuk selesai (pemilik 01/12/2026, Log Q-439). Ganti periode: semua langsung tampil (status halaman) */}
      <FirstScreenSections
        gap={t.space.lg}
        isPageReady={isFullShown}
        sections={[
          // Ringkasan (Log Q-199): tiga pertanyaan utama pemilik, terjawab tanpa menggulir
          { key: 'ringkasan', node: (
          <ReportCard title="Ringkasan">
            <BigNumber label="Penjualan" value={formatRupiah(summary.sales)} />
            <ReportRule />
            {/* Nama tetap; minus → "−Rp…" merah + alasannya (Log Q-202; nama berganti "Rugi bersih" Q-200 dibatalkan) */}
            <BigNumber
              label="Untung / rugi bersih"
              value={signedRupiah(net)}
              tone={net > 0 ? 'success' : net < 0 ? 'error' : undefined}
              // "Kok bisa rugi padahal penjualannya besar?": penyebabnya ditulis dengan angkanya (Log Q-201)
              note={lossReason(report.profit) ?? undefined}
            />
            <ReportRule />
            {/* Laci/saldo bisa minus bila uang keluar tercatat lebih banyak dari yang masuk: tanda − sama dengan baris lain */}
            <BigNumber label={moneyLabel} value={signedRupiah(drawer + qrisBalance)} sub={`Di laci ${signedRupiah(drawer)} · Saldo QRIS ${signedRupiah(qrisBalance)}`} />
          </ReportCard>
          ) },
          // Pembanding UAT L-01 (Log Q-332): Stok Barang tepat di bawah Ringkasan
          stockOnTop ? { key: 'stok', node: <StockValueCard /> } : null,
          { key: 'penjualan', node: (
          <ReportCard title="Penjualan" kind="sales">
            <ReportRow label="Total penjualan" value={formatRupiah(summary.sales)} strong />
            <ReportRow label="Jumlah transaksi" value={String(summary.count)} />
            {summary.count === 0 ? (
              <AppText color="onSurfaceVariant">Belum ada penjualan di periode ini.</AppText>
            ) : (
              <>
                {series && (
                  <>
                    <ReportRule />
                    {/* Periode panjang dikelompokkan per minggu/bulan/tahun supaya batangnya tetap terbaca (Log Q-200) */}
                    <AppText variant="bodyStrong">Penjualan per {series.unit}</AppText>
                    <SalesChart key={series.unit} unit={series.unit} bars={series.bars} />
                    {days.length > 1 && <DetailLink label="Lihat daftar per hari" onPress={() => open('/l03', { jenis: 'harian' })} />}
                  </>
                )}
                <ReportRule />
                <AppText variant="bodyStrong">Produk terjual</AppText>
                {products.slice(0, PREVIEW).map((product) => (
                  <ReportRow key={product.productId} label={keepUnits(`${product.name} · ${formatStock({ unit: product.unit, stock: product.qty })}`)} value={formatRupiah(product.sales)} indent />
                ))}
                <DetailLink
                  label={products.length > PREVIEW ? `Lihat semua ${products.length} produk` : 'Lihat produk terjual'}
                  onPress={() => open('/l03', { jenis: 'produk' })}
                />
              </>
            )}
            {/* Riwayat Transaksi terfilter periode yang sama, termasuk periode pilihan (§3.3, Log Q-197 g) */}
            <DetailLink
              label="Lihat transaksi"
              onPress={() =>
                router.navigate({ pathname: '/t12', params: historyPeriodParams(params, from, to) })
              }
            />
          </ReportCard>
          ) },
          { key: 'laba-rugi', node: (
          <ReportCard title={klasik ? 'Untung Rugi (laba rugi)' : 'Laba Rugi'} kind={profitKind}>
            {rows.map((row, i) => (
              <View key={row.detail ?? i} style={{ gap: 2 }}>
                <ReportRow label={row.label} sub={row.official} value={row.amount} strong={row.strong} note={row.note} tone={row.tone} />
                {/* Rp0 tidak punya rincian: tautan disembunyikan (usulan AI, Log Q-197) */}
                {row.detail && row.amount !== 'Rp0' && (
                  <DetailLink label="Lihat rincian" accessibilityLabel={`Lihat rincian ${row.label}`} onPress={() => open('/l04', { jenis: row.detail as string })} />
                )}
                {/* Garis setelah Untung/Laba kotor: memisahkan hasil dari baris pengurang berikutnya (temuan pemilik 11/11/2026) */}
                {row.strong && i < rows.length - 1 && <ReportRule />}
              </View>
            ))}
            {/* Cara hitung untung/laba (pemilik 27/11/2026, Log Q-374): laba diakui saat barang terjual (dasar akrual, SAK EMKM),
                berbeda dengan Loyalitas yang menghitung keuntungan hutang setelah lunas; selalu ada karena berlaku untuk semua
                periode (juga menjawab "kenapa laba tidak sama dengan uang di laci") */}
            <HelpLink label={reportHelpLabel(klasik)} onPress={() => setHelpOpen(true)} />
          </ReportCard>
          ) },
          // "(arus kas)" disambung spasi tak-terputus: di HP 360 judul + ikon turun baris utuh, bukan "(arus" lalu "kas)"
          { key: 'arus-kas', node: (
          <ReportCard title={klasik ? 'Uang Masuk & Keluar (arus kas)' : 'Arus Kas'} kind="money">
            {/* Jarak antarakun lebih lega dari jarak baris kartu: nama "Saldo QRIS" tidak terbaca sebagai bagian kotak Kas Tunai
                (temuan pemilik 17/11/2026, Log Q-266) */}
            <View style={{ gap: t.space.lg }}>
              <AccountCard title="Kas Tunai (uang di laci)" flow={cash.accounts.TUNAI} klasik={klasik} />
              <AccountCard title="Saldo QRIS" flow={cash.accounts.QRIS} klasik={klasik} />
            </View>
            {/* Dua tautan bertumpuk: Modern menempel tanpa jarak seperti tautan Loyalitas (audit jarak 06/12/2026, Log Q-504);
                Klasik tetap 2 dp karena tombolnya berbingkai timbul */}
            <View style={{ gap: klasik ? 2 : 0 }}>
              <DetailLink label="Rincian uang masuk" onPress={() => open('/l05', { jenis: 'masuk' })} />
              <DetailLink label="Rincian uang keluar" onPress={() => open('/l06', { jenis: 'keluar' })} />
            </View>
            <ReportRule />
            <ReportRow label="Piutang (hutang pelanggan)" value={formatRupiah(cash.receivable)} strong />
            {cash.receivable > 0 && <DetailLink label="Lihat hutang" onPress={() => router.navigate('/t16')} />}
          </ReportCard>
          ) },
          stockOnTop ? null : { key: 'stok', node: <StockValueCard /> },
        ].filter((section) => section !== null)}
      />
      {isHelpOpen && <ReportProfitHelpDialog klasik={klasik} loyaltyOn={loyaltyOn} onClose={() => setHelpOpen(false)} />}
    </>
  );
}

/** Rupiah bertanda minus tipografi (−) bila negatif, sama dengan baris Laba Rugi dan Arus Kas. */
const signedRupiah = (amount: number) => (amount < 0 ? formatMinusRupiah(-amount) : formatRupiah(amount));

/**
 * Satu angka besar di Ringkasan: nama di atas, angka besar di bawahnya, berwarna bila untung (hijau) / rugi (merah).
 * `note`: penjelasan singkat di bawah angka (mis. alasan rugi). `sub`: rincian angkanya (teks kecil).
 */
function BigNumber({ label, value, tone, note, sub }: { label: string; value: string; tone?: 'success' | 'error'; note?: string; sub?: string }) {
  const { t } = useAppTheme();
  return (
    <View style={{ gap: 2, paddingVertical: t.space.xs }}>
      <AppText color="onSurfaceVariant">{label}</AppText>
      <AppText variant="amount" num color={tone ?? 'onSurface'}>
        {noBreak(value)}
      </AppText>
      {/* Rincian angka (teks kecil abu-abu, bukan ⓘ: bukan penjelasan "kenapa"), mis. uang di laci dan saldo QRIS */}
      {sub ? (
        <AppText variant="caption" num>
          {sub}
        </AppText>
      ) : null}
      {/* Informasi tambahan bertanda ⓘ, sama dengan keterangan di bawah kolom isian */}
      {note ? (
        <View style={{ marginTop: t.space.xs }}>
          <InfoText size="body">{note}</InfoText>
        </View>
      ) : null}
    </View>
  );
}

/**
 * Stok Barang (pemilik 20/11/2026, Log Q-329): modal yang tertanam di barang, keadaan saat ini (tidak mengikuti periode).
 * Membaca nilai stoknya sendiri, jadi baru dihitung saat kartunya tampil (setelah animasi masuk, Log Q-439).
 */
function StockValueCard() {
  const [{ total: stockValue }] = useFocusData(stockValueList);
  return (
    <ReportCard title="Stok Barang" kind="stock">
      <ReportRow label="Nilai stok barang saat ini" value={formatRupiah(stockValue)} strong />
      <AppText variant="caption">Harga modal semua stok di toko. Tidak mengikuti periode.</AppText>
      {/* Rincian per produk (pemilik 20/11/2026, Log Q-333): angka bisa dicek asalnya seperti angka Laporan lain, dan
          terlihat produk mana yang paling banyak menahan modal */}
      {stockValue > 0 && <DetailLink label="Lihat rincian per produk" onPress={() => router.navigate('/l09')} />}
    </ReportCard>
  );
}

/** Kartu satu akun (Q-194 h): Saldo Awal, Uang Masuk, Uang Keluar, Saldo Akhir; Klasik berbahasa sehari-hari (Q-199). */
function AccountCard({ title, flow, klasik }: { title: string; flow: { opening: number; in: number; out: number; closing: number }; klasik: boolean }) {
  const { t } = useAppTheme();
  const minus = (amount: number) => (amount === 0 ? formatRupiah(0) : formatMinusRupiah(amount));
  // Nama akun di ATAS kotaknya (pemilik 11/11/2026, Log Q-202), sama dengan judul kartu: kotak berisi angka saja
  return (
    <View style={{ gap: t.space.xs }}>
      <AppText variant="bodyStrong">{title}</AppText>
      <View style={[styles.account, { borderRadius: t.radius.button, padding: t.space.sm, gap: 2 }]}>
        <ReportRow label={klasik ? 'Uang di awal periode' : 'Saldo awal'} value={signedRupiah(flow.opening)} />
        <ReportRow label="Uang masuk" value={formatRupiah(flow.in)} />
        <ReportRow label="Uang keluar" value={minus(flow.out)} />
        <ReportRow label={klasik ? 'Uang di akhir periode' : 'Saldo akhir'} value={signedRupiah(flow.closing)} strong />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  account: { borderWidth: size.line, borderColor: colors.outlineVariant },
});
