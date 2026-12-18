import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppButton } from '@/components/AppButton';
import { AppHeader } from '@/components/AppHeader';
import { AppText } from '@/components/AppText';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { pressFeedback } from '@/components/feedback';
import { Icon } from '@/components/Icon';
import { KeypadFormScroll, useKeypadForm } from '@/components/KeypadForm';
import { useCloseKeypad } from '@/components/keypadClose';
import { fitButtonLabel } from '@/components/buttonLabelFit';
import { contentStyle, useContentWidth, useGutter } from '@/components/layout';
import { noBreak } from '@/components/noBreak';
import { CustomerPicker } from '@/components/CustomerPicker';
import { PelangganField } from '@/components/PelangganField';
import { PressOverlay } from '@/components/PressOverlay';
import { QrisPayment } from '@/components/QrisImage';
import { RupiahField } from '@/components/RupiahField';
import { Segmented } from '@/components/Segmented';
import { useToast } from '@/components/Toast';
import { useUat } from '@/components/UatChoices';
import { getOrder } from '@/db/pesanan';
import { payingOrderId, stopPayingOrder } from '@/db/pesanan-keranjang';
import { useFocusData } from '@/components/useFocusData';
import { useSafeSave } from '@/components/useSafeSave';
import { loadCartView, saveCart } from '@/db/keranjang';
import { customerDebt, lastTransactionAt, saveSale, type SalePayment } from '@/db/transaksi';
import { loadPriceSettings, loadQris } from '@/db/pengaturan';
import { cartTotals, setCustomer } from '@/domain/keranjang';
import { cashFieldNote, cashPayment, cashShortMessage, debtPaidNote, debtPayment, debtSaveBlocked, quickCash, unusualChange } from '@/domain/pembayaran';
import { debtInfo } from '@/domain/hutang';
import type { Customer } from '@/domain/pelanggan';
import { formatRupiah, formatRupiahDigits, rupiahValue, type RupiahEntry } from '@/domain/rupiah';
import { clockBehind } from '@/domain/simpan-transaksi';
import { formatTanggalJam } from '@/domain/tanggal';
import { useStoreLink } from '@/sync/StoreLink';
import { raised } from '@/theme/raised';
import { useAppTheme } from '@/theme/ThemeContext';
import { colors, fonts, size } from '@/theme/tokens';

type Method = 'tunai' | 'qris' | 'hutang';
type FieldId = 'uang' | 'dp';

const EMPTY = { entry: { text: '', replace: false }, unit: 'rupiah' as const };

/** Isi keranjang + sisa hutang lama pelanggan terpilih (baris "Hutang sebelumnya", §2.6). Fungsi tetap untuk useFocusData. */
const loadPaymentView = () => {
  const cart = loadCartView();
  return { ...cart, previousDebt: cart.customer ? customerDebt(cart.customer.id) : 0 };
};

/**
 * T-08 Pembayaran (Fitur 2 §2.6), dibuka dari [Lanjut Bayar] di Keranjang. Total dihitung ulang dari draf keranjang
 * dengan rumus yang sama dengan Keranjang dan nota (`cartTotals`). Tata letak pilihan pemilik (Log Q-126–Q-139):
 * - Total → Cara bayar → isian cara bayar; tombol simpan di bawah layar. Halaman dibuka tanpa keypad; mengetuk kolom uang
 *   membuka Keypad Rupiah yang menutupi tombol simpan, dan Total pindah tepat di atas kolom itu (Total, kolom, dan baris
 *   hasilnya terlihat bersama di atas keypad); ketuk di luar keypad / [Selesai] menutupnya.
 * - Tunai: Uang Diterima, tombol cepat ([Uang Pas] + nominal yang masuk akal; saat keypad terbuka menjadi kolom kanan
 *   keypad), baris "Masih kurang" (merah) / "Kembalian"; [Simpan Transaksi] nonaktif selama uang kurang; kembalian besar
 *   dikonfirmasi (Q-101 e). `?cepat=halaman` = pembanding UAT (tombol cepat selalu di halaman).
 * - Hutang (Log Q-140): wajib pelanggan bernama; ditekan tanpa pelanggan → Pilih Pelanggan langsung terbuka di sini.
 *   Kolom Pelanggan (bisa diganti), Bayar sebagian (kalau ada; harus kurang dari Total) + Dibayar dengan [Tunai |
 *   QRIS], Sisa hutang; [Simpan sebagai Hutang]. "Hutang sebelumnya" / "Total hutang" hanya bila pelanggan sudah punya
 *   hutang belum lunas (§2.6).
 * - Simpan (T-09, Log Q-142): Tunai langsung tersimpan; Hutang dikonfirmasi (nama + sisa hutang); jam HP mundur →
 *   peringatan. Sesudahnya Layar Nota (T-10).
 * - QRIS: nonaktif sampai gambar QRIS toko bisa diatur (dibuat bersama foto produk setelah T-09); hilang bila QRIS
 *   dimatikan dari CMS. Hutang hilang bila Hutang dimatikan.
 * Titik aman CMS (U-04) sudah ditahan oleh Catat Transaksi di bawah halaman ini di tumpukan.
 */
