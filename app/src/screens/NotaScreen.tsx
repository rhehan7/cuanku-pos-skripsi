import * as Sharing from 'expo-sharing';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import { Platform, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { captureRef } from 'react-native-view-shot';

import { AppButton } from '@/components/AppButton';
import { AppHeader } from '@/components/AppHeader';
import { AppText } from '@/components/AppText';
import { Icon } from '@/components/Icon';
import { contentStyle } from '@/components/layout';
import { noBreak } from '@/components/noBreak';
import { useToast } from '@/components/Toast';
import { logAppError } from '@/db/catatan-kesalahan';
import { loadNotaSettings } from '@/db/pengaturan';
import { getTransaction, listTransactions, type SavedTransaction } from '@/db/transaksi-baca';
import type { ReceiptPayload } from '@/components/useDebtPayment';
import { buildDebtReceipt } from '@/domain/bukti-hutang';
import { buildNota, notaOptions, type NotaLine } from '@/domain/nota';
import { formatRupiah } from '@/domain/rupiah';
import { CetakButton, PrinterStatusRow } from '@/printer/usePrinter';
import { useStoreLink } from '@/sync/StoreLink';
import { useAppTheme } from '@/theme/ThemeContext';
import { colors, size } from '@/theme/tokens';

/** Nama toko bila HP belum diaktifkan ke CMS (toko pilot); nanti dari Pengaturan Toko. */

/** Isi Bukti Pembayaran Hutang dari parameter `bukti` (T-19); bukan JSON yang sah → null. */
function parseReceipt(raw: string | undefined): ReceiptPayload | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as ReceiptPayload;
  } catch {
    return null;
  }
}

/** Transaksi dari `?id=`; dari Pratinjau tanpa id → transaksi terakhir di HP ini. */
function load(id: string | undefined): SavedTransaction | null {
  const target = id ?? listTransactions(1)[0]?.id;
  return target ? getTransaction(target) : null;
}

/**
 * T-10 Layar Nota (Fitur 2 §2.7, Log Q-142, Q-144), dibuka setelah transaksi tersimpan (Catat Transaksi ada di bawahnya
 * di tumpukan, jadi Kembali HP = [Selesai]).
 * - Atas: "✓ Tersimpan" + angka yang paling dibutuhkan kasir, besar: Kembalian (Tunai) / Sisa hutang (Hutang).
 * - Pratinjau nota seperti selembar nota putih di atas latar keabuan (Q-112); isi dari `domain/nota.ts`.
 * - Bawah tetap: status printer (+ Sambungkan/Ganti → Pilih Printer T-11), [Bagikan] [Cetak] tombol kedua, [Selesai]
 *   tombol utama. Bluetooth hanya diminta saat [Cetak]/[Sambungkan] ditekan; printer terakhir disambung otomatis.
 * - [Bagikan]: nota sebagai gambar lewat menu berbagi HP (Expo Go belum bisa langsung membuka WhatsApp).
 * Juga T-19 Bukti Pembayaran Hutang (`/t19?bukti=…`, Log Q-160): layar, lembar, dan tombol yang sama, isi dari
 * `buildDebtReceipt`, angka besar = sisa hutang setelah dibayar, [Selesai] kembali ke halaman asal pembayaran.
 */
