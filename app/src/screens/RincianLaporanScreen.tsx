import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PageList } from '@/components/PageList';
import { ActionButton } from '@/components/ActionButton';
import { AppHeader } from '@/components/AppHeader';
import { AppText } from '@/components/AppText';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { contentStyle } from '@/components/layout';
import { noBreak } from '@/components/noBreak';
import { DetailLink, ReportCard, ReportRow, ReportRule } from '@/components/ReportParts';
import { useToast } from '@/components/Toast';
import { useFocusData } from '@/components/useFocusData';
import { useOwnerPin } from '@/components/useOwnerPin';
import { cancelCashEntry, cashEntriesBetween, type CashEntryRow } from '@/db/catatan-kas';
import { adjustmentDetails, reportSource } from '@/db/laporan-data';
import { cancelPurchase, purchaseCancelPreview, purchaseLines, type PurchaseCancelPreview, type PurchaseLine } from '@/db/pembelian';
import { purchaseCancelReason } from '@/domain/batal-barang-masuk';
import { isOperating } from '@/domain/catatan-kas';
import { adjustmentRupiah, isAdjustment } from '@/domain/laba-rugi';
import { buildReport, dayKey } from '@/domain/laporan-halaman';
import { productsReconciliation, totalsHppPerProduct } from '@/domain/laporan';
import { dayTitle } from '@/domain/riwayat';
import { formatStock } from '@/domain/produk';
import { cashBreakdown, combinedTotals, entryLabel, lineTotal, type BreakdownLine } from '@/domain/rincian-kas';
import { formatRupiah } from '@/domain/rupiah';
import { formatTanggalPanjang } from '@/domain/tanggal';
import { useAppTheme } from '@/theme/ThemeContext';
import { colors, size } from '@/theme/tokens';
import { ACCOUNT_LABEL } from '@/domain/arus-kas';
import { PeriodBar } from '@/components/PeriodBar';
import { dayGroupGap, DayBand } from '@/components/RecordRow';
import type { PeriodParams } from '@/components/PeriodBar';
import { historyPeriodParams, paramsOf, periodFromParams, shortDay } from '@/components/reportPeriod';
import { useActiveLoyaltyPeriod } from '@/components/useActiveLoyaltyPeriod';

type Jenis = 'harian' | 'produk' | 'hpp' | 'beban' | 'penyesuaian' | 'masuk' | 'keluar' | 'pembelian';

const TITLES: Record<Jenis, string> = {
  harian: 'Penjualan per Hari',
  produk: 'Produk Terjual',
  hpp: 'Rincian HPP',
  beban: 'Rincian Beban',
  penyesuaian: 'Rincian Penyesuaian',
  masuk: 'Rincian Uang Masuk',
  keluar: 'Rincian Uang Keluar',
  pembelian: 'Rincian Pembelian',
};

const REASON: Record<string, string> = {
  PEMBERIAN_SAMPEL: 'Pemberian sampel',
  KOREKSI_STOK: 'Koreksi stok',
  LAINNYA: 'Lainnya',
  BARANG_RUSAK: 'Barang rusak',
  BARANG_HILANG: 'Barang hilang',
  SELISIH_BATAL_BARANG_MASUK: 'Selisih batal Barang Masuk',
};

const MINUS = '−';

/** Satu baris daftar rincian. `entry` = catatan kas yang bisa dibatalkan dari baris ini. */
interface Line {
  key: string;
  label: string;
  sub?: string;
  value: string;
  note?: string;
  muted?: boolean;
  entry?: CashEntryRow;
  /** Barang Masuk yang bisa dibatalkan dari baris ini (Rincian Pembelian). */
  purchase?: PurchaseLine;
  /** Judul kelompok (mis. sumber pembelian), bukan baris data. */
  heading?: boolean;
  /** Pita tanggal di atas kelompok baris satu hari (sama dengan Riwayat Transaksi, Log Q-199). */
  day?: boolean;
  /** Tautan rincian di bawah baris, mis. Biaya QRIS (MDR) → [Lihat rincian] (Log Q-231). */
  more?: { label: string; onPress: () => void };
}