export default function PembayaranScreen() {
  const { t } = useAppTheme();
  const toast = useToast();
  const safeSave = useSafeSave();
  const insets = useSafeAreaInsets();
  // Tombol simpan di bawah layar sejajar isi halaman: 16 dp di HP, di tablet ikut lebar isi 600 dp (tahap responsif, Log Q-370)
  const gutter = useGutter();
  const { link } = useStoreLink();
  const [view, reload] = useFocusData(loadPaymentView);
  const [settings] = useFocusData(loadPriceSettings);
  const totals = useMemo(
    () => cartTotals(view.lines.map((line) => ({ item: line.item, product: line.product, pkgs: line.product.packages ?? [] })), settings, view.cart.extraDiscount ?? 0),
    [view, settings],
  );
  const total = totals.total;

  // Setiap transaksi baru dimulai dengan Tunai (§2.6)
  const [method, setMethod] = useState<Method>('tunai');
  const hutang = method === 'hutang';
  const qris = method === 'qris';
  // QRIS terbuka bila gambar QRIS toko sudah diatur di Pengaturan Toko
  const [qrisSet] = useState(loadQris);
  // Pilih Pelanggan / Tambah Pelanggan di halaman ini (Hutang tanpa pelanggan, atau mengganti pelanggan, Log Q-140)
  const [pickCustomer, setPickCustomer] = useState(false);
  // Cara bayar uang muka (Bayar sebagian); QRIS terkunci sama seperti cara bayar utama
  const [dpMethod, setDpMethod] = useState<'tunai' | 'qris'>('tunai');

  /*
   * Versi utama (pilihan pemilik 08/11/2026, Log Q-135, Q-139): saat keypad terbuka, tombol cepat pindah menjadi kolom
   * kanan keypad. `?cepat=halaman` = versi sebelumnya (tombol cepat selalu sebaris di halaman), disimpan untuk dibandingkan
   * saat uji ke user (UAT); bila user memilihnya, cukup ganti nilai bawaan di sini.
   */
  const params = useLocalSearchParams<{ cepat?: string }>();
  const cepatDiKeypad = params.cepat !== 'halaman';
  // Tombol cepat di kolom kanan keypad: nominal tanpa "Rp" supaya muat (±76 dp); menekannya mengisi lalu menutup keypad
  const pickInKeypad = (value: number) => {
    form.setAmounts({ ...form.amounts, uang: { entry: { text: String(value), replace: true }, unit: 'rupiah' } });
    form.close();
  };
  const side = [
    { label: 'Uang Pas', accessibilityLabel: 'Uang Pas', onPress: () => pickInKeypad(total) },
    ...quickCash(total).map((amount) => ({ label: formatRupiahDigits(String(amount)), accessibilityLabel: formatRupiah(amount), onPress: () => pickInKeypad(amount) })),
  ];
  // Kolom tombol cepat hanya untuk Uang Diterima (bukan Bayar sebagian)
  const form = useKeypadForm<FieldId>({ uang: EMPTY, dp: EMPTY }, undefined, {
    rupiahSide: (id) => (cepatDiKeypad && id === 'uang' ? side : undefined),
    // Total di atas kolom aktif tetap diam saat keterangan di bawah kolom muncul (Log Q-141)
    alignTop: true,
  });
  // Total ikut pindah tepat di atas kolom yang sedang diisi; pada pembanding UAT hanya bila tombol cepat tidak di halaman
  const moved = form.active !== null && (cepatDiKeypad || form.active === 'dp');
  // Saat pindah, Total diberi jarak 16 dp dari baris di atasnya (8 + 8), sama dengan jarak ke header (alignTop), supaya
  // tepi bawah kolom Pelanggan tidak mengintip di bawah header
  // HP sempit (< 360 dp): baris tombol cepat di halaman cukup [Uang Pas] + dua nominal (pemilik 08/11/2026, Log Q-138)
  const narrow = useWindowDimensions().width < 360;
  const pageQuick = quickCash(total).slice(0, narrow ? 2 : 3);
  // Lebar satu tombol cepat di baris halaman (isi halaman dibagi rata, jarak 8): dasar ukuran huruf nominal (Log Q-371)
  const contentWidth = useContentWidth() - 2 * size.screenGutter;
  const quickCount = 1 + pageQuick.length;
  const quickWidth = (contentWidth - (quickCount - 1) * t.space.sm) / quickCount;
  const setUang = (entry: RupiahEntry) => form.setAmounts({ ...form.amounts, uang: { entry, unit: 'rupiah' } });

  // Tunai
  const received = rupiahValue(form.amounts.uang.entry.text);
  const cash = cashPayment(total, received);
  // Aturan sama dengan kolom harga (Log Q-96, Q-132): selama diketik, "belum cukup" tampil bila digitnya sudah sama
  const note = cashFieldNote(total, received, form.active === 'uang');
  const shortReason = cash.change === null ? cashShortMessage(cash.shortBy) : undefined;
  const [check, setCheck] = useState<string | null>(null);

  // Hutang
  const paidNow = rupiahValue(form.amounts.dp.entry.text);
  const debt = debtPayment(total, paidNow);
  const dpNote = debtPaidNote(total, paidNow);
  const debtBlocked = debtSaveBlocked(!!view.customer, total, paidNow);

  // QRIS hilang bila dimatikan dari CMS; Hutang hilang bila Hutang dimatikan (§2.13)
  const qrisOn = !link || link.features.qris;
  const hutangOn = !link || link.features.hutang;
  const options = [
    { value: 'tunai' as const, label: 'Tunai' },
    ...(qrisOn ? [{ value: 'qris' as const, label: 'QRIS', disabled: !qrisSet }] : []),
    ...(hutangOn ? [{ value: 'hutang' as const, label: 'Hutang' }] : []),
  ];
  const qrisWhy = 'QRIS belum bisa dipakai: gambar QRIS toko belum diatur di Pengaturan Toko.';

  // Pelanggan dipilih / ditambah di halaman ini: disimpan di draf keranjang (sama dengan memilih di Keranjang)
  const chooseCustomer = (customer: Customer | null) => {
    if ((customer?.id ?? null) === (view.customer?.id ?? null)) return true;
    const ok = safeSave(() => {
      saveCart(setCustomer(view.cart, customer?.id ?? null, new Date()));
      return true;
    }, 'keranjang');
    if (ok) reload();
    return ok;
  };

  const totalRow = (
    <View style={[styles.row, { gap: t.space.sm }]}>
      <AppText variant="section" style={styles.flex}>
        Total
      </AppText>
      <AppText variant="amount" num>
        {formatRupiah(total)}
      </AppText>
    </View>
  );

  // Dialog: konfirmasi hutang (Log Q-142: hanya Hutang yang dikonfirmasi) dan peringatan jam HP mundur (Log Q-101)
  const [confirmDebt, setConfirmDebt] = useState(false);
  // Pembanding UAT (pemilik 18/11/2026, Log Q-286 B, Q-142 pilihan A): Tunai/QRIS juga ditanya dulu lewat dialog ringkasan
  const { choices } = useUat();
  const [confirmSale, setConfirmSale] = useState(false);
  const [clock, setClock] = useState<{ last: Date; now: Date } | null>(null);
  const info = hutang ? debtInfo(view.previousDebt, debt.remaining) : null;

  /*
   * Urutan simpan (Log Q-142, pilihan B): [Simpan Transaksi] Tunai langsung menyimpan (kembalian besar ditanya dulu);
   * [Simpan sebagai Hutang] menampilkan konfirmasi nama + sisa hutang. Sebelum menulis, jam HP diperiksa: lebih awal dari
   * transaksi terakhir → peringatan dulu. Tanggal dan nomor transaksi memakai jam HP.
   */
  const save = () => {
    // QRIS: [Pembayaran QRIS diterima] sudah menjadi konfirmasinya, langsung disimpan (§2.7, Log Q-142)
    if (qris) {
      if (choices.simpan === 'dialog') setConfirmSale(true);
      else checkClock();
      return;
    }
    if (hutang) {
      if (!debtBlocked) setConfirmDebt(true);
      return;
    }
    if (cash.change === null) return;
    // Kembalian tidak wajar → tanya dulu (Log Q-101 e)
    const unusual = unusualChange(total, received);
    if (unusual) {
      setCheck(unusual);
      return;
    }
    if (choices.simpan === 'dialog') {
      setConfirmSale(true);
      return;
    }
    checkClock();
  };
  const checkClock = () => {
    setCheck(null);
    setConfirmDebt(false);
    setConfirmSale(false);
    const last = lastTransactionAt();
    const now = new Date();
    if (last && clockBehind(now, last)) setClock({ last, now });
    else write();
  };
  const write = () => {
    setClock(null);
    const pay: SalePayment = hutang
      ? { method: 'HUTANG', paidNow, paidWith: dpMethod === 'qris' ? 'QRIS' : 'TUNAI' }
      : qris
        ? { method: 'QRIS' }
        : { method: 'TUNAI', received };
    // Gagal karena kesalahan tak terduga (mis. memori penuh): useSafeSave memberi tahu "belum tersimpan", isian tetap
    // Pesanan yang sedang dibayar (Log Q-285) ikut ditandai DIBAYAR di simpan penjualan (satu transaksi database). Hanya bila
    // keranjang memang dari pesanan itu (pemesannya sama, atau barangnya ada yang sama): tanda yang tertinggal tidak boleh
    // menandai pesanan orang lain. Pelanggannya boleh diganti di halaman ini, mis. dihutangkan atas nama orang lain; dulu
    // pesanannya jadi tetap "Belum dibayar" dan bisa dibayar dua kali (audit 07/12/2026, B1)
    const order = getOrder(payingOrderId() ?? '');
    const isFromOrder = !!order && (order.customerId === view.cart.customerId || order.items.some((item) => view.cart.items.some((inCart) => inCart.productId === item.productId)));
    const orderId = isFromOrder ? order.id : undefined;
    const saveResult = safeSave(() => saveSale(pay, orderId), 'transaksi');
    if (!saveResult) return;
    if (!saveResult.ok) {
      // Ditolak sebelum apa pun tersimpan: jelaskan dan arahkan (jangan pernah diam)
      const why =
        saveResult.reason === 'stock'
          ? `Stok ${saveResult.productName} sudah tidak cukup. Kembali ke Keranjang untuk mengubah jumlahnya.`
          : saveResult.reason === 'cart'
            ? 'Isi keranjang berubah. Kembali ke Keranjang untuk memeriksanya.'
            : 'Pembayaran belum lengkap. Periksa lagi isiannya.';
      toast.show(noBreak(why), 'error');
      reload();
      return;
    }
    // Tanda pesanan sedang dibayar / diubah dilepas (pesanannya sudah DIBAYAR bila transaksi ini membayarnya)
    stopPayingOrder();
    // Layar Nota (T-10) di atas Catat Transaksi: Keranjang dan Pembayaran ditutup dulu (transaksinya sudah tersimpan),
    // jadi Kembali dari nota = [Selesai] = Catat Transaksi dengan keranjang kosong
    router.dismissTo('/t01');
    router.navigate({ pathname: '/t10', params: { id: saveResult.id } });
  };

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: t.screenBackground }]} edges={['left', 'right']}>
      <AppHeader title="Pembayaran" onBack={() => router.back()} />
      <KeypadFormScroll
        form={form}
        // Tombol simpan tetap di bawah layar, tertutup keypad selama kolom uang diketik (usul pemilik, Q-126 B)
        footer={
          <View style={{ paddingHorizontal: gutter, paddingTop: t.space.sm, paddingBottom: insets.bottom + t.space.md }}>
            {/* Alasan nonaktif tidak ditulis di bawah tombol (sudah terlihat di halaman); muncul saat ditekan */}
            {hutang ? (
              <AppButton label="Simpan sebagai Hutang" icon="check" onPress={save} disabled={!!debtBlocked} disabledReason={debtBlocked ?? undefined} reasonBelow={false} />
            ) : qris ? (
              <AppButton label="Pembayaran QRIS diterima" icon="check" onPress={save} />
            ) : (
              <AppButton label="Simpan Transaksi" icon="check" onPress={save} disabled={!!shortReason} disabledReason={shortReason} reasonBelow={false} />
            )}
          </View>
        }
      >
        {/* Jarak antarbaris 16 dp saat keypad tertutup (lega, pemilik 09/11/2026, Log Q-163); 8 dp selama keypad terbuka
            supaya baris hasil tetap terlihat di atas keypad di layar pendek (Log Q-134) */}
        <View style={[contentStyle, { paddingHorizontal: size.screenGutter, paddingVertical: t.space.md, gap: form.active ? t.space.sm : t.space.md }]}>
          {!moved && totalRow}
          <View style={{ gap: t.space.xs }}>
            <AppText variant="bodyStrong">Cara bayar</AppText>
            <Segmented<Method>
              accessibilityLabel="Cara bayar"
              options={options}
              value={method}
              onChange={(pickedMethod) => {
                setMethod(pickedMethod);
                // Hutang wajib bernama: tanpa pelanggan, daftar pelanggan langsung dibuka di sini (Log Q-140)
                if (pickedMethod === 'hutang' && !view.customer) setPickCustomer(true);
              }}
              onDisabledPress={() => toast.show(noBreak(qrisWhy), 'info')}
            />
          </View>

          {hutang ? (
            <>
              {/* Kolom Pelanggan hanya di Hutang (keputusan AI, Log Q-140): hutang dicatat atas nama siapa harus terlihat */}
              {/* Judul dan kolom bertumpuk seperti kolom lain di halaman ini (Log Q-163) */}
              <PelangganField stacked customer={view.customer} onPress={() => setPickCustomer(true)} emptyLabel="Pilih pelanggan" error={!view.customer} />
              <View ref={form.fieldRef('dp')} style={{ gap: t.space.sm, marginTop: moved ? t.space.sm : 0 }}>
                {moved && totalRow}
                <RupiahField label="Bayar sebagian (kalau ada)" {...form.rupiahProps('dp')} error={!!dpNote} message={dpNote ?? undefined} />
              </View>
              {/* Cara bayar uang muka hanya tampil bila ada yang dibayar sekarang, dan setelah keypad ditutup, supaya saat
                  mengetik Total → Bayar sebagian → Sisa hutang tetap terlihat di atas keypad di layar pendek */}
              {paidNow > 0 && !dpNote && form.active !== 'dp' && (
                <View style={{ gap: t.space.xs }}>
                  <AppText variant="bodyStrong">Dibayar dengan</AppText>
                  <Segmented<'tunai' | 'qris'>
                    accessibilityLabel="Dibayar dengan"
                    options={[{ value: 'tunai', label: 'Tunai' }, ...(qrisOn ? [{ value: 'qris' as const, label: 'QRIS', disabled: !qrisSet }] : [])]}
                    value={dpMethod}
                    onChange={setDpMethod}
                    onDisabledPress={() => toast.show(noBreak(qrisWhy), 'info')}
                  />
                  {dpMethod === 'qris' && qrisSet && <QrisPayment qris={qrisSet} amount={paidNow} size={160} />}
                </View>
              )}
              {/*
               * Susunan seperti penjumlahan (pemilik 09/11/2026, Log Q-162): "Hutang transaksi ini" + "Hutang sebelumnya ›"
               * (bisa ditekan → daftar hutang lama, T-17) = "Total hutang [nama]" (angka besar). Tanpa hutang lama, atau
               * selama mengetik uang muka (layar pendek), cukup "Hutang transaksi ini" berangka besar. "Hutang sebelumnya"
               * hanya informasi, tidak ditambahkan ke transaksi ini (§2.6).
               */}
              {info && view.customer && form.active !== 'dp' ? (
                <View style={{ gap: t.space.xs }}>
                  <SummaryRow label="Hutang transaksi ini" value={formatRupiah(debt.remaining)} num />
                  <PreviousDebtRow amount={info.previous} onPress={() => router.navigate({ pathname: '/t17', params: { pelanggan: view.customer!.id } })} />
                  <View style={[styles.sumRule, { marginVertical: t.space.xs }]} />
                  <ResultRow label={`Total hutang ${view.customer.name}`} value={info.total} />
                </View>
              ) : (
                <ResultRow label="Hutang transaksi ini" value={debt.remaining} />
              )}
            </>
          ) : qris && qrisSet ? (
            <QrisPayment qris={qrisSet} amount={total} />
          ) : (
            <>
              <View ref={form.fieldRef('uang')} style={{ gap: t.space.sm, marginTop: moved ? t.space.sm : 0 }}>
                {moved && totalRow}
                <RupiahField label="Uang Diterima" {...form.rupiahProps('uang')} error={!!note?.error} message={note?.text}
                  // Peringatan Uang Diterima (kurang / kembalian sangat besar) tetap terlihat setelah keypad ditutup (pengaman T-08, Log Q-291)
                  messageAlways={!!note}
                />
              </View>
              {/* Tombol cepat di halaman saat keypad tertutup; saat keypad terbuka menjadi kolom kanan keypad (Q-135) */}
              {!(cepatDiKeypad && form.active === 'uang') && (
                <View style={[styles.quickRow, { gap: t.space.sm }]}>
                  <QuickButton label="Uang Pas" accessibilityLabel="Uang Pas" width={quickWidth} onPress={() => setUang({ text: String(total), replace: true })} />
                  {pageQuick.map((quickAmount) => (
                    <QuickButton key={quickAmount} label={formatRupiahDigits(String(quickAmount))} accessibilityLabel={formatRupiah(quickAmount)} width={quickWidth} onPress={() => setUang({ text: String(quickAmount), replace: true })} />
                  ))}
                </View>
              )}
              {/* "Masih kurang" merah, "Kembalian" hitam (pemilik 08/11/2026, Log Q-128) */}
              <ResultRow label={cash.change === null ? 'Masih kurang' : 'Kembalian'} value={cash.change ?? cash.shortBy} error={cash.change === null} />
            </>
          )}
        </View>
      </KeypadFormScroll>

      {pickCustomer && <CustomerPicker isCustomerRequired selectedId={view.customer?.id ?? null} onChoose={chooseCustomer} onClose={() => setPickCustomer(false)} />}

      {check && (
        <ConfirmDialog visible title="Kembalian besar" confirmLabel="Tetap simpan" cancelLabel="Periksa lagi" onCancel={() => setCheck(null)} onConfirm={checkClock}>
          <AppText num>{check}</AppText>
          <AppText>Kalau angkanya memang benar, transaksi tetap bisa disimpan.</AppText>
        </ConfirmDialog>
      )}

      {/* Hutang dicatat atas nama pelanggan: salah nama berakibat serius, jadi dikonfirmasi (Log Q-142) */}
      {confirmDebt && view.customer && (
        <ConfirmDialog visible title="Catat sebagai hutang?" confirmLabel="Simpan" onCancel={() => setConfirmDebt(false)} onConfirm={checkClock}>
          <SummaryRow label="Atas nama" value={view.customer.name} />
          <SummaryRow label="Total" value={formatRupiah(total)} num />
          {paidNow > 0 && <SummaryRow label={`Dibayar sekarang (${dpMethod === 'qris' ? 'QRIS' : 'Tunai'})`} value={formatRupiah(paidNow)} num />}
          <SummaryRow label="Sisa hutang" value={formatRupiah(debt.remaining)} num strong />
        </ConfirmDialog>
      )}

      {/* Pembanding UAT Q-286 B: ringkasan setiap penjualan Tunai/QRIS sebelum disimpan */}
      {confirmSale && (
        <ConfirmDialog visible title="Simpan transaksi?" confirmLabel="Simpan" onCancel={() => setConfirmSale(false)} onConfirm={checkClock}>
          <SummaryRow label="Cara bayar" value={qris ? 'QRIS' : 'Tunai'} />
          <SummaryRow label="Total" value={formatRupiah(total)} num strong />
          {!qris && <SummaryRow label="Uang diterima" value={formatRupiah(received)} num />}
          {!qris && cash.change !== null && <SummaryRow label="Kembalian" value={formatRupiah(cash.change)} num strong />}
        </ConfirmDialog>
      )}

      {/* Pengaman jam HP mundur (Log Q-101): tanggal dan nomor transaksi memakai jam HP */}
      {clock && (
        <ConfirmDialog visible title="Periksa jam HP" confirmLabel="Simpan saja" cancelLabel="Periksa dulu" onCancel={() => setClock(null)} onConfirm={write}>
          <AppText>{noBreak(`Jam HP sekarang ${formatTanggalJam(clock.now)}, lebih awal dari transaksi terakhir (${formatTanggalJam(clock.last)}).`)}</AppText>
          <AppText>Tanggal transaksi memakai jam HP. Kalau jamnya salah, betulkan dulu di Pengaturan HP.</AppText>
        </ConfirmDialog>
      )}
    </SafeAreaView>
  );
}

