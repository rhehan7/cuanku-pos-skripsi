import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { preview } from '@/build/preview';
import { AppButton } from '@/components/AppButton';
import { AppHeader } from '@/components/AppHeader';
import { AppText } from '@/components/AppText';
import { ExpandToggle } from '@/components/ExpandToggle';
import { BatalTransaksiDialog } from '@/components/BatalTransaksiDialog';
import { BayarHutangSheet } from '@/components/BayarHutangSheet';
import { Icon } from '@/components/Icon';
import { InfoText } from '@/components/InfoText';
import { contentStyle } from '@/components/layout';
import { keepUnits, noBreak } from '@/components/noBreak';
import { StatusBadge, type BadgeKind } from '@/components/StatusBadge';
import { useToast } from '@/components/Toast';
import { useDebtPayment } from '@/components/useDebtPayment';
import { useFocusData } from '@/components/useFocusData';
import { useOwnerPin } from '@/components/useOwnerPin';
import { useEqualButtons } from '@/components/useEqualButtons';
import { useSafeSave } from '@/components/useSafeSave';
import { loadNotaSettings, loadPriceSettings } from '@/db/pengaturan';
import { clearEditCart } from '@/db/edit-draft';
import { cancelSale } from '@/db/transaksi';
import { revivedNote } from '@/db/transaksi.shared';
import { listPeriods } from '@/db/loyalitas';
import { getTransaction, listTransactions, type SavedTransaction } from '@/db/transaksi-baca';
import { detailDateTime, itemAmount, itemNotes, itemTitle, METHOD_NAME, paymentLabel, remainingDebt, roundingIncluded } from '@/domain/detail-transaksi';
import { NO_CUSTOMER_LABEL } from '@/domain/pelanggan';
import { dayKey } from '@/domain/laporan-halaman';
import { isTransactionLocked, periodOf } from '@/domain/loyalitas-periode';
import { buildNota, notaOptions } from '@/domain/nota';
import { formatMinusRupiah, formatRupiah } from '@/domain/rupiah';
import { CetakButton, PrinterStatusRow } from '@/printer/usePrinter';
import { useStoreLink } from '@/sync/StoreLink';
import { useAppTheme } from '@/theme/ThemeContext';
import { colors, size } from '@/theme/tokens';

/** Nama toko bila HP belum diaktifkan ke CMS (sama dengan Layar Nota). */

/** Transaksi dari `?id=`; dari Pratinjau tanpa id → transaksi terakhir di HP ini. */
function load(id: string | undefined): SavedTransaction | null {
  const target = id ?? listTransactions(1)[0]?.id;
  return target ? getTransaction(target) : null;
}

/**
 * T-13 Detail Transaksi (Fitur 2 §2.9), dari baris Riwayat Transaksi. Dua versi dibuat untuk dibandingkan (Log Q-157);
 * pemilik memilih versi usulan (Q-158), versi spesifikasi disimpan sebagai pembanding UAT:
 * - Usulan (bawaan, `/t13`): label hanya bila perlu (Dibatalkan / Hutang / QRIS), lembar seperti nota + label cara
 *   hitung, kartu Hutang terpisah, HPP & Keuntungan di bagian "Untuk pemilik" yang tertutup, [Edit] [Batalkan]
 *   bertumpuk di paling bawah isi; status printer + [Bagikan] [Cetak] menempel di bawah layar (Q-159).
 * - Spesifikasi (pembanding UAT, `/t13?versi=spesifikasi`): susunan §2.9 apa adanya (status "● Valid", HPP & Keuntungan terbuka,
 *   bagian bawah tetap: status printer, [Sambungkan] [Cetak] [Bagikan], lalu [Edit Transaksi] [Batalkan Transaksi]).
 * [Bagikan] membuka nota transaksi ini dan langsung membagikannya (yang dikirim selalu format nota §2.7, bukan layar ini).
 * [Terima Pembayaran] membuka sheet Bayar Hutang (T-18) untuk transaksi ini → Bukti Pembayaran (T-19).
 * [Batalkan Transaksi] (T-15, Log Q-173): dialog akibat + alasan → PIN pemilik bila menyala → disimpan atomic (`cancelSale`)
 * → tetap di halaman ini dengan label Dibatalkan + alasannya. Dialog versi spesifikasi (alasan teks bebas, pembanding UAT):
 * `&batal=teks`. [Edit Transaksi] (T-14, Log Q-174): PIN pemilik bila menyala → halaman Edit dengan draf baru. Transaksi
 * yang pernah diedit menampilkan "Diedit n kali · terakhir …" yang bisa dibuka (riwayat perubahan, tidak bisa dihapus).
 */
