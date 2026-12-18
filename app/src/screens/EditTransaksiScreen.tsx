import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PageList } from '@/components/PageList';
import { ActionButton } from '@/components/ActionButton';
import { AppButton } from '@/components/AppButton';
import { AppHeader } from '@/components/AppHeader';
import { AppText } from '@/components/AppText';
import { AmountRow, BottomPanel, CartItemRow, signedRupiah } from '@/components/CartParts';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { DiskonSheet } from '@/components/DiskonSheet';
import { contentStyle } from '@/components/layout';
import { keepUnits, noBreak } from '@/components/noBreak';
import { CustomerPicker } from '@/components/CustomerPicker';
import { PelangganField } from '@/components/PelangganField';
import { useToast } from '@/components/Toast';
import { useFocusData } from '@/components/useFocusData';
import { useLeaveGuard } from '@/components/useLeaveGuard';
import { useSafeSave } from '@/components/useSafeSave';
import { clearEditCart, loadEditCart, saveEditCart, startEdit } from '@/db/edit-draft';
import { getCustomer } from '@/db/pelanggan';
import { getProduct } from '@/db/produk';
import { updateSale } from '@/db/transaksi';
import { getTransaction, type SavedTransaction } from '@/db/transaksi-baca';
import { editOriginal, editProduct, mdrPercent, revivedNote } from '@/db/transaksi.shared';
import { detailDateTime, METHOD_NAME } from '@/domain/detail-transaksi';
import { checkDiscount, discountOverMessage, isDiscountTooBig } from '@/domain/diskon';
import { cartChanged, composeEdit, earlierDay, editChanges, editPrices, lineTag, moneyLines } from '@/domain/edit-transaksi';
import { modeLabel, removeItem, setCustomer, setExtraDiscount, type CartDraft } from '@/domain/keranjang';
import { NO_CUSTOMER_LABEL, type Customer } from '@/domain/pelanggan';
import type { StoredProduct } from '@/domain/produk-edit';
import { formatMinusRupiah, formatRupiah } from '@/domain/rupiah';
import { formatTanggalPanjang } from '@/domain/tanggal';
import { useStoreLink } from '@/sync/StoreLink';
import { useAppTheme } from '@/theme/ThemeContext';
import { colors, size } from '@/theme/tokens';

/**
 * T-14 Edit Transaksi (Fitur 2 §2.10, Log Q-174), dari [Edit Transaksi] di Detail Transaksi (setelah PIN pemilik bila
 * menyala). Tampilan Keranjang mode edit: judul "Edit TRX-…", tanggal (tidak diubah) dan cara bayar (tidak bisa diubah),
 * baris barang dengan [Ubah] (Isi Jumlah mode edit) / [Hapus] dan tanda "Baru" / "Diubah", [+ Tambah Produk] (pilih
 * produk → Isi Jumlah → kembali ke sini), panel bawah Pelanggan, Subtotal, Diskon tambahan, Pembulatan, Total (+ total
 * sebelumnya bila berubah), [Simpan Perubahan] → dialog ringkasan perubahan + uang yang dikembalikan/ditagih → simpan
 * atomic (`updateSale`) → kembali ke Detail dengan "✓ Perubahan disimpan".
 * - Angka di layar dari `editPrices`, aturan yang sama dengan penyimpanan (`composeEdit`): item tidak diubah tetap harga
 *   aslinya; diubah/baru = harga sekarang dengan pembulatan transaksi itu.
 * - ← dengan perubahan belum disimpan → "Tidak jadi diedit?" [Ya, tidak jadi] [Lanjut edit]; tanpa perubahan → langsung.
 * - Titik aman CMS (U-04): pengaturan fitur baru ditahan selama halaman ini terbuka.
 */
export default function EditTransaksiScreen() {
  const { t } = useAppTheme();
  const params = useLocalSearchParams<{ id?: string }>();
  const [tx] = useState(() => (params.id ? getTransaction(params.id) : null));
  if (!tx || tx.status !== 'VALID') {
    return (
      <SafeAreaView style={[styles.flex, { backgroundColor: t.screenBackground }]} edges={['left', 'right']}>
        <AppHeader title="Edit Transaksi" onBack={() => router.back()} />
        <View style={[contentStyle, { padding: size.screenGutter, gap: t.space.md }]}>
          <AppText>{tx ? 'Transaksi ini sudah dibatalkan, jadi tidak bisa diedit.' : 'Transaksi ini tidak ada di HP ini.'}</AppText>
          <AppButton label="Kembali" variant="secondary" onPress={() => router.back()} />
        </View>
      </SafeAreaView>
    );
  }
  return <EditTransaksi tx={tx} />;
}

