import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import * as Crypto from 'expo-crypto';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { preview } from '@/build/preview';
import { PageList } from '@/components/PageList';
import { ActionButton } from '@/components/ActionButton';
import { AppButton } from '@/components/AppButton';
import { AppHeader } from '@/components/AppHeader';
import { AppText } from '@/components/AppText';
import { AmountRow, BottomPanel, CartItemRow, signedRupiah } from '@/components/CartParts';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { DiskonSheet } from '@/components/DiskonSheet';
import { Icon } from '@/components/Icon';
import { contentStyle } from '@/components/layout';
import { noBreak } from '@/components/noBreak';
import { Notice } from '@/components/Notice';
import { PelangganField } from '@/components/PelangganField';
import { CustomerPicker } from '@/components/CustomerPicker';
import { useToast } from '@/components/Toast';
import { useFocusData } from '@/components/useFocusData';
import { useSafeSave } from '@/components/useSafeSave';
import { loadCartView, saveCart, type CartViewLine } from '@/db/keranjang';
import { getOrder, listOrders, orderNumbersWithPrefix, saveOrder } from '@/db/pesanan';
import { editingOrderId, orderCartItems, setEditingOrder, setPayingOrder, stopPayingOrder } from '@/db/pesanan-keranjang';
import { nextOrderNumber, orderNumberPrefix, type Order } from '@/domain/pesanan';
import { useEqualButtons } from '@/components/useEqualButtons';
import { useUat } from '@/components/UatChoices';
import { loadPriceSettings } from '@/db/pengaturan';
import { checkDiscount, discountOverMessage, estimateHpp, isDiscountTooBig } from '@/domain/diskon';
import { cartTotals, EMPTY_CART, formatQty, modeLabel, removeItem, setCustomer, setExtraDiscount, type CartDraft } from '@/domain/keranjang';
import type { Customer } from '@/domain/pelanggan';
import { formatMinusRupiah, formatRupiah } from '@/domain/rupiah';
import { useStoreLink } from '@/sync/StoreLink';
import { useAppTheme } from '@/theme/ThemeContext';
import { colors, size } from '@/theme/tokens';

/** "−Rp2.000" / "+Rp300" (C.5: nilai minus dan tambahan pembulatan ditulis dengan tanda). */
/**
 * T-05 Keranjang (Fitur 2 §2.3, Diskon tambahan §2.5), dibuka dari [Lihat Keranjang] di Catat Transaksi.
 * - Daftar item bergulir, dipisah garis tipis seperti nota kertas; tiap baris: nama, jumlah, harga akhir (harga hitungan
 *   dicoret bila ada diskon item), label cara hitung bukan bawaan, dan kolom [Ubah] (Isi Jumlah mode ubah) + [Hapus]
 *   (Log Q-108).
 * - Panel bawah tetap: Pelanggan, Subtotal (+ "termasuk pembulatan" mode Per item), Diskon tambahan, Pembulatan (mode Per
 *   total), TOTAL, [Lanjut Bayar]. Urutan = urutan hitung (E.3). Semua angka dari `cartTotals`, rumus yang sama dengan
 *   transaksi yang disimpan, jadi angka di sini selalu sama dengan nota.
 * - Diskon tambahan diisi di bottom sheet tersendiri (DiskonSheet, Log Q-115): [Simpan Diskon] = dipakai, [Hapus diskon]
 *   = dihapus, [Tutup] / Kembali = tidak berubah; diskon harus kurang dari Subtotal (Log Q-107 b).
 * - Stok belum berkurang di sini (§2 prinsip utama); item yang jumlahnya kini melebihi stok ditandai merah.
 * - Titik aman CMS (U-04) sudah ditahan oleh Catat Transaksi yang ada di bawah halaman ini di tumpukan.
 */
