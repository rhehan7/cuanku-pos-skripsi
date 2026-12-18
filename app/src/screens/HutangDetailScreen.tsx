import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { preview } from '@/build/preview';
import { AppButton } from '@/components/AppButton';
import { AppHeader } from '@/components/AppHeader';
import { AppText } from '@/components/AppText';
import { BayarHutangSheet } from '@/components/BayarHutangSheet';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { pressFeedback } from '@/components/feedback';
import { Icon } from '@/components/Icon';
import { InfoText } from '@/components/InfoText';
import { contentStyle, useScrollEndSpace } from '@/components/layout';
import { noBreak } from '@/components/noBreak';
import { PelangganDialog } from '@/components/PelangganDialog';
import { PressOverlay } from '@/components/PressOverlay';
import { useToast } from '@/components/Toast';
import { useDebtPayment } from '@/components/useDebtPayment';
import { useFocusData } from '@/components/useFocusData';
import { listDebts } from '@/db/hutang';
import { loadNotaSettings, loadQris } from '@/db/pengaturan';
import { getCustomer } from '@/db/pelanggan';
import { debtReminderMessage, payOffAll, type CustomerDebt, type OpenDebt } from '@/domain/hutang';
import { notaStoreName } from '@/domain/nota';
import { formatPhone, waNumber } from '@/domain/pelanggan';
import { formatRupiah } from '@/domain/rupiah';
import { useStoreLink } from '@/sync/StoreLink';
import { raised } from '@/theme/raised';
import { useAppTheme } from '@/theme/ThemeContext';
import { colors, size } from '@/theme/tokens';
import { twoDigits as two } from '@/domain/tanggal';

/** Nama toko bila HP belum diaktifkan ke CMS (toko pilot); sama dengan Layar Nota. */
const shortDate = (date: Date) => `${two(date.getDate())}/${two(date.getMonth() + 1)}`;
/** Hutang satu transaksi sebagai "hutang pelanggan" berisi satu transaksi (untuk sheet bayar). */
const single = (customerId: string, openDebt: OpenDebt): CustomerDebt => ({ customerId, remaining: openDebt.remaining, open: [openDebt] });
/** No. HP tersimpan ("081234…") → format internasional untuk tautan WhatsApp ("6281234…"). */

/**
 * T-17 Hutang Pelanggan — detail per pelanggan (Fitur 2 §2.12). Dua versi dibuat untuk dibandingkan (Log Q-160); pemilik
 * memilih versi usulan (Q-161), versi spesifikasi disimpan sebagai pembanding UAT:
 * - Usulan (bawaan, `/t17`): satu tombol utama [Terima Pembayaran] per pelanggan; jumlahnya dibagi otomatis dari transaksi
 *   paling lama dulu (pembeli biasanya bilang "bayar 20 ribu", bukan memilih nota); baris transaksi → Detail Transaksi.
 * - Spesifikasi (pembanding UAT, `?versi=spesifikasi`): [Bayar] di setiap transaksi (kasir memilih) + [Lunasi semua] di bawah.
 * Keduanya: Sisa hutang besar, [Kirim pengingat (WhatsApp)] bila ada No. HP, [Ubah] data pelanggan di header,
 * bayar lewat sheet T-18 lalu Bukti Pembayaran (T-19).
 */