export default function DetailTransaksiScreen() {
  const { mode, t } = useAppTheme();
  // [Batalkan Transaksi] [Edit Transaksi] Modern berdampingan selalu sama tinggi (useEqualButtons)
  const equalEditCancel = useEqualButtons();
  // Versi spesifikasi (pembanding UAT): [Edit] [Batalkan] berdampingan juga selalu sama tinggi (temuan uji 19/11/2026: 56 vs 70)
  const equalSpec = useEqualButtons();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ id?: string; versi?: string; batal?: string }>();
  const spec = params.versi === 'spesifikasi';
  // Dibaca ulang saat halaman tampil lagi (mis. setelah Bayar Hutang/Batalkan nanti); fungsi tetap per id
  const loadTx = useCallback(() => load(params.id), [params.id]);
  const [tx, reloadTx] = useFocusData(loadTx);
  const [settings] = useFocusData(loadPriceSettings);
  const [ownerOpen, setOwnerOpen] = useState(false);
  // [Terima Pembayaran] (Hutang): sheet Bayar Hutang untuk transaksi ini saja (T-18); setelah tersimpan → Bukti (T-19)
  const [paying, setPaying] = useState(false);
  const pay = useDebtPayment(() => undefined);
  // T-15: dialog Batalkan → PIN pemilik (bila menyala, Log Q-172) → simpan
  const [cancelling, setCancelling] = useState(false);
  const [editsOpen, setEditsOpen] = useState(false);
  const pin = useOwnerPin();
  const safeSave = useSafeSave();
  const { link } = useStoreLink();
  // Periode loyalitas untuk aturan transaksi terkunci (§5.2), dibaca sekali saat halaman dibuka
  const [periods] = useState(listPeriods);

  if (!tx) {
    return (
      <SafeAreaView style={[styles.flex, { backgroundColor: t.screenBackground }]} edges={['left', 'right']}>
        <AppHeader title="Detail Transaksi" onBack={() => router.back()} />
        <View style={[contentStyle, { padding: size.screenGutter, gap: t.space.md }]}>
          <AppText>Belum ada transaksi tersimpan di HP ini. Simpan satu transaksi dulu dari Catat Transaksi.</AppText>
          <AppButton label="Buka Catat Transaksi" onPress={() => router.navigate('/t01')} />
        </View>
      </SafeAreaView>
    );
  }

  const cancelled = tx.status === 'DIBATALKAN';
  // Terkunci (§5.2): tanggal transaksi di periode loyalitas yang sudah Selesai → Edit/Batalkan tidak tersedia, hanya dilihat;
  // pembayaran hutang tetap boleh (catatan baru). Loyalitas dimatikan lewat CMS → tidak ada yang terkunci
  const loyaltyOn = !link || link.features.loyalitas;
  const locked = isTransactionLocked(tx.createdAt, periods, loyaltyOn, new Date());
  const lockNote = locked && (
    <InfoText>{`Transaksi ini terkunci karena masuk ${periodOf(dayKey(tx.createdAt), periods)?.name ?? 'periode loyalitas'} yang sudah selesai. Hanya bisa dilihat; hutangnya tetap bisa dibayar.`}</InfoText>
  );
  const debt = tx.paymentMethod === 'HUTANG';
  const remaining = remainingDebt(tx.total, tx.payments);
  // Transaksi yang masih berlaku: pembayaran yang dikembalikan saat Edit (DIBATALKAN, diganti baris sisanya) tidak ditampilkan
  const payments = cancelled ? tx.payments : tx.payments.filter((payment) => payment.status === 'VALID');
  const rounding = roundingIncluded(tx.items);
  const share = () => router.navigate({ pathname: '/t10', params: { id: tx.id, dari: 'riwayat', bagikan: '1' } });
  // [Cetak] mencetak format nota §2.7 yang sama dengan [Bagikan] (transaksi batal bertanda *** DIBATALKAN ***)
  const notaLines = () => buildNota(tx, notaOptions(loadNotaSettings(), link?.storeName));
  const badge: BadgeKind | null = cancelled ? 'cancelled' : debt ? (tx.paymentStatus === 'LUNAS' ? 'debtPaid' : 'debtOpen') : tx.paymentMethod === 'QRIS' ? 'qris' : null;

  // Item + hitungan (sama untuk kedua versi)
  const body = (
    <>
      {tx.items.map((item, i) => (
        <View key={i} style={{ gap: 2 }}>
          <Row label={itemTitle(item)} value={formatRupiah(itemAmount(item))} />
          {itemNotes(item, settings.defaultMode).map((note, j) => (
            <Row key={j} label={note.label} value={note.amount} indent />
          ))}
        </View>
      ))}
      <Rule />
      <Row label="Subtotal" value={formatRupiah(tx.subtotal)} />
      {rounding && <Row label={rounding} indent />}
      {tx.extraDiscount > 0 && <Row label="Diskon tambahan" value={formatMinusRupiah(tx.extraDiscount)} />}
      {tx.totalRounding !== 0 && <Row label="Pembulatan" value={tx.totalRounding > 0 ? `+${formatRupiah(tx.totalRounding)}` : formatMinusRupiah(-tx.totalRounding)} />}
      <Row label="Total" value={formatRupiah(tx.total)} bold />
      <Row label="Cara bayar" value={METHOD_NAME[tx.paymentMethod]} />
      {tx.paymentMethod === 'TUNAI' && tx.cashReceived !== null && (
        <>
          <Row label="Bayar" value={formatRupiah(tx.cashReceived)} />
          <Row label="Kembalian" value={formatRupiah(tx.changeAmount ?? 0)} />
        </>
      )}
    </>
  );

  // Hutang: riwayat pembayaran, sisa, [Terima Pembayaran] (§2.9)
  const debtPart = debt && (
    <View style={{ gap: t.space.xs }}>
      {spec && <Row label={`Status: ${tx.paymentStatus === 'LUNAS' ? 'Lunas' : 'Belum lunas'}`} />}
      <AppText variant="bodyStrong">Riwayat pembayaran</AppText>
      {payments.length ? payments.map((payment, i) => <Row key={i} label={paymentLabel(payment)} value={formatRupiah(payment.amount)} indent muted={payment.status === 'DIBATALKAN'} />) : <Row label="Belum ada pembayaran" indent />}
      <Row label="Sisa hutang" value={formatRupiah(remaining)} bold />
      {!cancelled && remaining > 0 && <AppButton label="Terima Pembayaran" icon="cash-plus" variant="secondary" onPress={() => setPaying(true)} />}
    </View>
  );

  const ownerPart = (
    <>
      <Row label="HPP" value={formatRupiah(tx.totalHpp)} />
      <Row label="Keuntungan" value={tx.profit < 0 ? formatMinusRupiah(-tx.profit) : formatRupiah(tx.profit)} />
      {/* Jembatan Laporan ↔ Loyalitas (pemilik 27/11/2026, Log Q-374): angka keuntungan transaksi sama di keduanya, hanya
          waktu menghitungnya yang berbeda untuk hutang yang belum lunas. Hilang saat lunas penuh, saat dibatalkan, atau bila
          Loyalitas dimatikan lewat CMS */}
      {debt && !cancelled && tx.paymentStatus !== 'LUNAS' && loyaltyOn && (
        <AppText variant="caption">Di Loyalitas Pelanggan, keuntungan ini baru dihitung setelah hutangnya lunas.</AppText>
      )}
    </>
  );

  // Aksi yang mengubah transaksi: hanya untuk transaksi yang masih sah (§2.9 tiga keadaan). Spesifikasi: berdampingan;
  // usulan: bertumpuk selebar layar (label tidak terpatah, dan jarak antartombol lebih aman dari salah tekan)
  // PIN diminta sebelum membuka halaman Edit (kasir tidak bisa mulai mengubah); draf lama dibuang, mulai dari isi tersimpan
  const editPress = () =>
    pin.guard('untuk mengedit transaksi', () => {
      clearEditCart();
      router.navigate({ pathname: '/t14', params: { id: tx.id } });
    });
  const editButton = (
    <AppButton
      label="Edit Transaksi"
      icon="pencil-outline"
      variant="secondary"
      onPress={editPress}
    />
  );
  const cancelButton = <AppButton label="Batalkan Transaksi" icon="cancel" variant="dangerOutline" onPress={() => setCancelling(true)} />;
  // PIN diminta setelah dialog (akibatnya sudah dibaca), tepat sebelum menyimpan; sama dengan Hapus Produk
  const confirmCancel = (reason: string | null) => {
    setCancelling(false);
    pin.guard('untuk membatalkan transaksi', () => {
      const done = safeSave(() => cancelSale(tx.id, reason), 'batalkan transaksi');
      if (done === undefined) return;
      reloadTx();
      // null = sudah dibatalkan sebelumnya (mis. di HP lain / tombol ditekan dua kali): dijelaskan, tidak diam
      if (done) toast.show(noBreak(`Transaksi dibatalkan. Stok barangnya sudah dikembalikan.${revivedNote(done.revived)}`), 'success');
      else toast.show('Transaksi ini sudah dibatalkan sebelumnya.', 'info');
    });
  };
  const editCancel = !cancelled && (lockNote || (
    <View style={[styles.row, { gap: t.space.sm }]}>
      <View style={styles.flex}>
        <AppButton label="Edit Transaksi" icon="pencil-outline" variant="secondary" onPress={editPress} minHeight={equalSpec.minHeight} onLabelLayout={equalSpec.track('edit')} />
      </View>
      <View style={styles.flex}>
        <AppButton label="Batalkan Transaksi" icon="cancel" variant="dangerOutline" onPress={() => setCancelling(true)} minHeight={equalSpec.minHeight} onLabelLayout={equalSpec.track('batal')} />
      </View>
    </View>
  ));
  // Versi usulan. Modern: satu baris dua tombol berbingkai selebar layar dibagi dua, [Batalkan Transaksi] merah di kiri dan
  // [Edit Transaksi] di kanan (pemilik 17/11/2026, Log Q-260 h; bingkai tetap perlu, ronde 15; selebar layar, pemilik 18/11/2026,
  // Log Q-275 a), lebih pendek dari dua tombol lebar bertumpuk. Klasik tetap dua tombol lebar bertumpuk (jelas dan jauh dari
  // salah tekan)
  const editCancelStacked = !cancelled && (lockNote || (mode === 'klasik' ? (
    <View style={{ gap: t.space.md }}>
      {editButton}
      {cancelButton}
    </View>
  ) : (
    <View style={[styles.row, { gap: t.space.sm }]}>
      {/* Dengan ikon (pemilik 19/11/2026, Log Q-317). Label ringkas "Batalkan" / "Edit": dengan ikon, label lengkap turun 2
          baris di HP 360 (diukur); judul halaman sudah "Detail Transaksi", pembaca layar tetap mendengar nama lengkapnya.
          Label ringkas muat di lebar yang sama, jadi kedua tombol sama lebar lagi (pemilik 19/11/2026, Log Q-321) */}
      <View style={styles.flex}>
        <AppButton
          label="Batalkan"
          accessibilityLabel="Batalkan Transaksi"
          icon="cancel"
          variant="dangerOutline"
          paddingX={DETAIL_BUTTON_PAD}
          minHeight={equalEditCancel.minHeight}
          onLabelLayout={equalEditCancel.track('batal')}
          onPress={() => setCancelling(true)}
        />
      </View>
      <View style={styles.flex}>
        <AppButton
          label="Edit"
          accessibilityLabel="Edit Transaksi"
          icon="pencil-outline"
          variant="secondary"
          paddingX={DETAIL_BUTTON_PAD}
          minHeight={equalEditCancel.minHeight}
          onLabelLayout={equalEditCancel.track('edit')}
          onPress={editPress}
        />
      </View>
    </View>
  )));
  // Riwayat Edit Transaksi (Log Q-174): ringkas, rincian dibuka bila perlu; jejaknya tidak bisa dihapus
  const lastEdit = tx.edits.at(-1);
  const editsPart = lastEdit && (
    <View style={[styles.paper, { borderRadius: t.radius.card }]}>
      <ExpandToggle
        isOpen={editsOpen}
        accessibilityLabel={`Diedit ${tx.edits.length} kali, perubahannya`}
        onToggle={() => setEditsOpen((current) => !current)}
        chevronSize={22}
        style={{ gap: t.space.sm, minHeight: size.touchMin, paddingHorizontal: t.space.md, paddingVertical: t.space.xs }}
      >
        <Icon name="pencil-outline" size={20} color={colors.onSurfaceVariant} />
        <AppText variant="bodyStrong" num style={styles.flex}>
          {noBreak(`Diedit ${tx.edits.length} kali · terakhir ${detailDateTime(lastEdit.editedAt)}`)}
        </AppText>
      </ExpandToggle>
      {editsOpen && (
        <View style={{ paddingHorizontal: t.space.md, paddingBottom: t.space.md, gap: t.space.sm }}>
          {[...tx.edits].reverse().map((editEntry, i) => (
            <View key={i} style={{ gap: 2 }}>
              <AppText variant="bodyStrong" num>
                {noBreak(`${detailDateTime(editEntry.editedAt)} · Total ${formatRupiah(editEntry.totalBefore)} → ${formatRupiah(editEntry.totalAfter)}`)}
              </AppText>
              {editEntry.changes.map((change) => (
                <AppText key={change} num>
                  {keepUnits(noBreak(`• ${change}`))}
                </AppText>
              ))}
            </View>
          ))}
        </View>
      )}
    </View>
  );
  const cancelNote = cancelled && (
    <View style={[styles.note, { gap: 2, padding: t.space.md, borderRadius: t.radius.card }]}>
      <AppText variant="bodyStrong" color="error">
        Transaksi ini dibatalkan
      </AppText>
      <AppText>{tx.cancelReason ? `Alasan: ${tx.cancelReason}` : 'Tanpa alasan.'}</AppText>
    </View>
  );

  const header = (
    <View style={{ gap: 2 }}>
      <View style={[styles.row, styles.wrap, { gap: t.space.sm }]}>
        {/* Nomor tidak pernah terpatah: bila tidak muat sebaris dengan label, labelnya yang turun baris */}
        <AppText variant="section" num style={styles.grow}>
          {noBreak(tx.number)}
        </AppText>
        {spec ? (
          cancelled ? (
            <StatusBadge kind="cancelled" />
          ) : (
            <AppText variant="bodyStrong" color="success">
              ● Valid
            </AppText>
          )
        ) : (
          badge && <StatusBadge kind={badge} />
        )}
      </View>
      <AppText color="onSurfaceVariant">{`${detailDateTime(tx.createdAt)} · ${tx.customer?.name ?? NO_CUSTOMER_LABEL}`}</AppText>
    </View>
  );

  // Alat pratinjau: hanya di build pengembangan (Log Q-378)
  const previewPart = preview && <preview.DetailTransaksiPreview txId={tx.id} isSpecVersion={spec} isFreeTextCancel={params.batal === 'teks'} />;

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: spec ? t.screenBackground : t.listBackground }]} edges={['left', 'right']}>
      <AppHeader title="Detail Transaksi" onBack={() => router.back()} />
      {spec ? (
        <>
          {/* Versi spesifikasi §2.9: satu daftar, HPP & Keuntungan terbuka, semua tombol di bawah tetap */}
          <ScrollView contentContainerStyle={[contentStyle, { padding: size.screenGutter, gap: t.space.xs }]}>
            {header}
            <Rule />
            {body}
            {debtPart}
            {ownerPart}
            {cancelNote}
            {editsPart}
            {previewPart && <View style={{ marginHorizontal: -size.screenGutter }}>{previewPart}</View>}
          </ScrollView>
          <View style={[styles.bottom, { paddingHorizontal: size.screenGutter, paddingTop: t.space.sm, paddingBottom: insets.bottom + t.space.md }]}>
            <View style={[contentStyle, { gap: t.space.sm }]}>
              <PrinterStatusRow />
              <View style={[styles.row, { gap: t.space.sm }]}>
                <View style={styles.flex}>
                  <CetakButton lines={notaLines} />
                </View>
                <View style={styles.flex}>
                  <AppButton label="Bagikan" variant="secondary" onPress={share} />
                </View>
              </View>
              {/* Diberi jarak satu baris dari tiga tombol di atasnya supaya tidak salah tekan (§2.9) */}
              {!cancelled && <View style={{ marginTop: t.space.md }}>{editCancel}</View>}
            </View>
          </View>
        </>
      ) : (
        <>
          {/*
           * Versi usulan (dipilih pemilik, Log Q-158, Q-159): lembar seperti nota; kartu hutang; bagian pemilik tertutup;
           * Edit/Batalkan di paling bawah isi (aksi jarang & berbahaya, sengaja harus digulir). Status printer + [Bagikan]
           * [Cetak] menempel di bawah layar seperti Layar Nota: cetak ulang selalu satu ketukan walau notanya panjang.
           */}
          <ScrollView contentContainerStyle={[contentStyle, { padding: size.screenGutter, gap: t.space.md }]}>
            {header}
            <View style={[styles.paper, { borderRadius: t.radius.card, padding: t.space.md, gap: 2 }]}>{body}</View>
            {debtPart && <View style={[styles.paper, { borderRadius: t.radius.card, padding: t.space.md }]}>{debtPart}</View>}
            {cancelNote}
            {editsPart}
            {/* HPP & Keuntungan tidak langsung terlihat: layar ini sering dibuka di depan pembeli (Q-157 (1)) */}
            <View style={[styles.paper, { borderRadius: t.radius.card }]}>
              <ExpandToggle
                isOpen={ownerOpen}
                accessibilityLabel="Bagian untuk pemilik: HPP dan keuntungan"
                openLabel="Sembunyikan"
                closedLabel="Tampilkan"
                onToggle={() => setOwnerOpen((current) => !current)}
                chevronSize={22}
                chevronColor={colors.primary}
                style={{ gap: t.space.sm, minHeight: size.touchMin, paddingHorizontal: t.space.md }}
              >
                <Icon name="lock-outline" size={20} color={colors.onSurfaceVariant} />
                <AppText variant="bodyStrong" style={styles.flex}>
                  Untuk pemilik
                </AppText>
                {/* Modern: tulisan aksi di samping ˅; Klasik: tulisan ini menjadi tombol [Tampilkan]/[Sembunyikan] ExpandToggle */}
                {mode !== 'klasik' && (
                  <AppText color="primary" variant="bodyStrong">
                    {ownerOpen ? 'Sembunyikan' : 'Tampilkan'}
                  </AppText>
                )}
              </ExpandToggle>
              {ownerOpen && <View style={{ paddingHorizontal: t.space.md, paddingBottom: t.space.md, gap: 2 }}>{ownerPart}</View>}
            </View>
            {/* Aksi yang jarang & berbahaya jauh dari [Cetak] (Q-157 (3)); ikut digulir, diberi jarak lega */}
            {editCancelStacked && <View style={{ marginTop: t.space.lg }}>{editCancelStacked}</View>}
            {previewPart && <View style={{ marginHorizontal: -size.screenGutter }}>{previewPart}</View>}
          </ScrollView>
          <View style={[styles.bottom, { paddingHorizontal: size.screenGutter, paddingTop: t.space.sm, paddingBottom: insets.bottom + t.space.md }]}>
            <View style={[contentStyle, { gap: t.space.sm }]}>
              <PrinterStatusRow />
              <View style={[styles.row, { gap: t.space.sm }]}>
                <View style={styles.flex}>
                  <AppButton label="Bagikan" icon="share-variant-outline" variant="secondary" onPress={share} />
                </View>
                <View style={styles.flex}>
                  <CetakButton lines={notaLines} />
                </View>
              </View>
            </View>
          </View>
        </>
      )}
      {paying && tx.customer && (
        <BayarHutangSheet
          debt={{
            customerId: tx.customer.id,
            remaining,
            open: [{ transaction: { id: tx.id, number: tx.number, customerId: tx.customer.id, createdAt: tx.createdAt, total: tx.total, status: tx.status, paymentMethod: tx.paymentMethod }, remaining }],
          }}
          onSave={(parts, method) => {
            if (pay(tx.customer?.name ?? '', parts, method)) setPaying(false);
          }}
          onClose={() => setPaying(false)}
        />
      )}
      {cancelling && <BatalTransaksiDialog tx={tx} freeText={params.batal === 'teks'} onBack={() => setCancelling(false)} onConfirm={confirmCancel} />}
      {pin.element}
    </SafeAreaView>
  );
}