export default function NotaScreen() {
  const { t } = useAppTheme();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const { link } = useStoreLink();
  const params = useLocalSearchParams<{ id?: string; dari?: string; bagikan?: string; bukti?: string }>();
  // Dibuka dari Riwayat / Detail Transaksi: Kembali biasa, tanpa "Tersimpan" dan [Selesai]
  const fromHistory = params.dari === 'riwayat';
  // Bukti Pembayaran Hutang (T-19) atau nota transaksi; tidak berubah selama halaman terbuka: dibaca sekali
  const [receipt] = useState(() => parseReceipt(params.bukti));
  const [tx] = useState(() => (receipt ? null : load(params.id)));
  const docName = receipt ? `bukti pembayaran ${receipt.customerName}` : `nota ${tx?.number ?? ''}`;
  const paper = useRef<ComponentRef<typeof View>>(null);
  const [sharing, setSharing] = useState(false);

  // Nota penjualan: kembali ke Catat Transaksi siap pembeli berikutnya; bukti: kembali ke halaman asal pembayaran
  const done = () => (receipt ? router.back() : router.dismissTo('/t01'));

  const share = useCallback(async () => {
    if (!tx && !receipt) return;
    // Di pratinjau web tidak ada menu berbagi file dan pemotret tampilan: dijelaskan
    if (Platform.OS === 'web' || !(await Sharing.isAvailableAsync())) {
      toast.show('Bagikan nota hanya bisa di HP.', 'info');
      return;
    }
    setSharing(true);
    try {
      // Gambar hanya lembar nota putihnya (bukan seluruh layar), PNG supaya tulisan tetap tajam
      const uri = await captureRef(paper, {
        format: 'png',
        quality: 1,
        result: 'tmpfile',
      });
      await Sharing.shareAsync(uri, {
        mimeType: 'image/png',
        dialogTitle: `Bagikan ${docName}`,
      });
    } catch (thrown) {
      logAppError('lainnya', thrown, 'bagikan nota');
      toast.show('Nota belum bisa dibagikan. Coba tekan Bagikan lagi.', 'error');
    } finally {
      setSharing(false);
    }
  }, [tx, receipt, docName, toast]);

  /*
   * [Bagikan] di Detail Transaksi (T-13) membuka nota ini dengan `bagikan=1`: yang dibagikan selalu format nota §2.7
   * (bukan layar detail), jadi lembar nota digambar dulu di sini lalu langsung dibagikan sekali setelah tampil.
   */
  // Fungsi bagikan terbaru untuk pemicu sekali-saat-dibuka di bawah (tanpa memicu ulang setiap render)
  const shareRef = useRef(share);
  useEffect(() => {
    shareRef.current = share;
  });
  const shareOnOpen = params.bagikan === '1';
  useEffect(() => {
    if (!shareOnOpen) return;
    // Jeda singkat: lembar nota selesai digambar sebelum dipotret. Cleanup membatalkan jeda bila halaman ditutup duluan
    const timer = setTimeout(() => void shareRef.current(), 400);
    return () => clearTimeout(timer);
  }, [shareOnOpen]);

  if (!tx && !receipt) {
    return (
      <SafeAreaView style={[styles.flex, { backgroundColor: t.screenBackground }]} edges={['left', 'right']}>
        <AppHeader title="Nota" onBack={() => router.back()} />
        <View style={[contentStyle, { padding: size.screenGutter, gap: t.space.md }]}>
          <AppText>Belum ada transaksi tersimpan di HP ini. Simpan satu transaksi dulu dari Catat Transaksi.</AppText>
          <AppButton label="Buka Catat Transaksi" onPress={() => router.navigate('/t01')} />
        </View>
      </SafeAreaView>
    );
  }

  // Nama, penutup, dan rincian hemat dari Pengaturan Toko di HP ini (Log Q-215)
  const nota = notaOptions(loadNotaSettings(), link?.storeName);
  let lines: NotaLine[];
  let headline: { label: string; value: number };
  let saved: string;
  if (receipt) {
    lines = buildDebtReceipt({
      storeName: nota.storeName,
      footer: nota.footer,
      paidAt: new Date(receipt.paidAt),
      customerName: receipt.customerName,
      payments: receipt.parts.map((part) => ({ number: part.number, transactionDate: new Date(part.transactionDate), remainingBefore: part.before, amount: part.amount, method: receipt.method })),
    });
    headline = { label: 'Sisa hutang', value: receipt.parts.reduce((sum, part) => sum + part.before - part.amount, 0) };
    saved = 'Pembayaran tersimpan';
  } else {
    // `tx` pasti ada di sini (dicek di atas); `!` hanya untuk pemeriksa tipe
    const sale = tx!;
    lines = buildNota(sale, nota);
    const paidDebt = sale.payments.filter((payment) => payment.status === 'VALID').reduce((sum, payment) => sum + payment.amount, 0);
    headline =
      sale.paymentMethod === 'TUNAI'
        ? { label: 'Kembalian', value: sale.changeAmount ?? 0 }
        : sale.paymentMethod === 'HUTANG'
          ? { label: 'Sisa hutang', value: Math.max(0, sale.total - paidDebt) }
          : { label: 'Dibayar QRIS', value: sale.total };
    saved = `Tersimpan · ${sale.number}`;
  }


  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: t.listBackground }]} edges={['left', 'right']}>
      <AppHeader title={receipt ? 'Bukti Pembayaran' : 'Nota'} onBack={fromHistory ? () => router.back() : undefined} />
      <ScrollView contentContainerStyle={[contentStyle, { padding: size.screenGutter, gap: t.space.md }]}>
        {/* Hasil simpan + angka yang langsung dibutuhkan kasir (Log Q-142); tidak dari Riwayat (bukan baru disimpan) */}
        {!fromHistory && (
          <View style={{ gap: t.space.xs }} accessibilityLiveRegion="polite">
            <View style={[styles.row, { gap: t.space.xs }]}>
              <Icon name="check-circle" size={24} color={colors.success} />
              <AppText variant="bodyStrong" color="success">
                {noBreak(saved)}
              </AppText>
            </View>
            <View style={[styles.row, { gap: t.space.sm }]}>
              <AppText variant="section" style={styles.flex}>
                {headline.label}
              </AppText>
              <AppText variant="amount" num>
                {formatRupiah(headline.value)}
              </AppText>
            </View>
          </View>
        )}

        {/* Lembar nota putih bersudut bulat (Q-112; tepi gerigi Q-146 dibatalkan di Q-147: pola gigi kecil berkontras tinggi
            membuat mata "bergetar"). `collapsable={false}`: Android tetap membuat tampilan ini supaya bisa dipotret untuk
            [Bagikan] */}
        <View
          ref={paper}
          collapsable={false}
          style={[styles.paper, { borderRadius: t.radius.card, padding: t.space.md, gap: 2 }]}
          accessibilityLabel={receipt ? 'Bukti pembayaran hutang' : `Nota ${tx?.number ?? ''}`}
        >
          {lines.map((notaLine, i) => (
            <NotaRow key={i} line={notaLine} />
          ))}
        </View>
      </ScrollView>

      {/* Bagian bawah tetap: printer, Cetak/Bagikan (tombol kedua), Selesai (utama) — Log Q-144 (2) */}
      <View
        style={[
          styles.bottom,
          {
            paddingHorizontal: size.screenGutter,
            paddingTop: t.space.sm,
            paddingBottom: insets.bottom + t.space.md,
            gap: t.space.sm,
          },
        ]}
      >
        <View style={[contentStyle, { gap: t.space.sm }]}>
          {/* Status printer + [Sambungkan]/[Ganti] → Pilih Printer (T-11); printer terakhir disambung otomatis */}
          <PrinterStatusRow />
          {/* [Cetak] di kanan, dekat jempol dan tepat di atas [Selesai]: lebih sering dipakai daripada [Bagikan] (pemilik
              08/11/2026, Log Q-146) */}
          <View style={[styles.row, { gap: t.space.sm }]}>
            <View style={styles.flex}>
              <AppButton label="Bagikan" icon="share-variant-outline" variant="secondary" disabled={sharing} onPress={() => void share()} />
            </View>
            <View style={styles.flex}>
              <CetakButton lines={() => lines} />
            </View>
          </View>
          {!fromHistory && (
            <View style={{ marginTop: t.space.sm }}>
              <AppButton label="Selesai" icon="check" onPress={done} />
            </View>
          )}
        </View>
      </View>
    </SafeAreaView>
  );
}