/**
 * Baris "Hutang sebelumnya" yang membuka Hutang Pelanggan (T-17, Log Q-161). Tulisan dan angkanya sejajar baris di atas
 * dan di bawahnya (Log Q-163, Q-164): Klasik = baris biasa + tombol kecil [Lihat] timbul di samping tulisan (yang timbul =
 * bisa ditekan); Modern = seluruh baris bisa ditekan, tulisan berwarna tautan + › di sampingnya.
 */
function PreviousDebtRow({ amount, onPress }: { amount: number; onPress: () => void }) {
  const { mode, t } = useAppTheme();
  const klasik = mode === 'klasik';
  const label = `Hutang sebelumnya ${formatRupiah(amount)}. Lihat transaksinya`;
  if (klasik) {
    return (
      // [Lihat] di samping tulisannya, bukan di paling kanan: angka tetap rata kanan sekolom dengan baris lain
      <View style={[styles.row, { gap: t.space.sm }]}>
        <AppText>Hutang sebelumnya</AppText>
        <AppButton label="Lihat" variant="secondary" compact accessibilityLabel={label} onPress={onPress} />
        <AppText num style={styles.amountRight}>
          {noBreak(formatRupiah(amount))}
        </AppText>
      </View>
    );
  }
  // Modern: seluruh baris bisa ditekan; tanda › tepat di samping tulisan (berwarna tautan), bukan di paling kanan, supaya
  // angka tetap rata kanan sekolom dengan baris lain (Log Q-164)
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPressIn={() => pressFeedback(mode)}
      onPress={onPress}
      style={[styles.row, { gap: t.space.xs, minHeight: size.touchMin, overflow: 'hidden' }]}
    >
      {({ pressed }) => (
        <>
          <AppText color="primary">Hutang sebelumnya</AppText>
          <Icon name="chevron-right" size={22} color={colors.primary} />
          <AppText num style={styles.amountRight}>
            {noBreak(formatRupiah(amount))}
          </AppText>
          {pressed && <PressOverlay contentColor={colors.onSurface} radius={0} />}
        </>
      )}
    </Pressable>
  );
}