/** Baris-baris yang dikelompokkan per hari: pita tanggal di depan setiap hari baru (urutan tetap, terbaru di atas). */
function withDays<T>(items: readonly T[], dateOf: (item: T) => Date, toLine: (item: T) => Line, now: Date): Line[] {
  const out: Line[] = [];
  let current = '';
  for (const reportItem of items) {
    const itemDate = dateOf(reportItem);
    const key = dayKey(itemDate);
    if (key !== current) {
      current = key;
      out.push({ key: `d|${key}`, label: dayTitle(itemDate, now), value: '', day: true });
    }
    out.push(toLine(reportItem));
  }
  return out;
}

/**
 * Halaman rincian Laporan (§3.3–§3.5, §3.7), dibuka dari L-01 dengan periode yang sama (`?jenis=` + periode):
 * L-03 Penjualan per Hari / Produk Terjual, L-04 Rincian HPP / Beban / Penyesuaian, L-05 Rincian Uang Masuk (termasuk
 * Pemasukan Lain), L-06 Rincian Uang Keluar (termasuk Pengeluaran) / Rincian Pembelian. Hanya membaca; catatan kas yang
 * salah bisa dibatalkan di sini (dengan PIN pemilik bila menyala, sama dengan membatalkan transaksi).
 */
export default function RincianLaporanScreen() {
  const params = useLocalSearchParams<PeriodParams & { jenis?: string }>();
  const jenis: Jenis = (params.jenis && params.jenis in TITLES ? params.jenis : 'harian') as Jenis;
  const active = useActiveLoyaltyPeriod();
  const { period, custom, from, to } = periodFromParams(params, active);
  // Periode awal mengikuti Laporan; bisa diganti di sini (Log Q-199). Isi dibuat ulang saat periode berubah (key)
  return (
    <RincianBody
      key={`${jenis}-${from.getTime()}-${to.getTime()}`}
      jenis={jenis}
      from={from}
      to={to}
      params={paramsOf(period, custom)}
      periodBar={<PeriodBar line period={period} custom={custom} active={active} from={from} to={to} onChange={(value) => router.setParams(value)} />}
    />
  );
}