/** Draf edit + produk terbaru setiap barang (dibaca ulang saat halaman tampil lagi, mis. setelah Isi Jumlah). */
function loadView(tx: SavedTransaction) {
  const cart = loadEditCart(tx.id) ?? startEdit(tx);
  const products = new Map<string, StoredProduct | null>();
  for (const id of new Set([...cart.items.map((i) => i.productId), ...tx.items.map((i) => i.productId)])) products.set(id, getProduct(id));
  return { cart, products, customer: cart.customerId ? getCustomer(cart.customerId) : null };
}

function EditTransaksi({ tx }: { tx: SavedTransaction }) {
  const { t } = useAppTheme();
  const toast = useToast();
  const safeSave = useSafeSave();
  const { link, holdUpdates } = useStoreLink();
  // Titik aman U-04: tahan pengaturan fitur baru dari CMS selama transaksi diedit (catatan T-14 di Log)
  useEffect(() => holdUpdates(), [holdUpdates]);
  const load = useCallback(() => loadView(tx), [tx]);
  const [view, reload] = useFocusData(load);
  const { cart, products } = view;
  const original = useMemo(() => editOriginal(tx), [tx]);
  const find = useCallback((id: string) => editProduct(products.get(id) ?? null), [products]);
  const { prices, totals } = useMemo(() => editPrices(original, cart, find), [original, cart, find]);
  const changed = cartChanged(original, cart);
  const leave = useLeaveGuard(changed, 'Perubahan yang belum disimpan akan hilang.', { title: 'Tidak jadi diedit?', confirm: 'Ya, tidak jadi', cancel: 'Lanjut edit' });

  const [discountOpen, setDiscountOpen] = useState(false);
  const [pickCustomer, setPickCustomer] = useState(false);
  const [check, setCheck] = useState<ReturnType<typeof checkDiscount>>(null);
  const [confirming, setConfirming] = useState(false);

  const debt = tx.paymentMethod === 'HUTANG';
  const showCustomer = debt || !link || link.features.loyalitas || link.features.hutang;
  const committed = cart.extraDiscount ?? 0;
  const staleDiscount = isDiscountTooBig(totals.subtotal, committed);
  // Stok tersedia per produk = stok sekarang + jumlah yang sudah dipegang transaksi ini (§2.10: 5 → 6 pcs butuh 1 pcs)
  const held = (id: string) => tx.items.find((i) => i.productId === id)?.qty ?? 0;
  const available = (id: string) => (products.get(id)?.stock ?? 0) + held(id);
  const origOf = (id: string) => tx.items.find((i) => i.productId === id);
  const shortOf = (id: string, qty: number) => qty > available(id) && qty > held(id);

  const change = (next: CartDraft) => {
    const ok = safeSave(() => {
      saveEditCart(tx.id, next);
      return true;
    }, 'edit transaksi');
    if (ok) reload();
    return ok;
  };

  const customerName = (id: string | null) => (id ? (getCustomer(id)?.name ?? '') : NO_CUSTOMER_LABEL);
  const chooseCustomer = (customer: Customer | null) => {
    if ((customer?.id ?? null) === (cart.customerId ?? null)) return true;
    return change(setCustomer(cart, customer?.id ?? null, new Date()));
  };

  // Hasil simpan bila disimpan sekarang (stok terbaru): dipakai dialog konfirmasi dan pemeriksaan sebelum simpan
  const preview = () => {
    const stock = new Map([...products].filter(([, product]) => !!product).map(([id, product]) => [id, { stock: product!.stock, value: product!.inventoryValue }]));
    return composeEdit({ original, cart, find, stock, mdrPercent: mdrPercent(), now: new Date() });
  };

  const save = () => {
    if (!cart.items.length) {
      toast.show('Transaksi harus berisi minimal 1 barang. Untuk membatalkan seluruhnya, pakai Batalkan Transaksi di Detail Transaksi.', 'error');
      return;
    }
    if (!changed) {
      toast.show('Belum ada yang diubah. Ubah barang, pelanggan, atau diskon dulu, atau tekan Kembali.', 'info');
      return;
    }
    if (cart.items.some((i) => shortOf(i.productId, i.qty))) {
      toast.show('Ada barang yang jumlahnya melebihi stok. Lihat tulisan merah di daftar barang.', 'error');
      return;
    }
    if (staleDiscount) {
      setDiscountOpen(true);
      return;
    }
    const previewResult = preview();
    if (!previewResult.ok) {
      explain(previewResult.reason, 'productId' in previewResult ? previewResult.productId : null);
      return;
    }
    // Diskon besar / dijual rugi → tanya dulu (Log Q-101 e), dengan HPP yang akan tersimpan
    const discountCheck = checkDiscount(totals.subtotal, totals.extraDiscount, totals.total, previewResult.record.totalHpp);
    if (discountCheck) {
      setCheck(discountCheck);
      return;
    }
    setConfirming(true);
  };

  const explain = (reason: string, productId: string | null) => {
    const name = productId ? (products.get(productId)?.name ?? origOf(productId)?.productName ?? '') : '';
    const text: Record<string, string> = {
      customer: 'Transaksi hutang harus punya pelanggan. Pilih pelanggannya dulu.',
      'customer-gone': 'Pelanggan transaksi ini sudah dihapus, jadi hutangnya tidak bisa bertambah. Pilih pelanggan lain dulu.',
      stock: `Stok ${name} tidak cukup untuk jumlah ini. Kurangi jumlahnya lewat Ubah.`,
      missing: `${name} sudah dihapus dari Kelola Produk & Stok, jadi jumlah atau harganya tidak bisa diubah. Kembalikan seperti semula atau hapus barang ini.`,
      empty: 'Transaksi harus berisi minimal 1 barang.',
      gone: 'Transaksi ini sudah dibatalkan atau tidak ada lagi. Perubahan tidak disimpan.',
      unchanged: 'Belum ada yang diubah.',
    };
    toast.show(noBreak(text[reason] ?? 'Perubahan belum bisa disimpan.'), 'error');
  };

  const commit = () => {
    setConfirming(false);
    const saveResult = safeSave(() => updateSale(tx.id, cart, new Date()), 'edit transaksi');
    if (!saveResult) return;
    if (!saveResult.ok) {
      explain(saveResult.reason, null);
      if (saveResult.reason === 'stock' || saveResult.reason === 'missing') toast.show(noBreak(saveResult.reason === 'stock' ? `Stok ${saveResult.productName} tidak cukup. Kurangi jumlahnya lewat Ubah.` : `${saveResult.productName} sudah dihapus dari Kelola Produk & Stok.`), 'error');
      if (saveResult.reason === 'gone') leave.leaveAfterSave();
      return;
    }
    clearEditCart();
    toast.show(noBreak(`✓ Perubahan disimpan${saveResult.revived.length ? `.${revivedNote(saveResult.revived)}` : ''}`), 'success');
    leave.leaveAfterSave();
  };

  const lines = cart.items;
  const totalChanged = totals.total !== tx.total;
  const title = noBreak(`Edit ${tx.number}`);

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: colors.surfaceContainerLowest }]} edges={['left', 'right']}>
      <AppHeader title={title} onBack={() => router.back()} />
      <View style={styles.flex}>
        <PageList
          style={styles.flex}
          data={lines}
          keyExtractor={(i) => i.productId}
          initialNumToRender={5}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[contentStyle, { paddingHorizontal: size.screenGutter, paddingTop: t.space.md, paddingBottom: t.space.sm }]}
          ListHeaderComponent={
            <View style={{ gap: 2, paddingBottom: t.space.sm }}>
              <AppText color="onSurfaceVariant" num>{`${detailDateTime(tx.createdAt)} (tidak diubah)`}</AppText>
              <AppText color="onSurfaceVariant">{`Cara bayar: ${METHOD_NAME[tx.paymentMethod]} (tidak bisa diubah)`}</AppText>
            </View>
          }
          renderItem={({ item, index }) => {
            const product = products.get(item.productId) ?? null;
            const orig = origOf(item.productId);
            const name = product?.name ?? orig?.productName ?? '';
            const unit = product?.unit ?? orig?.unit ?? 'pcs';
            return (
              <CartItemRow
                line={{ item, product: { name, unit, stock: available(item.productId) } }}
                final={prices[index].final}
                calc={prices[index].calc}
                rounding={prices[index].rounding}
                label={modeLabel(item.mode, 'sisa')}
                short={shortOf(item.productId, item.qty)}
                divider={index > 0}
                tag={lineTag(item, orig)}
                onRemove={() => {
                  if (change(removeItem(cart, item.productId, new Date()))) toast.show(noBreak(`${name} dihapus dari transaksi.`), 'info');
                }}
                onEdit={() => {
                  if (!product) {
                    toast.show(noBreak(`${name} sudah dihapus dari Kelola Produk & Stok, jadi jumlahnya tidak bisa diubah. Barang ini tetap bisa dihapus dari transaksi.`), 'info');
                    return;
                  }
                  router.navigate({ pathname: '/t03', params: { id: item.productId, ubah: '1', edit: tx.id } });
                }}
              />
            );
          }}
          ListEmptyComponent={
            <AppText style={{ paddingVertical: t.space.lg }}>Semua barang sudah dihapus. Tambah barang, atau tekan Kembali untuk tidak jadi diedit.</AppText>
          }
          ListFooterComponent={
            <View style={{ paddingTop: t.space.md }}>
              {/* navigate (bukan push): ketukan ganda tidak membuka halaman pilih produk dua kali */}
              <AppButton label="Tambah Produk" icon="plus" variant="secondary" onPress={() => router.navigate({ pathname: '/t01', params: { edit: tx.id } })} />
            </View>
          }
        />

        {/* Panel bawah tetap (§2.10, sama dengan Keranjang) */}
        <BottomPanel>
          {/* Hutang wajib bernama: tanpa ✕ (sama dengan Pembayaran) */}
          {showCustomer && <PelangganField customer={view.customer} onPress={() => setPickCustomer(true)} onClear={debt ? undefined : () => chooseCustomer(null)} />}
          <View>
            <AmountRow label="Subtotal" value={formatRupiah(totals.subtotal)} />
            {tx.roundingMode === 'item' && totals.itemRounding !== 0 && <AppText variant="caption" num>{`termasuk pembulatan ${signedRupiah(totals.itemRounding)}`}</AppText>}
          </View>
          <View style={[styles.row, { gap: t.space.sm }]}>
            <AppText style={styles.flex}>Diskon tambahan</AppText>
            {committed > 0 ? (
              <>
                <ActionButton icon="square-edit-outline" label="Ubah" accessibilityLabel="Ubah diskon" primary onPress={() => setDiscountOpen(true)} />
                <AppText num>{formatMinusRupiah(totals.extraDiscount)}</AppText>
              </>
            ) : (
              <AppButton label="Tambah Diskon" variant="text" icon="plus" edge="end" compact onPress={() => setDiscountOpen(true)} />
            )}
          </View>
          {staleDiscount && <AppText color="error">{noBreak(`${discountOverMessage(totals.subtotal)} Tekan Ubah untuk mengganti diskonnya.`)}</AppText>}
          {tx.roundingMode === 'total' && totals.totalRounding !== 0 && <AmountRow label="Pembulatan" value={signedRupiah(totals.totalRounding)} />}
          <View>
            <View style={[styles.row, { gap: t.space.sm }]}>
              <AppText variant="section" style={styles.flex}>
                Total
              </AppText>
              <AppText variant="section" num accessibilityLiveRegion="polite">
                {formatRupiah(totals.total)}
              </AppText>
            </View>
            {/* Total sebelum diedit, supaya selisihnya langsung terlihat (usulan AI, Log Q-174) */}
            {totalChanged && <AppText variant="caption" num style={styles.right}>{`sebelumnya ${formatRupiah(tx.total)}`}</AppText>}
          </View>
          <AppButton label="Simpan Perubahan" icon="check" onPress={save} />
        </BottomPanel>
      </View>

      {discountOpen && (
        <DiskonSheet
          subtotal={totals.subtotal}
          totalFor={(amount) => editPrices(original, { ...cart, extraDiscount: amount }, find).totals.total}
          current={committed}
          onSave={(amount) => {
            setDiscountOpen(false);
            if (amount === committed) return;
            if (change(setExtraDiscount(cart, amount, new Date()))) toast.show(amount ? `Diskon ${formatRupiah(amount)} dipakai.` : 'Diskon dihapus.', 'info');
          }}
          onClose={() => setDiscountOpen(false)}
        />
      )}

      {/* Hutang wajib bernama (§2.4): [Tanpa nama] nonaktif dan dijelaskan saat ditekan */}
      {pickCustomer && <CustomerPicker isCustomerRequired={debt} selectedId={cart.customerId ?? null} onChoose={chooseCustomer} onClose={() => setPickCustomer(false)} />}

      {check && (
        <ConfirmDialog
          visible
          title={check.title}
          confirmLabel="Tetap lanjut"
          cancelLabel="Periksa lagi"
          onCancel={() => setCheck(null)}
          onConfirm={() => {
            setCheck(null);
            setConfirming(true);
          }}
        >
          {check.lines.map((line) => (
            <AppText key={line} num>
              {line}
            </AppText>
          ))}
        </ConfirmDialog>
      )}

      {confirming && <ConfirmSave tx={tx} cart={cart} preview={preview} customerName={customerName} onCancel={() => setConfirming(false)} onConfirm={commit} />}

      {leave.dialog}
    </SafeAreaView>
  );
}

