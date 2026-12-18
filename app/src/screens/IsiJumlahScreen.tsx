import { router, useLocalSearchParams, useNavigation, usePreventRemove } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppButton } from '@/components/AppButton';
import { AppHeader } from '@/components/AppHeader';
import { AppText } from '@/components/AppText';
import { ResultCard } from '@/components/CalcCard';
import { CheckRow } from '@/components/CheckRow';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { JumlahField } from '@/components/JumlahField';
import { KeypadFormScroll, useKeypadForm } from '@/components/KeypadForm';
import { useGutter, useIsCrampedScreen, useIsShortScreen } from '@/components/layout';
import { keepUnits, noBreak } from '@/components/noBreak';
import { Notice } from '@/components/Notice';
import { RupiahField } from '@/components/RupiahField';
import { useToast } from '@/components/Toast';
import { useEqualButtons } from '@/components/useEqualButtons';
import { useFocusData } from '@/components/useFocusData';
import { pendingPurchases } from '@/db/belanja';
import { heldQty, loadEditCart, saveEditCart } from '@/db/edit-draft';
import { requestCartFly } from '@/components/CartFly';
import { loadCart, saveCart } from '@/db/keranjang';
import { getTransaction } from '@/db/transaksi-baca';
import { loadPriceSettings } from '@/db/pengaturan';
import { getProduct, listPackages } from '@/db/produk';
import { altModeLabel, altModeNote, costForQty, customPriceNote, otherMode } from '@/domain/isi-jumlah';
import { extremeCustomPrice, isBelowCost, sellBelowCostMessage, showBelowCost } from '@/domain/harga';
import { itemPrice } from '@/domain/harga-item';
import { calcPrice, CALC_MODE_NAME, explainCalc, moreForSamePrice, type CalcMode } from '@/domain/harga-paket';
import { emptyEntry, entryToCount, entryToGram, gramToEntryText, type JumlahEntry } from '@/domain/jumlah';
import { EMPTY_CART, formatQty, removeItem, upsertItem, type CartDraft, type CartItem } from '@/domain/keranjang';
import { formatPrice, formatStock } from '@/domain/produk';
import { emptyRupiah, formatRupiah, rupiahValue } from '@/domain/rupiah';
import { shortDate } from '@/domain/sesuaikan-stok';
import { stockShortage, type StockShortage } from '@/domain/stok-jual';
import { useAppTheme } from '@/theme/ThemeContext';
import { colors, fontScaleFactor, size } from '@/theme/tokens';
import { useSafeSave } from '@/components/useSafeSave';

type QtyUnit = 'pcs' | 'kg' | 'gram';
type FieldId = 'jumlah' | 'harga';


const qtyOf = (entry: JumlahEntry, unit: QtyUnit) => (unit === 'pcs' ? entryToCount(entry.text) : entryToGram(entry.text, unit));

/** Isian jumlah dari angka tersimpan (pcs / gram) dalam satuan kolom; `replace` = angka lama tersorot (mode ubah, §2.2). */
const entryOf = (qty: number, unit: QtyUnit, replace: boolean): JumlahEntry => ({ text: unit === 'pcs' ? String(qty) : gramToEntryText(qty, unit), replace });

/**
 * T-03 Isi Jumlah (Fitur 2 §2.2) + T-04 Stok Tidak Cukup. Dibuka dari kartu produk Catat Transaksi (`/t03?id=…`); produk
 * yang sudah ada di keranjang dibuka dalam mode ubah (`&ubah=1`: judul "Ubah Item · …", [Simpan] + [Hapus dari Keranjang]).
 * - Pola form ber-keypad (Log Q-85 B): keypad Jumlah langsung terbuka, bisa ditutup; mengikuti kolom aktif: Jumlah (Keypad
 *   Jumlah) atau harga sendiri (Keypad Rupiah). Tombol simpan tetap di bawah.
 * - Harga dijelaskan dengan kartu rincian yang sama dengan Coba Hitung (P-05, template pemilik Log Q-68), termasuk
 *   pemberitahuan "harganya sama dengan …" + tombol [Ganti jadi …] (Log Q-69 C).
 * - Jumlah melebihi stok: pesan merah langsung di bawah kolom (Log Q-86 A); simpan ditolak → Dialog Stok Tidak Cukup (T-04):
 *   [Pakai sisa stok], [Sesuaikan Stok], [Tutup].
 * - Pengaturan harga toko (cara hitung bawaan, pembulatan) belum tersimpan di HP, jadi memakai bawaan (Per item, ke atas,
 *   Harga paket + sisanya eceran), sama dengan Catat Transaksi.
 */