/** Baris label kiri + angka kanan (`indent`: keterangan di bawah item, menjorok seperti di nota). */
function Row({ label, value, bold, indent, muted }: { label: string; value?: string; bold?: boolean; indent?: boolean; muted?: boolean }) {
  const { t } = useAppTheme();
  return (
    <View style={[styles.row, { gap: t.space.sm, paddingLeft: indent ? t.space.md : 0 }]}>
      <AppText variant={bold ? 'bodyStrong' : 'body'} color={muted || indent ? 'onSurfaceVariant' : 'onSurface'} style={styles.flex}>
        {label}
      </AppText>
      {value !== undefined && (
        <AppText variant={bold ? 'bodyStrong' : 'body'} num>
          {noBreak(value)}
        </AppText>
      )}
    </View>
  );
}

function Rule() {
  const { t } = useAppTheme();
  return <View style={[styles.rule, { marginVertical: t.space.xs }]} />;
}

/** Isian kiri-kanan [Batalkan Transaksi] [Edit Transaksi] Modern supaya label + ikon muat sebaris (Log Q-275 a, Q-317). */
const DETAIL_BUTTON_PAD = 8;

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  grow: { flexGrow: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  wrap: { flexWrap: 'wrap' },
  rule: { borderTopWidth: size.line, borderStyle: 'dashed', borderColor: colors.outlineVariant },
  paper: { backgroundColor: colors.surfaceContainerLowest },
  note: { backgroundColor: colors.errorContainer },
  bottom: { backgroundColor: colors.surfaceContainerLowest, borderTopWidth: size.line, borderTopColor: colors.outlineVariant },
});