function RincianBody({ jenis, from, to, params, periodBar }: { jenis: Jenis; from: Date; to: Date; params: PeriodParams; periodBar: React.ReactNode }) {
  const { mode, t } = useAppTheme();
  const klasik = mode === 'klasik';
  const toast = useToast();
  const pin = useOwnerPin();
  const now = new Date();
  const [cancelling, setCancelling] = useState<CashEntryRow | null>(null);
  // Batalkan Pencatatan Barang Masuk: Barang Masuk yang dipilih + rencananya (keadaan sesudah, selisih)
  const [cancelPurchaseOf, setCancelPurchaseOf] = useState<{ line: PurchaseLine; preview: PurchaseCancelPreview & { ok: true } } | null>(null);
  // Periode tetap selama isi ini ada (ganti periode = isi dibuat ulang, lihat `key`), jadi fungsi baca dibuat sekali saja
  const [load] = useState(() => () => {
    const src = reportSource(from, to);
    const purchases = jenis === 'pembelian' ? purchaseLines(from, to) : [];
    return {
      src,
      report: buildReport(src, from, to),
      entries: cashEntriesBetween(from, to),
      adjustments: jenis === 'penyesuaian' ? adjustmentDetails(from, to) : [],
      purchases,
      // [Batalkan] aktif hanya pada Barang Masuk yang memang bisa dibatalkan; yang lain abu-abu dan menjelaskan alasannya
      // saat ditekan (pemilik 11/11/2026, Log Q-200)
      cancellable: new Set(purchases.filter((purchase) => purchase.status === 'VALID' && purchaseCancelPreview(purchase.id)?.ok).map((purchase) => purchase.id)),
    };
  });
  const [data, reload] = useFocusData(load);
  const { report } = data;
  const open = (pathname: string, extra: Record<string, string> = {}) => router.navigate({ pathname: pathname as never, params: { ...params, ...extra } });

  // Satu baris catatan kas (Beban, Pemasukan lain, Pindah uang, keperluan pribadi); `withDate` = tanggal di baris
  // (di daftar yang tidak berpita tanggal, mis. di dalam kartu Uang Masuk/Keluar)
  const entryLine = (cashEntryRow: CashEntryRow, withDate = true): Line => ({
    key: cashEntryRow.id,
    label: cashEntryRow.note ? `${entryLabel(cashEntryRow)} · ${cashEntryRow.note}` : entryLabel(cashEntryRow),
    sub: `${withDate ? `${shortDay(dayKey(cashEntryRow.date))} · ` : ''}${cashEntryRow.kind === 'PINDAH' ? `${ACCOUNT_LABEL[cashEntryRow.account]} → ${ACCOUNT_LABEL[cashEntryRow.toAccount ?? (cashEntryRow.account === 'TUNAI' ? 'QRIS' : 'TUNAI')]}` : ACCOUNT_LABEL[cashEntryRow.account]}${cashEntryRow.status === 'DIBATALKAN' ? ' · Dibatalkan' : ''}`,
    value: formatRupiah(cashEntryRow.amount),
    muted: cashEntryRow.status === 'DIBATALKAN',
    entry: cashEntryRow.status === 'VALID' ? cashEntryRow : undefined,
  });

  // `rows`: baris di atas total (dipisah garis), mis. pencocokan Produk Terjual
  let total: { label: string; value: string; note?: string; rows?: { label: string; value: string }[] } | null = null;
  let lines: Line[] = [];
  let sections: { account: 'TUNAI' | 'QRIS'; title: string; lines: BreakdownLine<CashEntryRow>[] }[] = [];
  let caption: string | undefined;
  // Kartu "Semua uang masuk / keluar" (Kas Tunai + Saldo QRIS) di atas kartu per akun (Log Q-234 A, Q-266)
  let combined: ReturnType<typeof combinedTotals> | null = null;

  switch (jenis) {
    case 'harian':
      total = { label: 'Total penjualan', value: formatRupiah(report.summary.sales) };
      lines = report.days.map((day) => ({ key: day.date, label: shortDay(day.date), sub: `${day.summary.count} transaksi`, value: formatRupiah(day.summary.sales) }));
      break;
    case 'produk': {
      // Nilai produk belum dikurangi diskon tambahan transaksi: selisihnya ditulis supaya cocok dengan Total penjualan (Log Q-200)
      const productReconciliation = productsReconciliation(report.products, report.summary.sales);
      total = {
        label: 'Total penjualan',
        value: formatRupiah(report.summary.sales),
        rows: [
          { label: 'Jumlah produk', value: String(report.products.length) },
          ...(productReconciliation.difference !== 0
            ? [
                { label: 'Nilai produk terjual', value: formatRupiah(productReconciliation.itemsTotal) },
                { label: 'Diskon tambahan & pembulatan', value: `${productReconciliation.difference > 0 ? MINUS : '+'}${formatRupiah(Math.abs(productReconciliation.difference))}` },
              ]
            : []),
        ],
      };
      // "sebelum diskon tambahan": menjelaskan kenapa jumlah nilai produk bisa lebih besar dari Total penjualan (selisihnya
      // tampil sebagai baris "Diskon tambahan & pembulatan" di kartu total)
      caption = 'Urut dari penjualan terbesar, sebelum diskon tambahan.';
      lines = report.products.map((product) => ({ key: product.productId, label: product.name, sub: formatStock({ unit: product.unit, stock: product.qty }), value: formatRupiah(product.sales) }));
      break;
    }
    case 'hpp': {
      // Tanpa "(mengurangi laba)": modal bukan kerugian, keterangan itu membingungkan user awam (Log Q-201)
      total = { label: 'Total HPP (modal)', value: report.summary.hpp === 0 ? formatRupiah(0) : `${MINUS}${formatRupiah(report.summary.hpp)}` };
      caption = 'HPP = modal barang yang terjual, dicatat saat transaksi disimpan.';
      const hpp = totalsHppPerProduct(data.src.sales);
      lines = report.products
        .map((product) => ({ p: product, hpp: hpp.get(product.productId)?.hpp ?? 0 }))
        .sort((a, b) => b.hpp - a.hpp)
        .map(({ p: product, hpp }) => ({ key: product.productId, label: product.name, sub: formatStock({ unit: product.unit, stock: product.qty }), value: formatRupiah(hpp) }));
      break;
    }
    case 'beban': {
      const operatingCost = report.profit.operatingExpense;
      total = {
        label: 'Total beban operasional',
        // Tanpa "(mengurangi laba)", sama dengan baris Laba Rugi (pemilik 17/11/2026, Log Q-233)
        value: operatingCost === 0 ? formatRupiah(0) : `${MINUS}${formatRupiah(operatingCost)}`,
      };
      caption = 'Dari Catat Pengeluaran (selain keperluan pribadi) dan Biaya QRIS.';
      const operating = data.entries.filter((entry) => isOperating(entry));
      lines = [
        // MDR satu baris untuk seluruh periode yang dipilih di atas (bukan per hari seperti catatan pengeluaran); "di
        // periode ini", bukan "seluruh periode", supaya tidak terbaca sebagai sejak toko memakai aplikasi (pemilik 14/11/2026)
        ...(report.expenses.qrisFee > 0
          ? [
              {
                key: 'mdr',
                label: 'Biaya QRIS (MDR)',
                sub: 'Otomatis dari semua pembayaran QRIS di periode ini',
                value: formatRupiah(report.expenses.qrisFee),
                // Asal angkanya: setiap pembayaran QRIS + biayanya (pemilik 17/11/2026, Log Q-231)
                more: { label: 'Lihat rincian', onPress: () => open('/l08', { macam: 'mdr' }) },
              },
            ]
          : []),
        ...withDays(
          operating,
          (entry) => entry.date,
          (entry) => entryLine(entry, false),
          now,
        ),
      ];
      break;
    }
    case 'penyesuaian': {
      const adj = report.profit.inventoryAdjustment;
      total = {
        label: 'Penyesuaian persediaan',
        value: adj > 0 ? `${MINUS}${formatRupiah(adj)}` : adj < 0 ? `+${formatRupiah(-adj)}` : formatRupiah(0),
        note: adj !== 0 ? (adj > 0 ? '(mengurangi laba)' : '(menambah laba)') : undefined,
      };
      // Modern: arti tanda cukup ditulis sekali di sini, tidak diulang di setiap baris (pemilik 11/11/2026, Log Q-199)
      caption = `Dari Sesuaikan Stok: barang rusak, hilang, koreksi, pemberian sampel, dan selisih batal Barang Masuk.${klasik ? '' : ' Tanda − = mengurangi laba, + = menambah laba.'}`;
      lines = withDays(
        data.adjustments,
        (a) => a.at,
        (a) => {
          const adjustmentAmount = isAdjustment(a) ? adjustmentRupiah(a) : 0;
          const counted = a.status === 'VALID';
          return {
            key: `${a.at.getTime()}|${a.productName}|${a.reason}`,
            label: `${REASON[a.reason] ?? a.reason} · ${a.productName}`,
            sub: `${a.direction === 'ADD' ? '+' : MINUS}${formatStock({ unit: a.unit, stock: a.qty })}${a.note ? ` · ${a.note}` : ''}${counted ? '' : ' · Dibatalkan'}`,
            value: adjustmentAmount > 0 ? `${MINUS}${formatRupiah(adjustmentAmount)}` : adjustmentAmount < 0 ? `+${formatRupiah(-adjustmentAmount)}` : formatRupiah(0),
            note: klasik && counted && adjustmentAmount !== 0 ? (adjustmentAmount > 0 ? '(mengurangi laba)' : '(menambah laba)') : undefined,
            muted: !counted,
          };
        },
        now,
      );
      break;
    }
    case 'pembelian': {
      // Per tanggal Uang Keluar lalu sumber (§3.5), setiap Barang Masuk satu baris supaya bisa dibatalkan satu per satu
      const valid = data.purchases.filter((purchase) => purchase.status === 'VALID');
      total = { label: 'Total pembelian', value: formatRupiah(valid.reduce((sum, transaction) => sum + transaction.totalCost, 0)) };
      // Syarat [Batalkan] tidak ditulis di sini: tombol abu-abu menjelaskannya sendiri saat ditekan (diet teks 11/11/2026)
      caption = 'Dari Sesuaikan Stok → Barang Masuk. Salah catat? Tekan Batalkan di barisnya.';
      lines = withDays(
        data.purchases,
        (purchase) => purchase.cashOutAt,
        (cancelledPurchase) => {
          const cancelled = cancelledPurchase.status === 'DIBATALKAN';
          return {
            key: cancelledPurchase.id,
            label: cancelledPurchase.productName,
            // Dibayar dari Saldo QRIS ditandai (Log Q-319); Kas Tunai = bawaan, tidak ditulis supaya baris tetap ringkas
            sub: `${formatStock({ unit: cancelledPurchase.unit, stock: cancelledPurchase.qty })} · ${cancelledPurchase.source === 'RIWAYAT_BELANJA' ? 'Riwayat Belanja' : 'Input Manual'}${cancelledPurchase.account === 'QRIS' ? ' · Saldo QRIS' : ''}${cancelled ? ' · Dibatalkan' : ''}`,
            value: formatRupiah(cancelledPurchase.totalCost),
            muted: cancelled,
            purchase: cancelled ? undefined : cancelledPurchase,
          };
        },
        now,
      );
      break;
    }
    case 'masuk':
    case 'keluar': {
      const b = cashBreakdown({ ...data.src, entries: data.entries }, from, to);
      const side = jenis === 'masuk' ? 'in' : 'out';
      sections = (['TUNAI', 'QRIS'] as const).map((a) => ({ account: a, title: ACCOUNT_LABEL[a], lines: b[a][side] }));
      combined = combinedTotals(b, side);
      break;
    }
  }

  // Jarak periode ↔ kartu ringkasan kecil (pemilik 19/11/2026, Log Q-298: jarak atas-bawah baris tanggal terlalu besar)
  const header = (
    <View style={{ gap: t.space.sm }}>
      {periodBar}
      {total && (
        <ReportCard grouped>
          {total.rows?.map((totalRow) => (
            <ReportRow key={totalRow.label} label={totalRow.label} value={totalRow.value} />
          ))}
          {total.rows && <ReportRule />}
          <ReportRow label={total.label} value={total.value} note={total.note} strong />
          {caption ? <AppText variant="caption">{caption}</AppText> : null}
        </ReportCard>
      )}
      {combined && (
        <ReportCard grouped title={jenis === 'masuk' ? 'Semua uang masuk' : 'Semua uang keluar'}>
          {combined.lines.map((combinedLine) => (
            <View key={combinedLine.label} style={{ gap: 2 }}>
              <ReportRow label={combinedLine.label} value={formatRupiah(combinedLine.amount)} strong />
              {/* Asal per akun hanya bila dari keduanya (dari satu akun sudah jelas di kartu akun di bawah); selebar kartu,
                  dan setiap "akun + angka" tidak dipatah supaya angka tidak terpisah dari namanya */}
              {combinedLine.byAccount.TUNAI !== 0 && combinedLine.byAccount.QRIS !== 0 && (
                <AppText variant="caption" num>{`${noBreak(`Tunai ${formatRupiah(combinedLine.byAccount.TUNAI)}`)} · ${noBreak(`QRIS ${formatRupiah(combinedLine.byAccount.QRIS)}`)}`}</AppText>
              )}
            </View>
          ))}
          {combined.lines.length === 0 && <AppText color="onSurfaceVariant">{jenis === 'masuk' ? 'Tidak ada uang masuk.' : 'Tidak ada uang keluar.'}</AppText>}
          <ReportRule />
          <ReportRow label={jenis === 'masuk' ? 'Total uang masuk' : 'Total uang keluar'} value={formatRupiah(combined.total)} strong />
          {/* Pindah uang hanya berpindah tempat, jadi tidak mengubah total gabungan (tetap tampil di kartu per akun) */}
          {combined.hasTransfers && (
            <AppText variant="caption">
              {jenis === 'masuk' ? 'Pindah uang antar akun tidak dihitung di sini, karena bukan uang baru.' : 'Pindah uang antar akun tidak dihitung di sini, karena uangnya tetap milik toko.'}
            </AppText>
          )}
        </ReportCard>
      )}
    </View>
  );

  // Barang Masuk yang tidak bisa dibatalkan dijelaskan (jangan pernah diam); yang bisa → PIN pemilik → dialog rencana
  const askCancelPurchase = (line: PurchaseLine) => {
    const preview = purchaseCancelPreview(line.id);
    if (!preview) return toast.show('Barang Masuk ini tidak ditemukan. Buka lagi halaman ini.', 'error');
    if (!preview.ok) return toast.show(purchaseCancelReason(preview.block, line.productName), 'info');
    pin.guard('untuk membatalkan pencatatan Barang Masuk', () => setCancelPurchaseOf({ line, preview }));
  };

  const renderLine = (detailLine: Line) => (
    <View style={[styles.line, { gap: t.space.sm, paddingVertical: t.space.xs }]}>
      <View style={styles.flex}>
        <ReportRow label={detailLine.label} value={detailLine.value} muted={detailLine.muted} note={detailLine.note} strong={detailLine.heading} />
        {detailLine.sub ? <AppText variant="caption">{detailLine.sub}</AppText> : null}
        {detailLine.more && <DetailLink label={detailLine.more.label} accessibilityLabel={`${detailLine.more.label} ${detailLine.label}`} onPress={detailLine.more.onPress} />}
      </View>
      {detailLine.purchase && (
        <ActionButton
          icon="close-circle-outline"
          label="Batalkan"
          accessibilityLabel={`Batalkan pencatatan Barang Masuk ${detailLine.label} ${detailLine.value}`}
          danger
          inactive={!data.cancellable.has(detailLine.purchase.id)}
          onPress={() => askCancelPurchase(detailLine.purchase as PurchaseLine)}
        />
      )}
      {detailLine.entry && (
        <ActionButton
          icon="close-circle-outline"
          label="Batalkan"
          accessibilityLabel={`Batalkan catatan ${detailLine.label} ${detailLine.value}`}
          danger
          onPress={() => pin.guard('untuk membatalkan catatan kas', () => setCancelling(detailLine.entry ?? null))}
        />
      )}
    </View>
  );

  const confirm = cancelling && (
    <ConfirmDialog
      visible
      danger
      title="Batalkan catatan ini?"
      confirmLabel="Batalkan catatan"
      cancelLabel="Tidak jadi"
      onCancel={() => setCancelling(null)}
      onConfirm={() => {
        const ok = cancelCashEntry(cancelling.id);
        setCancelling(null);
        reload();
        toast.show(ok ? 'Catatan dibatalkan. Angka Laporan sudah diperbarui.' : 'Catatan ini sudah dibatalkan sebelumnya.', ok ? 'success' : 'info');
      }}
    >
      <AppText>
        {entryLabel(cancelling)} {formatRupiah(cancelling.amount)} ({formatTanggalPanjang(cancelling.date)}).
      </AppText>
      <AppText>Catatan tetap tersimpan sebagai Dibatalkan dan tidak dihitung lagi di Laporan. Bila perlu, catat ulang dengan isian yang benar.</AppText>
    </ConfirmDialog>
  );

  const perUnit = cancelPurchaseOf?.line.unit === 'kg' ? '/kg' : '/pcs';
  const confirmPurchase = cancelPurchaseOf && (
    <ConfirmDialog
      visible
      danger
      title="Batalkan pencatatan Barang Masuk?"
      confirmLabel="Batalkan pencatatan"
      cancelLabel="Tidak jadi"
      onCancel={() => setCancelPurchaseOf(null)}
      onConfirm={() => {
        const cancelResult = cancelPurchase(cancelPurchaseOf.line.id);
        setCancelPurchaseOf(null);
        reload();
        toast.show(cancelResult.ok ? 'Pencatatan Barang Masuk dibatalkan. Stok dan Laporan sudah diperbarui.' : cancelResult.message, cancelResult.ok ? 'success' : 'error');
      }}
    >
      <AppText>
        {cancelPurchaseOf.line.productName} · {formatStock({ unit: cancelPurchaseOf.line.unit, stock: cancelPurchaseOf.line.qty })} ·{' '}
        {formatRupiah(cancelPurchaseOf.line.totalCost)} ({formatTanggalPanjang(cancelPurchaseOf.line.cashOutAt)}).
      </AppText>
      <AppText variant="bodyStrong">Sesudah dibatalkan:</AppText>
      <AppText>
        • Stok: {formatStock({ unit: cancelPurchaseOf.line.unit, stock: cancelPurchaseOf.preview.stockNow })} →{' '}
        {formatStock({ unit: cancelPurchaseOf.line.unit, stock: cancelPurchaseOf.preview.stockAfter })}
      </AppText>
      <AppText>
        • Harga Modal: {cancelPurchaseOf.preview.costNow === null ? '—' : `${formatRupiah(cancelPurchaseOf.preview.costNow)}${perUnit}`} →{' '}
        {cancelPurchaseOf.preview.costAfter === null ? '—' : `${formatRupiah(cancelPurchaseOf.preview.costAfter)}${perUnit}`}
      </AppText>
      <AppText>• Uang keluar {formatRupiah(cancelPurchaseOf.line.totalCost)} dihapus dari Laporan.</AppText>
      {cancelPurchaseOf.preview.difference !== 0 && (
        <AppText>
          Karena sudah ada penjualan atau penyesuaian sesudahnya, selisih {formatRupiah(Math.abs(cancelPurchaseOf.preview.difference))} dicatat di Penyesuaian
          Persediaan ({cancelPurchaseOf.preview.difference > 0 ? 'mengurangi laba' : 'menambah laba'}).
        </AppText>
      )}
      <AppText color="onSurfaceVariant">Catatan Barang Masuk tetap tersimpan sebagai Dibatalkan.</AppText>
    </ConfirmDialog>
  );

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: t.listBackground }]} edges={['left', 'right', 'bottom']}>
      <AppHeader title={TITLES[jenis]} onBack={() => router.back()} />
      {jenis === 'masuk' || jenis === 'keluar' ? (
        <PageList
          data={sections}
          keyExtractor={(section) => section.title}
          contentContainerStyle={[contentStyle, { padding: size.screenGutter, paddingTop: t.space.sm, gap: t.space.md, paddingBottom: t.space.xl }]}
          ListHeaderComponent={header}
          renderItem={({ item: section }) => (
            <ReportCard grouped title={section.title}>
              {section.lines.length === 0 && <AppText color="onSurfaceVariant">{jenis === 'masuk' ? 'Tidak ada uang masuk.' : 'Tidak ada uang keluar.'}</AppText>}
              {section.lines.map((sectionLine) => (
                <View key={sectionLine.label} style={{ gap: 2 }}>
                  <ReportRow label={sectionLine.label} value={jenis === 'keluar' && sectionLine.amount > 0 ? `${MINUS}${formatRupiah(sectionLine.amount)}` : formatRupiah(sectionLine.amount)} strong />
                  {sectionLine.entries?.map((lineEntry) => (
                    <View key={lineEntry.id}>{renderLine(entryLine(lineEntry))}</View>
                  ))}
                  {sectionLine.link === 'pembelian' && <DetailLink label="Rincian pembelian" onPress={() => open('/l06-pembelian', { jenis: 'pembelian' })} />}
                  {/* Uang muka & Pembayaran hutang → Daftar Pembayaran periode ini (Log Q-228 A; bukan sisa hutang sekarang) */}
                  {sectionLine.link === 'hutang' && <DetailLink label="Lihat pembayaran" onPress={() => open('/l08', { akun: section.account, macam: 'cicilan' })} />}
                  {sectionLine.link === 'uang-muka' && <DetailLink label="Lihat pembayaran" onPress={() => open('/l08', { akun: section.account, macam: 'dp' })} />}
                  {sectionLine.link === 'transaksi' && (
                    <DetailLink
                      label="Lihat transaksi"
                      // Riwayat terfilter periode yang sama DAN cara bayar akun ini (Kas Tunai → Tunai, Saldo QRIS → QRIS; Log Q-201)
                      onPress={() =>
                        router.navigate({
                          pathname: '/t12',
                          params: { ...historyPeriodParams(params, from, to), cara: section.account },
                        })
                      }
                    />
                  )}
                </View>
              ))}
              <ReportRule />
              <ReportRow label={jenis === 'masuk' ? 'Total uang masuk' : 'Total uang keluar'} value={formatRupiah(lineTotal(section.lines))} strong />
            </ReportCard>
          )}
        />
      ) : (
        <PageList
          data={lines}
          keyExtractor={(line) => line.key}
          // Pita tanggal menempel di atas saat digulir, sama dengan Riwayat (pemilik 11/11/2026, Log Q-200). Indeks +1 karena
          // ListHeaderComponent (periode + total) ikut dihitung sebagai anak pertama daftar
          stickyHeaderIndices={lines.flatMap((line, i) => (line.day ? [i + 1] : []))}
          // Android: pita menempel + "lepas baris di luar layar" membuat aplikasi berhenti ("addViewAt failed", temuan di
          // Riwayat 11/11/2026), jadi dimatikan; isi daftar per periode tidak panjang
          removeClippedSubviews={false}
          // Sebanyak baris yang muat di layar (aturan "Efisien"); sisanya dibuat saat digulir
          initialNumToRender={12}
          contentContainerStyle={[contentStyle, { padding: size.screenGutter, paddingTop: t.space.sm, paddingBottom: t.space.xl }]}
          ListHeaderComponent={<View style={{ marginBottom: t.space.xs }}>{header}</View>}
          ListEmptyComponent={<AppText color="onSurfaceVariant">Tidak ada data di periode ini.</AppText>}
          renderItem={({ item, index }) => {
            // Pita tanggal = bagian atas kartu harinya, daftar langsung menempel di bawahnya; jarak hanya setelah baris terakhir
            // satu hari (pemilik 18/11/2026, Log Q-282; sama dengan Riwayat Transaksi, Q-273 f)
            if (item.day) return <DayBand title={item.label} />;
            // Kelompok tanpa pita (daftar tanpa tanggal) bersudut bulat di atas; akhir kelompok bersudut bulat di bawah. Sudut &
            // isian kelompok lebih kecil dari kartu biasa (pemilik 19/11/2026, Log Q-296)
            const first = index === 0 || lines[index - 1].day;
            const afterBand = index > 0 && lines[index - 1].day;
            const last = index === lines.length - 1 || lines[index + 1].day;
            return (
              <View
                style={[
                  styles.item,
                  { paddingHorizontal: t.group.pad, borderTopWidth: first ? 0 : 1 },
                  first && !afterBand && { borderTopLeftRadius: t.group.radius, borderTopRightRadius: t.group.radius },
                  // Jarak antarkelompok hari di bawah kelompok, pita berikutnya hanya berjarak kecil (Log Q-300)
                  last && { borderBottomLeftRadius: t.group.radius, borderBottomRightRadius: t.group.radius, marginBottom: dayGroupGap(t) },
                ]}
              >
                {renderLine(item)}
              </View>
            );
          }}
        />
      )}
      {confirm}
      {confirmPurchase}
      {pin.element}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  line: { flexDirection: 'row', alignItems: 'center' },
  item: { backgroundColor: colors.surfaceContainerLowest, borderColor: colors.outlineVariant },
});