export default function HutangDetailScreen() {
  const { t } = useAppTheme();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const { link } = useStoreLink();
  const params = useLocalSearchParams<{ pelanggan?: string; versi?: string }>();
  const spec = params.versi === 'spesifikasi';
  const customerId = params.pelanggan ?? '';
  const load = useCallback(() => ({ customer: getCustomer(customerId), debt: listDebts().find((debt) => debt.customerId === customerId) ?? null }), [customerId]);
  const [data, reload] = useFocusData(load);
  // `whole` = seluruh hutang pelanggan ([Terima Pembayaran]) atau satu transaksi ([Bayar] per baris); menentukan label sheet
  const [paying, setPaying] = useState<{ debt: CustomerDebt; whole: boolean } | null>(null);
  const [payAll, setPayAll] = useState(false);
  const [editing, setEditing] = useState(false);
  const pay = useDebtPayment(reload);
  const { customer, debt } = data;
  const name = customer?.name ?? 'Pelanggan';
  // Tanpa tombol bawah (versi yang dipakai), isi halaman sendiri yang menyisakan tempat bilah navigasi HP (Log Q-525)
  const hasBottomBar = spec && !!debt;
  const endSpace = useScrollEndSpace();

  const remind = () => {
    if (!customer?.phone || !debt) return;
    // Pengingat memakai nama yang dikenal pembeli, sama dengan kepala nota (Log Q-215)
    const msg = debtReminderMessage(name, notaStoreName(loadNotaSettings().name, link?.storeName), debt);
    // Membuka WhatsApp dengan pesan siap kirim; kasir masih bisa mengubahnya sebelum mengirim
    Linking.openURL(`https://wa.me/${waNumber(customer.phone)}?text=${encodeURIComponent(msg)}`).catch(() => toast.show('WhatsApp tidak bisa dibuka di HP ini.', 'error'));
  };
  const save = (parts: { transactionId: string; amount: number }[], method: 'TUNAI' | 'QRIS') => {
    if (pay(name, parts, method)) {
      setPaying(null);
      setPayAll(false);
    }
  };

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: t.screenBackground }]} edges={['left', 'right']}>
      <AppHeader
        title={name}
        onBack={() => router.back()}
        action={customer ? { icon: 'square-edit-outline', label: 'Ubah', accessibilityLabel: 'Ubah data pelanggan', onPress: () => setEditing(true) } : undefined}
      />
      <ScrollView contentContainerStyle={[contentStyle, { padding: size.screenGutter, gap: t.space.md, paddingBottom: hasBottomBar ? size.screenGutter : endSpace }]}>
        <View style={[styles.row, { gap: t.space.sm }]}>
          {/* "Total": jumlah sisa semua transaksi belum lunas di bawahnya (pemilik 09/11/2026, Log Q-166) */}
          <AppText variant="section" style={styles.flex}>
            Total sisa hutang
          </AppText>
          <AppText variant="amount" num>
            {formatRupiah(debt?.remaining ?? 0)}
          </AppText>
        </View>
        {!debt ? (
          <View style={{ gap: t.space.xs }}>
            <AppText>{`${name} tidak punya hutang lagi. Semua transaksinya sudah lunas.`}</AppText>
            <AppButton label="Kembali ke Hutang Pelanggan" variant="secondary" onPress={() => router.back()} />
          </View>
        ) : (
          <>
            {!spec && <AppButton label="Terima Pembayaran" icon="cash-plus" onPress={() => setPaying({ debt, whole: true })} />}
            {customer?.phone ? (
              <AppButton label="Kirim pengingat (WhatsApp)" icon="whatsapp" variant="secondary" onPress={remind} />
            ) : (
              <InfoText>Isi No. HP pelanggan lewat [Ubah] di atas untuk mengirim pengingat WhatsApp.</InfoText>
            )}
            {customer?.phone && (
              <AppText variant="caption" color="onSurfaceVariant">
                {noBreak(`No. HP ${formatPhone(customer.phone)}`)}
              </AppText>
            )}
            <AppText variant="bodyStrong">{`Transaksi belum lunas (${debt.open.length})`}</AppText>
            <View style={{ gap: t.space.sm }}>
              {debt.open.map((openDebt) => (
                <OpenRow key={openDebt.transaction.id} debt={openDebt} spec={spec} onOpen={() => router.navigate({ pathname: '/t13', params: { id: openDebt.transaction.id } })} onPay={() => setPaying({ debt: single(customerId, openDebt), whole: false })} />
              ))}
            </View>
          </>
        )}
        {/* Alat pratinjau: hanya di build pengembangan (Log Q-378) */}
        {preview && (
          <View style={{ marginHorizontal: -size.screenGutter }}>
            <preview.HutangDetailPreview customerId={customerId} isSpecVersion={spec} />
          </View>
        )}
      </ScrollView>

      {/* Versi spesifikasi: [Lunasi semua] di bawah (§2.12) */}
      {hasBottomBar && (
        <View style={[styles.bottom, { paddingHorizontal: size.screenGutter, paddingTop: t.space.sm, paddingBottom: insets.bottom + t.space.md }]}>
          <View style={contentStyle}>
            <AppButton label="Lunasi semua" icon="check-all" onPress={() => setPayAll(true)} />
          </View>
        </View>
      )}

      {paying && (
        <BayarHutangSheet
          debt={paying.debt}
          whole={paying.whole}
          onSave={save}
          onClose={() => setPaying(null)}
        />
      )}
      {payAll && debt && (
        <ConfirmDialog visible title="Lunasi semua hutang?" confirmLabel="Lunasi" onCancel={() => setPayAll(false)} onConfirm={() => save(payOffAll(debt), 'TUNAI')}>
          <AppText>{noBreak(`${debt.open.length} transaksi ${name} dilunasi sekaligus sebesar ${formatRupiah(debt.remaining)}, dibayar Tunai.`)}</AppText>
          {/* Versi pembanding UAT ini selalu Tunai; kalimat QRIS hanya benar selama gambar QRIS belum diatur */}
          {!loadQris() && (
            <AppText variant="caption" color="onSurfaceVariant">
              QRIS bisa dipakai setelah gambar QRIS toko diatur.
            </AppText>
          )}
        </ConfirmDialog>
      )}
      {editing && customer && (
        <PelangganDialog
          mode="ubah"
          customer={customer}
          onSaved={() => {
            setEditing(false);
            reload();
            toast.show('Data pelanggan disimpan.', 'success');
          }}
          onCancel={() => setEditing(false)}
          onMissing={() => {
            setEditing(false);
            toast.show('Pelanggan ini sudah tidak ada.', 'info');
          }}
          onUnchanged={() => {
            setEditing(false);
            toast.show('Data pelanggan tidak berubah.', 'info');
          }}
        />
      )}
    </SafeAreaView>
  );
}