export default function IsiJumlahScreen() {
  const params = useLocalSearchParams<{ id?: string; ubah?: string; scan?: string; edit?: string; dari?: string }>();
  const id = params.id ?? '';
  // Dibaca ulang saat halaman tampil lagi: stok bisa berubah lewat [Sesuaikan Stok] di Dialog Stok Tidak Cukup
  const load = useCallback(() => (id ? getProduct(id) : null), [id]);
  const [product] = useFocusData(load);
  // Mode Edit Transaksi (T-14, `&edit=<id transaksi>`): jumlah produk ini di transaksi tersimpan ikut tersedia (unitnya
  // sudah "dipegang" transaksi itu), jadi 5 → 6 pcs hanya butuh 1 pcs dari stok
  const [held] = useState(() => (params.edit ? heldQty(getTransaction(params.edit), id) : 0));
  if (!product) return <Missing />;
  // `scan`: dibuka dari Scan (T-02) untuk produk yang sudah di keranjang; isinya jumlah yang ditambahkan (pcs +1, berat 0)
  const scanned = params.scan === undefined ? null : Number(params.scan) || 0;
  return <IsiJumlah key={product.id} product={product} ubah={params.ubah === '1'} scanned={scanned} editId={params.edit} held={held} fromPicker={params.dari === 'pilih'} />;
}

/** Tempat item disimpan: keranjang Catat Transaksi, atau draf Edit Transaksi (T-14). */
function cartStore(editId: string | undefined): { load: () => CartDraft; save: (cartDraft: CartDraft) => void } {
  return editId ? { load: () => loadEditCart(editId) ?? EMPTY_CART, save: (cart) => saveEditCart(editId, cart) } : { load: loadCart, save: saveCart };
}

/**
 * Harga sendiri dikosongkan (audit 07/12/2026, A4): Rp0 hampir selalu belum selesai diketik. Barang yang memang gratis dicatat
 * lewat Sesuaikan Stok, sama dengan aturan Diskon tambahan (Log Q-107).
 */
const NO_CUSTOM_PRICE = 'Isi harganya dulu, atau hapus centang Tentukan harga sendiri.';

function Missing() {
  const { t } = useAppTheme();
  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: t.screenBackground }]} edges={['left', 'right']}>
      <AppHeader title="Produk tidak ditemukan" onBack={() => router.back()} />
      <View style={{ padding: size.screenGutter, gap: t.space.md }}>
        <AppText>Produk ini sudah dihapus atau tidak ada di HP ini. Pilih produk lain di Catat Transaksi.</AppText>
        <AppButton label="Kembali ke Catat Transaksi" variant="secondary" onPress={() => router.back()} />
      </View>
    </SafeAreaView>
  );
}