/** Baris ringkas label kiri + nilai kanan (dialog hutang, Total hutang). */
function SummaryRow({ label, value, num, strong }: { label: string; value: string; num?: boolean; strong?: boolean }) {
  const { t } = useAppTheme();
  return (
    <View style={[styles.row, { gap: t.space.sm }]}>
      <AppText variant={strong ? 'bodyStrong' : 'body'} style={styles.flex}>
        {label}
      </AppText>
      <AppText variant={strong ? 'bodyStrong' : 'body'} num={num}>
        {num ? noBreak(value) : value}
      </AppText>
    </View>
  );
}

/** Baris hasil dengan angka besar: Masih kurang (merah) / Kembalian / Sisa hutang. */
function ResultRow({ label, value, error }: { label: string; value: number; error?: boolean }) {
  const { t } = useAppTheme();
  return (
    <View style={[styles.row, { gap: t.space.sm }]} accessibilityLiveRegion="polite">
      <AppText variant="section" color={error ? 'error' : 'onSurface'} style={styles.flex}>
        {label}
      </AppText>
      <AppText variant="amount" num color={error ? 'error' : 'onSurface'}>
        {formatRupiah(value)}
      </AppText>
    </View>
  );
}

/**
 * Tombol cepat nominal Uang Diterima: sampai empat tombol sebaris di HP 360 (Log Q-137), jadi nominal ditulis tanpa "Rp"
 * dengan huruf lebih kecil dan tidak terpatah, sama dengan kolom tombol cepat di keypad; Klasik timbul.
 */