/**
 * Satu transaksi belum lunas: "TRX-… · 02/10", "Total Rp… · sisa Rp…". Usulan: baris bisa ditekan → Detail Transaksi.
 * Spesifikasi: [Bayar] di kanan (kasir memilih transaksi yang dibayar).
 */
function OpenRow({ debt, spec, onOpen, onPay }: { debt: OpenDebt; spec: boolean; onOpen: () => void; onPay: () => void }) {
  const { mode, t } = useAppTheme();
  const klasik = mode === 'klasik';
  const tx = debt.transaction;
  const lines = (
    <View style={[styles.flex, { gap: 2 }]}>
      <AppText variant="bodyStrong" num>
        {noBreak(`${tx.number} · ${shortDate(tx.createdAt)}`)}
      </AppText>
      <AppText color="onSurfaceVariant" num>
        {noBreak(`Total ${formatRupiah(tx.total)} · sisa ${formatRupiah(debt.remaining)}`)}
      </AppText>
    </View>
  );
  const box = { borderRadius: t.radius.card, borderWidth: t.border.button, borderColor: klasik ? colors.outline : colors.outlineVariant, padding: t.space.md };
  if (spec) {
    return (
      <View style={[styles.row, styles.card, box, { gap: t.space.sm }]}>
        {lines}
        <AppButton label="Bayar" variant="secondary" compact onPress={onPay} />
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${tx.number}, sisa ${formatRupiah(debt.remaining)}. Buka detail transaksi`}
      onPressIn={() => pressFeedback(mode)}
      onPress={onOpen}
      style={({ pressed }) => [styles.row, styles.card, box, { gap: t.space.sm, overflow: 'hidden' }, klasik && raised('neutral', pressed, t.border.button)]}
    >
      {({ pressed }) => (
        <>
          {lines}
          {/* Klasik: baris sudah timbul (= bisa ditekan), jadi tanpa › (sama dengan Hutang & Riwayat, Log Q-449) */}
          {!klasik && <Icon name="chevron-right" size={22} color={colors.onSurfaceVariant} />}
          {pressed && !klasik && <PressOverlay contentColor={colors.onSurface} radius={t.radius.card} />}
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center' },
  card: { backgroundColor: colors.surfaceContainerLowest },
  bottom: { backgroundColor: colors.surfaceContainerLowest, borderTopWidth: size.line, borderTopColor: colors.outlineVariant },
});