function IsiJumlah({
  product,
  ubah: ubahParam,
  scanned,
  editId,
  held = 0,
  fromPicker = false,
}: {
  product: NonNullable<ReturnType<typeof getProduct>>;
  ubah: boolean;
  scanned: number | null;
  editId?: string;
  held?: number;
  fromPicker?: boolean;
}) {
  const [store] = useState(() => cartStore(editId));
  // Kata "keranjang" / "transaksi" mengikuti tempat item disimpan
  const place = editId ? 'transaksi' : 'keranjang';
  // Stok yang tersedia untuk jumlah ini (mode edit: + jumlah yang sudah ada di transaksi); modal tetap dari stok asli
  const stockView = held ? { ...product, stock: product.stock + held } : product;
  // Belanja dari Riwayat Belanja yang belum dimasukkan ke stok: disebut di pesan Stok Tidak Cukup (§2.2, Fitur 4 §4.6).
  // Dibaca ulang saat halaman tampil lagi, sama dengan stok: setelah belanja dimasukkan lewat pintas dialog itu, belanja
  // tersebut tidak boleh ditawarkan lagi (temuan 12/11/2026)
  const loadPending = useCallback(() => pendingPurchases(product.id), [product.id]);
  const [pending] = useFocusData(loadPending);
  const { t, mode, fontScale } = useAppTheme();
  // [Hapus dari Keranjang] (2 baris) dan [Simpan] sama tinggi tanpa label terpotong (pemilik 04/11/2026)
  const equal = useEqualButtons();
  const toast = useToast();
  // Penyimpanan gagal (mis. memori HP penuh) → dijelaskan, isian tetap (Log Q-101 f)
  const safeSave = useSafeSave();
  const gutter = useGutter();
  const insets = useSafeAreaInsets();
  const unit = product.unit;
  const [pkgs] = useState(() => listPackages(product.id));
  // Pengaturan harga toko (pembulatan, cara hitung bawaan; Log Q-100), dibaca saat halaman dibuka
  const [settings] = useState(loadPriceSettings);
  // Isi keranjang saat halaman dibuka: mode ubah hanya bila produk ini memang ada di keranjang
  const [existing] = useState<CartItem | undefined>(() => store.load().items.find((i) => i.productId === product.id));
  const ubah = ubahParam && !!existing;
  // Di-scan lagi (§2.1 "jumlahnya bertambah"): jumlah lama + tambahannya, tetap tersorot supaya bisa langsung diketik ulang
  const added = ubah && scanned !== null ? scanned : 0;

  /*
   * Pola form ber-keypad yang sama dengan halaman lain (Log Q-85 B, pemilik 04/11/2026): keypad Jumlah langsung terbuka
   * saat halaman dibuka (kasir bisa langsung mengetik) dan bisa ditutup lewat [Selesai], tombol Kembali HP, atau menekan di
   * luar keypad / komponen lain; mengetuk tooltip tidak menutupnya. Tooltip satuan selalu mengambang di bawah [kg | gram].
   * Mode tambah: jumlah 0 (kolom kosong); mode ubah: angka lama tersorot sehingga angka pertama langsung menggantikannya.
   */
  const form = useKeypadForm<FieldId>(
    {
      jumlah: {
        entry: ubah && existing ? entryOf(existing.qty + added, unit === 'pcs' ? 'pcs' : 'kg', true) : emptyEntry,
        unit: unit === 'pcs' ? 'pcs' : 'kg',
      },
      harga: { entry: ubah && existing?.customPrice !== undefined ? { text: String(existing.customPrice), replace: false } : emptyRupiah, unit: 'rupiah' },
    },
    undefined,
    // [Tutup keypad] menggantikan [Selesai]: tombol utama [Tambah ke Keranjang] tepat di bawah keypad (pemilik 19/11/2026, Log Q-293)
    { initialActive: 'jumlah', floatTip: true },
  );
  const qtyUnit = form.amounts.jumlah.unit as QtyUnit;
  const qty = qtyOf(form.amounts.jumlah.entry, qtyUnit);

  const [calcMode, setCalcMode] = useState<CalcMode>(existing && ubah ? existing.mode : settings.defaultMode);
  // Harga sendiri aktif: berisi jumlah saat harga itu ditentukan; null = memakai harga hitungan
  const [customFor, setCustomFor] = useState<number | null>(() => (ubah && existing?.customPrice !== undefined ? existing.qty : null));
  const [recalculated, setRecalculated] = useState(false);
  const [shortage, setShortage] = useState<StockShortage | null>(null);
  const [confirmLoss, setConfirmLoss] = useState(false);
  // Harga sendiri jauh berbeda (10 kali lipat) dari harga hitungan: kemungkinan salah ketik angka nol (Log Q-101 e)
  const [confirmExtreme, setConfirmExtreme] = useState(false);

  // Jumlah berubah setelah harga sendiri diisi → harga sendiri dan cara hitung kembali ke bawaan (§2.2), dengan keterangan.
  // Disesuaikan langsung saat menggambar (pola React "menyesuaikan state saat data berubah"), bukan lewat efek.
  if (customFor !== null && qty !== customFor) {
    setCustomFor(null);
    setCalcMode(settings.defaultMode);
    setRecalculated(true);
  }
  const custom = customFor !== null;

  const customPrice = custom ? rupiahValue(form.amounts.harga.entry.text) : undefined;
  const priced = itemPrice({ qty, mode: calcMode, customPrice }, unit, product.price, pkgs, settings);
  const result = calcPrice(calcMode, unit, product.price, pkgs, qty, settings);
  const altTotal = calcPrice(otherMode(calcMode), unit, product.price, pkgs, qty, settings).total;
  const note = custom ? customPriceNote(priced.calc, priced.final) : null;
  // Harga sendiri di bawah modal → error merah + konfirmasi saat disimpan, tetap boleh (C.5)
  const cost = costForQty(product.inventoryValue, product.stock, qty);
  const loss = custom && isBelowCost(priced.final, cost) ? sellBelowCostMessage(priced.final, cost, '', 'Harga yang dimasukkan yaitu') : null;
  // Pesan di kolom: selama harga masih diketik, baru tampil bila digitnya sudah sebanyak harga modal (Log Q-96)
  const extremeNote = custom ? extremeCustomPrice(priced.calc, priced.final) : null;
  const lossShown = loss && showBelowCost(priced.final, cost, form.active === 'harga') ? loss : null;
  // Harga sendiri kosong (Rp0): pesan merah begitu keypad harganya ditutup, dan tombol simpan menjelaskan (audit, A4)
  const emptyPriceShown = customPrice === 0 && form.active !== 'harga' ? NO_CUSTOM_PRICE : null;
  // Cek stok langsung saat mengetik (Log Q-86 A): pesan merah di bawah kolom Jumlah; tombol tetap aktif dan membuka T-04
  const liveShortage = qty > 0 ? stockShortage(stockView, qty, pending) : null;

  const setQty = (value: number) => form.setAmounts((a) => ({ ...a, jumlah: { ...a.jumlah, entry: entryOf(value, a.jumlah.unit as QtyUnit, false) } }));

  const toggleCustom = () => {
    if (custom) {
      setCustomFor(null);
      return;
    }
    // Terisi harga hitungan saat ini dan tersorot, jadi kasir bisa langsung mengetik harga baru (§2.2)
    form.setAmounts((a) => ({ ...a, harga: { entry: { text: String(priced.calc), replace: true }, unit: 'rupiah' } }));
    setCustomFor(qty);
    setRecalculated(false);
    form.open('harga');
  };

  const item: CartItem = { productId: product.id, qty, mode: calcMode, ...(customPrice !== undefined ? { customPrice } : {}) };
  const unchanged = !!existing && existing.qty === qty && existing.mode === calcMode && existing.customPrice === customPrice;
  const primaryLabel = ubah ? 'Simpan' : editId ? 'Tambah ke Transaksi' : 'Tambah ke Keranjang';
  const disabledReason = qty <= 0 ? (ubah ? `Isi jumlah dulu. Untuk menghapus item, tekan Hapus dari ${editId ? 'Transaksi' : 'Keranjang'}.` : 'Isi jumlah dulu') : customPrice === 0 ? NO_CUSTOM_PRICE : ubah && unchanged ? 'Belum ada perubahan.' : undefined;

  /*
   * Keluar tanpa menyimpan (←, tombol Kembali HP) setelah jumlah diketik/diubah → pesan singkat di Catat Transaksi, tanpa
   * dialog konfirmasi (Log Q-99): halaman ini dipakai puluhan kali sehari dan yang hilang hanya satu angka. Pola pencegah
   * keluar yang sama dengan useLeaveGuard, tetapi langsung diteruskan. `saved` ditandai sebelum kembali lewat
   * [Tambah ke Keranjang] / [Simpan] / [Hapus dari Keranjang], supaya pesannya tidak muncul.
   */
  const navigation = useNavigation();
  type NavAction = Parameters<typeof navigation.dispatch>[0];
  const saved = useRef(false);
  // Navigasi keluar dijalankan sesudah pencegah dimatikan (dispatch langsung dari dalam pencegah tertahan lagi olehnya)
  const [exit, setExit] = useState<NavAction | null>(null);
  usePreventRemove((ubah ? !unchanged : qty > 0) && !exit, ({ data }) => {
    if (!saved.current) toast.show(noBreak(ubah ? `Perubahan ${product.name} tidak disimpan.` : `${product.name} tidak jadi ditambahkan ke ${place}.`), 'info');
    setExit(data.action);
  });
  useEffect(() => {
    if (exit) navigation.dispatch(exit);
  }, [exit, navigation]);

  const commit = () => {
    const ok = safeSave(() => {
      store.save(upsertItem(store.load(), item, new Date()));
      return true;
    }, 'keranjang');
    if (!ok) return;
    saved.current = true;
    // Produk baru di keranjang (bukan ubah jumlah, bukan Edit Transaksi): Catat Transaksi memutar animasi masuk keranjang
    if (!ubah && !editId) requestCartFly();
    // Edit Transaksi lewat [+ Tambah Produk]: langsung kembali ke halaman Edit (halaman pilih produk ikut ditutup, §2.10)
    if (editId && fromPicker) router.dismissTo({ pathname: '/t14', params: { id: editId } });
    else router.back();
  };
  const submit = () => {
    const short = stockShortage(stockView, qty, pending);
    if (short) {
      setShortage(short);
      return;
    }
    // Urutan konfirmasi: harga jauh berbeda (bila juga di bawah modal, digabung dalam dialog yang sama) → harga di bawah
    // modal → simpan
    if (extremeNote) {
      setConfirmExtreme(true);
      return;
    }
    afterExtreme();
  };
  const afterExtreme = () => {
    setConfirmExtreme(false);
    if (loss) {
      setConfirmLoss(true);
      return;
    }
    commit();
  };
  const removeFromCart = () => {
    const ok = safeSave(() => {
      store.save(removeItem(store.load(), product.id, new Date()));
      return true;
    }, 'keranjang');
    if (!ok) return;
    toast.show(noBreak(`${product.name} dihapus dari ${place}.`), 'info');
    saved.current = true;
    router.back();
  };

  // Bilah [Tambah ke Keranjang] ikut tertutup keypad di layar sesak (Q-483) dan sejak 05/12/2026 juga di semua layar pendek:
  // di 360×640 huruf normal judul "Jumlah" masih tergulir ke balik header saat pesan stok kurang 3 baris tampil (Log Q-492)
  const isCramped = useIsCrampedScreen(fontScaleFactor[fontScale]);
  const isShortScreen = useIsShortScreen();
  const isBarCovered = isCramped || isShortScreen;
  // Bilah bawah tetap: ditambah tinggi bilah navigasi HP supaya tombol tidak tertimbun (temuan pemilik di build 27/11/2026,
  // Log Q-383). Layar sesak (layar kecil + huruf besar): bilah ini ikut tertutup keypad selama keypad terbuka, supaya kolom
  // Jumlah dan keterangannya tetap terlihat (usul pemilik 05/12/2026, Log Q-483); [Tutup] dulu, lalu [Tambah ke Keranjang]
  const bottomBar = (
    <View style={[styles.row, { paddingHorizontal: gutter, paddingTop: t.space.sm, paddingBottom: t.space.lg + insets.bottom, gap: t.space.md, backgroundColor: t.screenBackground, alignItems: 'flex-start' }]}>
      {ubah && (
        // Jauh dari [Hapus] keypad supaya tidak tertukar; langsung menghapus tanpa konfirmasi (§2.2)
        <View style={styles.flex}>
          <AppButton label={editId ? 'Hapus dari Transaksi' : 'Hapus dari Keranjang'} variant="dangerOutline" onPress={removeFromCart} minHeight={equal.minHeight} onLabelLayout={equal.track('hapus')} />
        </View>
      )}
      <View style={styles.flex}>
        {/* Alasan nonaktif tidak ditulis di bawah tombol, supaya bar bawah tidak bertambah tinggi (pemilik 04/11/2026 untuk
            Modern; Klasik keputusan AI, Log Q-89): Klasik tetap bergembok, dan tombol nonaktif yang ditekan menjelaskan alasannya */}
        <AppButton
          label={primaryLabel}
          disabled={!!disabledReason}
          disabledReason={disabledReason}
          reasonBelow={false}
          onPress={submit}
          minHeight={ubah ? equal.minHeight : undefined}
          onLabelLayout={ubah ? equal.track('utama') : undefined}
        />
      </View>
    </View>
  );

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: t.screenBackground }]} edges={['left', 'right']}>
      {/* Mode ubah: "Ubah Item" + " · nama produk" yang turun utuh ke baris 2 bila tidak muat sebaris (Log Q-507) */}
      <AppHeader title={ubah ? 'Ubah Item' : product.name} titleTail={ubah ? ` · ${product.name}` : undefined} onBack={() => router.back()} />
      <KeypadFormScroll form={form} footer={isBarCovered ? bottomBar : undefined} hasBottomBarBelow={!isBarCovered}>
        <View style={{ paddingHorizontal: size.screenGutter, paddingTop: t.space.md, gap: t.space.md }}>
          <AppText num>{`${formatPrice(product)} · Stok ${formatStock(stockView)}`}</AppText>

          <View ref={form.fieldRef('jumlah')}>
            <JumlahField label="Jumlah" {...form.fieldProps('jumlah')} message={liveShortage ? keepUnits(liveShortage.message) : undefined} error={!!liveShortage} />
          </View>
          {ubah && existing && scanned !== null && (
            // Jangan pernah diam: jelaskan kenapa halaman ubah terbuka dan jumlahnya sudah berubah
            <Notice tone="info" title={added ? 'Produk ini di-scan lagi' : 'Sudah ada di keranjang'}>
              {keepUnits(
                added
                  ? `Jumlah ditambah ${formatQty(product, added)}: ${formatQty(product, existing.qty)} jadi ${formatQty(product, existing.qty + added)}. Tekan Simpan untuk memakainya.`
                  : `Jumlah di keranjang ${formatQty(product, existing.qty)}. Ubah jumlahnya bila perlu, lalu tekan Simpan.`,
              )}
            </Notice>
          )}
          {recalculated && (
            <Notice tone="info" title="Jumlah berubah, harga dihitung ulang">
              Harga yang ditentukan sendiri tidak dipakai lagi.
            </Notice>
          )}

          {qty > 0 && (
            // Harga tepat di bawah Jumlah supaya tetap terlihat di atas keypad; rincian lengkap ada di kartu paling bawah.
            // Harga sendiri: rincian disembunyikan, diganti perbandingan (§2.2)
            <View style={{ gap: 2 }} accessibilityLiveRegion="polite">
              <View style={[styles.row, { gap: t.space.sm }]}>
                <AppText variant="bodyStrong" style={styles.flex}>
                  Harga
                </AppText>
                {note?.kind === 'diskon' && (
                  <AppText num style={styles.strike} accessibilityLabel={`harga hitungan ${formatRupiah(priced.calc)}`}>
                    {formatRupiah(priced.calc)}
                  </AppText>
                )}
                <AppText variant="title" color="primary" num>
                  {formatRupiah(priced.final)}
                </AppText>
              </View>
              {note && <AppText variant="caption" num>{note.text}</AppText>}
              {note?.kind === 'lebih' && <AppText variant="caption">{note.sub}</AppText>}
              {/* Hanya Klasik: keypad menutupi kartu rincian dan user awam belum tentu terpikir menggulir; pengguna Modern
                  sudah terbiasa menggulir (pemilik 04/11/2026, Log Q-97) */}
              {!custom && mode === 'klasik' && <AppText variant="caption">Rincian perhitungan ada di bawah.</AppText>}
            </View>
          )}

          {pkgs.length > 0 && (
            <CheckRow
              title={altModeLabel(settings.defaultMode)}
              subtitle={calcMode === settings.defaultMode && qty > 0 ? altModeNote(altTotal, priced.calc) : undefined}
              state={calcMode !== settings.defaultMode ? 'checked' : 'unchecked'}
              // Nonaktif selama harga ditentukan sendiri; status sebelumnya kembali setelah centang harga sendiri dihapus
              onToggle={custom ? null : () => setCalcMode(otherMode(calcMode))}
              accessibilityLabel={`${altModeLabel(settings.defaultMode)}${custom ? ', tidak bisa diubah selama harga ditentukan sendiri' : ''}`}
              disabledReason="Tidak bisa diubah selama harga ditentukan sendiri. Hapus dulu centang Tentukan harga sendiri."
            />
          )}
          <CheckRow title="Tentukan harga sendiri" state={custom ? 'checked' : 'unchecked'} onToggle={toggleCustom} accessibilityLabel="Tentukan harga sendiri" />
          {custom && (
            <View ref={form.fieldRef('harga')}>
              <RupiahField
                label={`Harga untuk ${qty > 0 ? formatQty(product, qty) : 'jumlah ini'}`}
                {...form.rupiahProps('harga')}
                message={lossShown ?? emptyPriceShown ?? undefined}
                error={!!lossShown || !!emptyPriceShown}
              />
            </View>
          )}
          {qty > 0 && !custom && (
            <ResultCard
              title={CALC_MODE_NAME[calcMode]}
              isDefault={calcMode === settings.defaultMode}
              explanation={explainCalc(result, unit, product.price, pkgs)}
              more={moreForSamePrice(result, unit, product.price, pkgs, settings)}
              onUseMore={setQty}
            />
          )}
        </View>
      </KeypadFormScroll>
      {!isBarCovered && bottomBar}

      {/* T-04 Dialog Stok Tidak Cukup (§2.2): jumlah melebihi stok ditolak */}
      <ConfirmDialog
        visible={!!shortage}
        title="Stok Tidak Cukup"
        confirmLabel={shortage?.useRestLabel ? keepUnits(shortage.useRestLabel) : undefined}
        onConfirm={() => {
          if (shortage) setQty(shortage.max);
          setShortage(null);
        }}
        cancelLabel="Tutup"
        onCancel={() => setShortage(null)}
        stacked
      >
        <AppText num>{shortage ? keepUnits(shortage.message) : ''}</AppText>
        <AppText>{shortage?.hint ?? ''}</AppText>
        {/* Satu belanja belum masuk stok: langsung ke Sesuaikan Stok mode Riwayat untuk belanja itu (Log Q-223 f). Lebih dari
            satu: Sesuaikan Stok biasa, yang menawarkan pilihan belanjanya lewat Dialog Input Data (P-08) */}
        <AppButton
          label={pending.length === 1 ? `Masukkan belanja ${shortDate(pending[0].date)} ke stok` : 'Sesuaikan Stok'}
          variant="secondary"
          icon="package-variant"
          onPress={() => {
            setShortage(null);
            router.navigate({ pathname: '/p09', params: pending.length === 1 ? { id: product.id, belanja: pending[0].id } : { id: product.id } });
          }}
        />
      </ConfirmDialog>

      {confirmExtreme && (
        <ConfirmDialog
          visible
          title="Harga jauh berbeda"
          confirmLabel="Tetap simpan"
          cancelLabel="Periksa lagi"
          onCancel={() => setConfirmExtreme(false)}
          onConfirm={() => {
            setConfirmExtreme(false);
            commit();
          }}
        >
          <AppText num>{extremeNote ?? ''}</AppText>
          {/* Bila harga sendiri sekaligus di bawah modal, pertanyaan jual rugi digabung di sini supaya [Tetap simpan] cukup
              ditekan sekali (pemilik 05/11/2026) */}
          {loss ? (
            <>
              <AppText num>{loss}</AppText>
              <AppText>Kalau harganya memang benar dan sengaja dijual rugi, harga tetap bisa disimpan.</AppText>
            </>
          ) : (
            <AppText>Kalau harganya memang benar, tetap bisa disimpan.</AppText>
          )}
        </ConfirmDialog>
      )}

      <ConfirmDialog visible={confirmLoss} title="Harga di bawah modal" confirmLabel="Tetap simpan" cancelLabel="Periksa lagi" onCancel={() => setConfirmLoss(false)} onConfirm={commit}>
        <AppText num>{loss ?? ''}</AppText>
        <AppText>Kalau memang sengaja dijual rugi, harga tetap bisa disimpan.</AppText>
      </ConfirmDialog>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center' },
  strike: { textDecorationLine: 'line-through', color: colors.onSurfaceVariant },
});