function QuickButton({ label, accessibilityLabel, width, onPress }: { label: string; accessibilityLabel: string; width: number; onPress: () => void }) {
  const { mode, t, fontLimit } = useAppTheme();
  const klasik = mode === 'klasik';
  const { fontScale } = useWindowDimensions();
  // Nominal satu baris utuh, "Uang Pas" boleh dua baris rapat; tombol sebaris ikut meninggi bersama (baris stretch),
  // jadi tingginya tidak membatasi (Log Q-371, buttonLabelFit.ts)
  const fit = fitButtonLabel(label, { width: width - 2 * t.border.button - 2 * t.space.xs, height: Infinity }, t.text.caption, Math.min(fontScale, fontLimit.text));
  // Nominal tombol cepat sudah final, jadi keypad yang terbuka ikut ditutup dan [Simpan Transaksi] langsung terlihat
  const closeKeypad = useCloseKeypad();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPressIn={() => pressFeedback(mode)}
      onPress={() => {
        closeKeypad();
        onPress();
      }}
      style={({ pressed }) => [
        styles.quick,
        { borderRadius: t.radius.button, borderWidth: t.border.button, paddingHorizontal: t.space.xs },
        klasik && raised('neutral', pressed, t.border.button),
      ]}
    >
      {({ pressed }) => (
        <>
          <AppText num style={[styles.quickLabel, fit]}>
            {/\d/.test(label) ? noBreak(label) : label}
          </AppText>
          {pressed && <PressOverlay contentColor={colors.primary} radius={t.radius.button} />}
        </>
      )}
    </Pressable>
  );
}


const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center' },
  // Tombol cepat sebaris selalu sama tinggi: bila [Uang Pas] turun 2 baris (huruf Sangat besar / HP sempit), nominal di
  // sebelahnya ikut setinggi itu (aturan tombol berdampingan sama tinggi; tahap responsif, Log Q-370)
  quickRow: { flexDirection: 'row', alignItems: 'stretch' },
  sumRule: { borderTopWidth: size.line, borderColor: colors.outline },
  amountRight: { flex: 1, textAlign: 'right' },
  quick: { flex: 1, minHeight: size.touchMin, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', borderColor: colors.primary, backgroundColor: colors.surfaceContainerLowest },
  quickLabel: { color: colors.primary, textAlign: 'center', fontFamily: fonts.bodyBold },
});