/**
 * Dialog "Simpan Perubahan?" (§2.10): daftar perubahan (selalu tampil), Total lama ↓ Total baru, uang yang dikembalikan /
 * ditagih (Tunai, QRIS) atau sisa hutang lama → baru (Hutang), stok disesuaikan, dan peringatan bila transaksinya dari hari
 * sebelumnya (Laporan tanggal itu ikut berubah, Log Q-174).
 */
function ConfirmSave({
  tx,
  cart,
  preview,
  customerName,
  onCancel,
  onConfirm,
}: {
  tx: SavedTransaction;
  cart: CartDraft;
  preview: () => ReturnType<typeof composeEdit>;
  customerName: (id: string | null) => string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const { t } = useAppTheme();
  const [initialPreview] = useState(preview);
  if (!initialPreview.ok) return null;
  const original = editOriginal(tx);
  const changes = editChanges(original, cart, initialPreview.record.items, customerName);
  const money = moneyLines(original, initialPreview.record.total);
  const same = initialPreview.record.total === tx.total;
  return (
    <ConfirmDialog visible title="Simpan Perubahan?" confirmLabel="Simpan" cancelLabel="Batal" onCancel={onCancel} onConfirm={onConfirm}>
      <AppText variant="bodyStrong">Perubahan:</AppText>
      {changes.map((change) => (
        <AppText key={change} num>
          {keepUnits(noBreak(`• ${change}`))}
        </AppText>
      ))}
      <View style={[styles.rule, { marginVertical: t.space.xs }]} />
      {same ? (
        <AmountRow label="Total tetap" value={formatRupiah(tx.total)} />
      ) : (
        <>
          <AmountRow label="Total lama" value={formatRupiah(tx.total)} />
          <AmountRow label="Total baru" value={formatRupiah(initialPreview.record.total)} />
        </>
      )}
      {money.map((moneyRow) => (
        <View key={moneyRow.label} style={[styles.row, { gap: t.space.sm }]}>
          <AppText variant="bodyStrong" style={styles.flex}>
            {moneyRow.label}
          </AppText>
          <AppText variant="bodyStrong" num>
            {moneyRow.value}
          </AppText>
        </View>
      ))}
      {initialPreview.stockAfter.size > 0 && <AppText>Stok produk akan disesuaikan.</AppText>}
      {earlierDay(tx.createdAt, new Date()) && <AppText color="onSurfaceVariant">{noBreak(`Transaksi ini tanggal ${formatTanggalPanjang(tx.createdAt)}: Laporan tanggal itu ikut berubah.`)}</AppText>}
    </ConfirmDialog>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  right: { textAlign: 'right' },
  rule: { height: 1, backgroundColor: colors.outlineVariant },
});