export default function KeranjangScreen() {
  const { t } = useAppTheme();
  const toast = useToast();
  const safeSave = useSafeSave();
  const { link } = useStoreLink();
  // Dibaca ulang setiap halaman tampil lagi: item yang diubah di Isi Jumlah, harga/stok yang diubah di halaman lain
  const [view, reload] = useFocusData(loadCartView);
  const [settings] = useFocusData(loadPriceSettings);
  const [askClear, setAskClear] = useState(false);
  // Pilih Pelanggan (T-06) hanya digambar saat dibuka; `?pelanggan=1` = langsung terbuka (tautan Pratinjau)
  const params = useLocalSearchParams<{ pelanggan?: string }>();
  const [pickCustomer, setPickCustomer] = useState(params.pelanggan === '1');
  // Dialog Tambah Pelanggan (T-07): isi awal kolom Nama (ketikan pencarian); null = tertutup
  const [check, setCheck] = useState<ReturnType<typeof checkDiscount>>(null);

  // Sheet Diskon tambahan (Log Q-115) hanya digambar saat dibuka
  const [discountOpen, setDiscountOpen] = useState(false);

  const committed = view.cart.extraDiscount ?? 0;
  const lines = view.lines;
  const cartLines = useMemo(() => lines.map((line) => ({ item: line.item, product: line.product, pkgs: line.product.packages ?? [] })), [lines]);
  const totals = useMemo(() => cartTotals(cartLines, settings, committed), [cartLines, settings, committed]);
  // Diskon tersimpan yang kini tidak kurang dari Subtotal lagi (ada barang yang dihapus/dikurangi setelah diskon diisi)
  const staleDiscount = isDiscountTooBig(totals.subtotal, committed);

  // Item yang jumlahnya kini melebihi stok (stok berkurang lewat halaman lain setelah item masuk keranjang)
  const shortOf = (cartViewLine: CartViewLine) => cartViewLine.item.qty > cartViewLine.product.stock;
  const hasShort = lines.some(shortOf);

  // Baris Pelanggan hilang hanya bila Loyalitas dan Hutang sama-sama dimatikan dari CMS (§2.3, §2.13)
  // Pesanan juga butuh nama pelanggan (pesanan dicatat atas nama pemesan, Log Q-294)
  const ordersOn = !link || link.features.pesanan;
  const showCustomer = !link || link.features.loyalitas || link.features.hutang || ordersOn;

  const change = (next: CartDraft) => {
    const ok = safeSave(() => {
      saveCart(next);
      return true;
    }, 'keranjang');
    if (ok) reload();
    return ok;
  };

  const openDiscount = () => setDiscountOpen(true);

  // [Simpan Diskon] / [Hapus diskon] di sheet: disimpan ke draf + dijelaskan setelah sheet tertutup (pesan tertutup sheet)
  const saveDiscount = (amount: number) => {
    setDiscountOpen(false);
    if (amount === committed) return;
    if (!change(setExtraDiscount(view.cart, amount, new Date()))) return;
    toast.show(amount ? `Diskon ${formatRupiah(amount)} dipakai.` : 'Diskon dihapus.', 'info');
  };

  // Pembanding UAT (Log Q-289 H): [Hapus] barang ditanya dulu, untuk user awam yang bisa salah tekan
  const { choices } = useUat();
  const [askRemove, setAskRemove] = useState<CartViewLine | null>(null);
  const askOrRemove = (cartViewLine: CartViewLine) => (choices.hapusBarang === 'tanya' ? setAskRemove(cartViewLine) : remove(cartViewLine));

  const remove = (cartLine: CartViewLine) => {
    setAskRemove(null);
    if (!change(removeItem(view.cart, cartLine.item.productId, new Date()))) return;
    toast.show(noBreak(`${cartLine.product.name} dihapus dari keranjang.`), 'info');
  };

  // Pelanggan dipilih di sheet (atau Tanpa nama / ✕): disimpan di draf, sheet ditutup
  const chooseCustomer = (customer: Customer | null) => {
    if ((customer?.id ?? null) === (view.customer?.id ?? null)) return true;
    return change(setCustomer(view.cart, customer?.id ?? null, new Date()));
  };

  const clear = () => {
    setAskClear(false);
    if (!change(EMPTY_CART)) return;
    // Pesanan yang sedang dibayar (pratinjau Q-285) kembali "Belum dibayar"
    stopPayingOrder();
    toast.show('Keranjang dikosongkan.', 'info');
    router.back();
  };

  // Produk yang sudah dihapus sejak masuk keranjang dikeluarkan atas tindakan user (tidak diam-diam)
  const dropMissing = () => {
    const missing = new Set(view.missing);
    change({ ...view.cart, items: view.cart.items.filter((i) => !missing.has(i.productId)), updatedAt: new Date().toISOString() });
  };

  /*
   * Pratinjau Pesanan lewat WhatsApp (pemilik 18/11/2026, Log Q-285): isi keranjang disimpan sebagai pesanan atas nama
   * pelanggan, BELUM dibayar (stok belum berkurang), lalu Nota Pesanan dibuka untuk dikirim ke WhatsApp. Harga dicatat saat
   * ini (yang dikirim ke pelanggan). Wajib atas nama pelanggan: nota dikirim ke pemesannya.
   */
  // Pelanggan yang sama masih punya pesanan belum dibayar → ditanya: digabung ke pesanan itu atau dibuat pesanan baru
  const [askMerge, setAskMerge] = useState<Order | null>(null);
  const mergeInto = (previous: Order) => {
    setAskMerge(null);
    const ok = change({
      items: orderCartItems(previous, view.cart.items),
      extraDiscount: (previous.extraDiscount ?? 0) + (view.cart.extraDiscount ?? 0) || undefined,
      customerId: previous.customerId,
      updatedAt: new Date().toISOString(),
    });
    if (!ok) return;
    // Keranjang kini berisi gabungan: diperiksa dulu, lalu [Simpan Perubahan] menimpa pesanan lama (nomor tetap)
    setEditingOrder(previous.id);
    reloadEditing();
    toast.show(noBreak(`Barang digabung dengan pesanan ${previous.number}. Periksa, lalu tekan Simpan Perubahan.`), 'info');
  };

  const saveAsOrder = (allowNew = false) => {
    if (hasShort) {
      toast.show('Ada barang yang jumlahnya melebihi stok. Lihat tulisan merah di daftar barang.', 'error');
      return;
    }
    if (!view.customer) {
      toast.show('Pilih pelanggan dulu: pesanan dicatat atas nama pemesan.', 'info');
      setPickCustomer(true);
      return;
    }
    const customer = view.customer;
    if (!editingId && !allowNew) {
      const previous = listOrders().find((order) => order.customerId === customer.id);
      if (previous) {
        setAskMerge(previous);
        return;
      }
    }
    const now = new Date();
    // Sedang mengubah pesanan: pesanan yang sama ditimpa (nomor dan waktu dibuat tetap)
    const editing = editingId ? getOrder(editingId) : null;
    const id = safeSave(() => {
      const orderId = editing?.id ?? Crypto.randomUUID();
      saveOrder({
        id: orderId,
        number: editing?.number ?? nextOrderNumber(now, orderNumbersWithPrefix(orderNumberPrefix(now))),
        createdAt: editing?.createdAt ?? now.toISOString(),
        updatedAt: editing ? now.toISOString() : undefined,
        customerId: customer.id,
        customerName: customer.name,
        items: lines.map((line) => line.item),
        extraDiscount: committed || undefined,
        lines: lines.map((line, i) => ({ name: line.product.name, qtyText: formatQty(line.product, line.item.qty), amount: totals.prices[i].final })),
        total: totals.total,
      });
      saveCart(EMPTY_CART);
      stopPayingOrder();
      return orderId;
    }, 'pesanan');
    if (!id) return;
    if (editing) {
      // Perubahan tersimpan: kembali ke Nota Pesanan asal (Catat Transaksi + Keranjang ditutup), bukan menumpuk nota baru
      toast.show(noBreak(`Perubahan pesanan ${editing.number} tersimpan.`), 'success');
      router.dismissTo({ pathname: '/pesanan-nota', params: { id } });
      return;
    }
    // Pesanan baru: Nota Pesanan di atas Catat Transaksi (keranjang sudah kosong), sama dengan alur sesudah pembayaran
    router.dismissTo('/t01');
    router.navigate({ pathname: '/pesanan-nota', params: { id } });
  };
  const equalPay = useEqualButtons();
  // Pesanan yang sedang diubah (dibuka dari Nota Pesanan → [Ubah Pesanan]); dibaca saat halaman tampil
  const [editingId, reloadEditing] = useFocusData(editingOrderId);

  const pay = () => {
    if (hasShort) {
      toast.show('Ada barang yang jumlahnya melebihi stok. Lihat tulisan merah di daftar barang.', 'error');
      return;
    }
    if (staleDiscount) {
      // Sheet langsung terbuka; pesan merahnya tampil di bawah kolom diskon
      openDiscount();
      return;
    }
    if (view.missing.length) dropMissing();
    // Pesanan yang sedang diubah langsung dibayar: setelah tersimpan, pesanan itu selesai (hilang dari daftar). Tanda "sedang
    // diubah" tetap sampai itu: kembali dari Pembayaran masih [Simpan Perubahan]. Dulu dilepas di sini, sehingga tombolnya jadi
    // [Simpan Pesanan] dan pesanannya berlipat dua (audit 07/12/2026, A3)
    if (editingId) setPayingOrder(editingId);
    // Diskon besar / dijual rugi → tanya dulu (Log Q-101 e); taksiran modal dengan rumus yang sama seperti saat disimpan
    const hpp = estimateHpp(lines.map((line) => ({ qty: line.item.qty, stock: line.product.stock, value: line.product.inventoryValue })));
    const discountCheck = checkDiscount(totals.subtotal, totals.extraDiscount, totals.total, hpp);
    if (discountCheck) {
      setCheck(discountCheck);
      return;
    }
    goPay();
  };
  const goPay = () => {
    setCheck(null);
    // navigate (bukan push): ketukan ganda tidak membuka Pembayaran dua kali
    router.navigate('/t08');
  };

  const empty = lines.length === 0 && view.missing.length === 0;

  return (
    // Latar putih di kedua mode: daftar bergaris seperti kertas nota (pemilik 08/11/2026, Log Q-112 B); halaman Modern
    // lain tetap `screenBackground` karena isinya kartu putih
    <SafeAreaView style={[styles.flex, { backgroundColor: colors.surfaceContainerLowest }]} edges={['left', 'right']}>
      <AppHeader
        title="Keranjang"
        onBack={() => router.back()}
        // Merah: aksi berbahaya (seluruh keranjang dikosongkan), sesuai aturan warna Log Q-114 b / Q-116
        action={empty ? undefined : { icon: 'delete-sweep-outline', label: 'Kosongkan', accessibilityLabel: 'Kosongkan keranjang', ambiguous: true, danger: true, onPress: () => setAskClear(true) }}
      />

      <View style={styles.flex}>
          <PageList<CartViewLine>
            style={styles.flex}
            data={lines}
            keyExtractor={(line) => line.item.productId}
            // Baris yang muat di layar HP di atas panel bawah (kinerja 31/10/2026)
            initialNumToRender={5}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={[contentStyle, { paddingHorizontal: size.screenGutter, paddingTop: t.space.md, paddingBottom: t.space.sm }]}
            ListHeaderComponent={
              view.missing.length ? (
                <View style={{ paddingBottom: t.space.sm }}>
                  <Notice tone="warning" title="Produk sudah dihapus" action={{ label: 'Keluarkan dari keranjang', onPress: dropMissing }}>
                    <AppText>{noBreak(`${view.missing.length} barang di keranjang ini sudah dihapus dari Kelola Produk & Stok, jadi tidak bisa dijual dan tidak ikut dihitung.`)}</AppText>
                  </Notice>
                </View>
              ) : undefined
            }
            renderItem={({ item: cartLine, index }) => (
              <CartItemRow
                line={cartLine}
                final={totals.prices[index].final}
                calc={totals.prices[index].calc}
                rounding={totals.prices[index].rounding}
                label={modeLabel(cartLine.item.mode, settings.defaultMode)}
                short={shortOf(cartLine)}
                divider={index > 0}
                onRemove={() => askOrRemove(cartLine)}
                // navigate (bukan push): ketukan ganda tidak membuka Isi Jumlah dua kali (Log 05/11/2026)
                onEdit={() => router.navigate({ pathname: '/t03', params: { id: cartLine.item.productId, ubah: '1' } })}
              />
            )}
            ListEmptyComponent={
              <View style={[styles.empty, { gap: t.space.md, paddingVertical: t.space.xl }]}>
                <Icon name="cart-outline" size={48} color={colors.onSurfaceVariant} />
                <AppText variant="section" style={styles.center}>
                  Keranjang kosong
                </AppText>
                <AppText style={styles.center}>Belum ada barang di keranjang. Pilih barangnya di Catat Transaksi.</AppText>
                <AppButton label="Pilih barang" variant="secondary" icon="arrow-left" onPress={() => router.back()} />
              </View>
            }
            ListFooterComponent={
              // Alat pratinjau: hanya di build pengembangan (Log Q-378)
              preview ? <preview.KeranjangPreview onCartChange={change} /> : undefined
            }
          />

          {!empty && (
            // Panel bawah tetap (§2.3): selalu terlihat
            <BottomPanel>
              {showCustomer && <PelangganField customer={view.customer} onPress={() => setPickCustomer(true)} onClear={() => chooseCustomer(null)} />}

              <View>
                <AmountRow label="Subtotal" value={formatRupiah(totals.subtotal)} />
                {/* Mode Per item: jumlah selisih pembulatan semua item, tidak dijumlahkan lagi (§2.3) */}
                {settings.rounding === 'item' && totals.itemRounding !== 0 && (
                  <AppText variant="caption" num>{`termasuk pembulatan ${signedRupiah(totals.itemRounding)}`}</AppText>
                )}
              </View>

              <View style={[styles.row, { gap: t.space.sm }]}>
                <AppText style={styles.flex}>Diskon tambahan</AppText>
                {committed > 0 ? (
                  <>
                    <ActionButton icon="square-edit-outline" label="Ubah" accessibilityLabel="Ubah diskon" primary onPress={openDiscount} />
                    <AppText num>{formatMinusRupiah(totals.extraDiscount)}</AppText>
                  </>
                ) : (
                  <AppButton label="Tambah Diskon" variant="text" icon="plus" edge="end" compact onPress={openDiscount} />
                )}
              </View>
              {staleDiscount && <AppText color="error">{noBreak(`${discountOverMessage(totals.subtotal)} Tekan Ubah untuk mengganti diskonnya.`)}</AppText>}

              {/* Mode Per total: pembulatan sesudah diskon, baris tersendiri; tidak bisa diubah kasir (§2.3) */}
              {settings.rounding === 'total' && totals.totalRounding !== 0 && <AmountRow label="Pembulatan" value={signedRupiah(totals.totalRounding)} />}

              <View style={[styles.row, { gap: t.space.sm }]}>
                <AppText variant="section" style={styles.flex}>
                  Total
                </AppText>
                <AppText variant="section" num accessibilityLiveRegion="polite">
                  {formatRupiah(totals.total)}
                </AppText>
              </View>

              {/* [Simpan Pesanan] berdampingan dengan [Lanjut Bayar], selalu sama tinggi; hanya bila fitur Pesanan aktif (CMS,
                  Log Q-294). Pesanan yang sedang diubah tetap bisa disimpan walau fiturnya baru dimatikan */}
              <View style={[styles.row, { gap: t.space.sm }]}>
                {(ordersOn || !!editingId) && (
                  <View style={styles.flex}>
                    <AppButton label={editingId ? 'Simpan Perubahan' : 'Simpan Pesanan'} variant="secondary" onPress={() => saveAsOrder()} minHeight={equalPay.minHeight} onLabelLayout={equalPay.track('pesanan')} />
                  </View>
                )}
                <View style={styles.flex}>
                  <AppButton label="Lanjut Bayar" icon="cash-register" onPress={pay} minHeight={equalPay.minHeight} onLabelLayout={equalPay.track('bayar')} />
                </View>
              </View>
            </BottomPanel>
          )}
      </View>

      {askMerge && (
        <ConfirmDialog
          visible
          stacked
          title={`${askMerge.customerName} sudah punya pesanan`}
          confirmLabel={`Gabungkan ke ${askMerge.number}`}
          extraAction={{
            label: 'Buat pesanan baru',
            onPress: () => {
              setAskMerge(null);
              saveAsOrder(true);
            },
          }}
          cancelLabel="Batal"
          onCancel={() => setAskMerge(null)}
          onConfirm={() => mergeInto(askMerge)}
        >
          <AppText num>{noBreak(`Pesanan ${askMerge.number} (${formatRupiah(askMerge.total)}) belum dibayar. Barang di keranjang ini digabung ke pesanan itu, atau dibuat pesanan baru?`)}</AppText>
        </ConfirmDialog>
      )}

      {askRemove && (
        <ConfirmDialog visible danger title="Hapus barang ini?" confirmLabel="Hapus" onCancel={() => setAskRemove(null)} onConfirm={() => remove(askRemove)}>
          <AppText>{noBreak(`${askRemove.product.name} dikeluarkan dari keranjang. Stok barang tidak berubah.`)}</AppText>
        </ConfirmDialog>
      )}

      {discountOpen && (
        <DiskonSheet
          subtotal={totals.subtotal}
          totalFor={(amount) => cartTotals(cartLines, settings, amount).total}
          current={committed}
          onSave={saveDiscount}
          onClose={() => setDiscountOpen(false)}
        />
      )}

      {pickCustomer && <CustomerPicker selectedId={view.customer?.id ?? null} onChoose={chooseCustomer} onClose={() => setPickCustomer(false)} />}

      {askClear && (
        <ConfirmDialog
          visible
          title="Kosongkan keranjang?"
          danger
          confirmLabel="Kosongkan"
          cancelLabel="Batal"
          onCancel={() => setAskClear(false)}
          onConfirm={clear}
        >
          <AppText num>{noBreak(`Semua ${totals.lines} barang (total ${formatRupiah(totals.total)}) dikeluarkan dari keranjang. Stok barang tidak berubah.`)}</AppText>
        </ConfirmDialog>
      )}

      {check && (
        <ConfirmDialog
          visible
          title={check.title}
          confirmLabel="Tetap lanjut"
          cancelLabel="Periksa lagi"
          onCancel={() => {
            setCheck(null);
            openDiscount();
          }}
          onConfirm={goPay}
        >
          {check.lines.map((line) => (
            <AppText key={line} num>
              {line}
            </AppText>
          ))}
        </ConfirmDialog>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  empty: { alignItems: 'center' },
  center: { textAlign: 'center' },
});