/** Satu baris nota: teks kiri (boleh turun baris), angka kanan tidak terpatah; garis putus-putus; baris kosong. */
function NotaRow({ line }: { line: NotaLine }) {
  const { t } = useAppTheme();
  if (line.kind === 'rule') return <View style={[styles.rule, { marginVertical: t.space.xs }]} />;
  if (line.kind === 'blank') return <View style={{ height: t.space.sm }} />;
  const variant = line.bold ? 'bodyStrong' : 'body';
  // Tanggal + nomor: sebaris bila muat; bila tidak (layar sempit / huruf besar), nomor turun ke baris berikutnya rata
  // kanan (flexWrap + marginLeft auto). Aturan pasti tanpa mengukur lebar, dan tidak ada tanggal yang terpatah.
  if (line.pair) {
    return (
      <View style={[styles.row, styles.wrap, { columnGap: t.space.sm }]}>
        <AppText variant={variant} num>
          {noBreak(line.left)}
        </AppText>
        {line.right !== undefined && (
          <AppText variant={variant} num style={styles.pushRight}>
            {noBreak(line.right)}
          </AppText>
        )}
      </View>
    );
  }
  if (line.center) {
    return (
      <AppText variant={variant} style={styles.center}>
        {line.left}
      </AppText>
    );
  }
  return (
    <View style={[styles.row, { gap: t.space.sm, paddingLeft: line.indent ? t.space.md : 0 }]}>
      <AppText variant={variant} color={line.indent ? 'onSurfaceVariant' : 'onSurface'} style={styles.flex}>
        {line.left}
      </AppText>
      {line.right !== undefined && (
        <AppText variant={variant} num>
          {noBreak(line.right)}
        </AppText>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center' },
  center: { textAlign: 'center' },
  wrap: { flexWrap: 'wrap' },
  pushRight: { marginLeft: 'auto' },
  paper: { backgroundColor: colors.surfaceContainerLowest },
  rule: {
    borderTopWidth: size.line,
    borderStyle: 'dashed',
    borderColor: colors.outlineVariant,
  },
  bottom: {
    backgroundColor: colors.surfaceContainerLowest,
    borderTopWidth: size.line,
    borderTopColor: colors.outlineVariant,
  },
});
