import { router, useLocalSearchParams, useNavigation, usePreventRemove } from 'expo-router';
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { AccessibilityInfo, Animated, StyleSheet, View, type TextInput } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { preview } from '@/build/preview';
import { PageList } from '@/components/PageList';
import { AppButton } from '@/components/AppButton';
import { AppHeader } from '@/components/AppHeader';
import { AppText } from '@/components/AppText';
import { CartFly, pulse, takeCartFly, type Point } from '@/components/CartFly';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Fab, FAB_SPACE } from '@/components/Fab';
import { useGrid } from '@/components/grid';
import { Icon } from '@/components/Icon';
import { contentStyle, useSearchRowSpace } from '@/components/layout';
import { noBreak } from '@/components/noBreak';
import { ProductCard } from '@/components/ProductCard';
import { useUat } from '@/components/UatChoices';
import { lookOf } from '@/components/productLook';
import { takeSearchFocus } from '@/components/scanHandoff';
import { SearchField } from '@/components/SearchField';
import { useToast } from '@/components/Toast';
import { useFocusData } from '@/components/useFocusData';
import { heldQty, loadEditCart } from '@/db/edit-draft';
import { loadCart, saveCart } from '@/db/keranjang';
import { abandonOrderCart, orderCartId, stopPayingOrder } from '@/db/pesanan-keranjang';
import { getTransaction } from '@/db/transaksi-baca';
import { loadPriceSettings } from '@/db/pengaturan';
import { listPackages, listProducts } from '@/db/produk';
import { cartTotals, EMPTY_CART, formatQty, isEarlierDayDraft, type CartDraft, type CartLine } from '@/domain/keranjang';
import { formatPrice, formatStock, searchProductsOrCategory, sortByName, stockStatus, type Product } from '@/domain/produk';
import { formatRupiah } from '@/domain/rupiah';
import { formatTanggalPanjang } from '@/domain/tanggal';
import { useStoreLink } from '@/sync/StoreLink';
import { useAppTheme } from '@/theme/ThemeContext';
import { colors, size } from '@/theme/tokens';

/**
 * T-01 Catat Transaksi (Fitur 2 §2.1): cari produk, kartu produk (Klasik daftar 1 kolom, Modern grid, seperti P-01),
 * FAB [Scan] di atas bar keranjang, bar keranjang (hanya bila berisi) dengan jumlah item, total, dan [Lihat Keranjang].
 * - Stok belum berkurang di sini; keranjang tersimpan otomatis sebagai draf di HP setiap kali isinya berubah, jadi
 *   kembali (←) tidak perlu dikonfirmasi. Draf dari hari sebelumnya → dialog Lanjutkan / Kosongkan.
 * - Produk Habis tetap tampil dengan label Habis, rata (tidak timbul), dan ditekan → dijelaskan.
 * - Tekan kartu → Isi Jumlah (T-03); produk yang sudah di keranjang dibuka dalam mode ubah (§2.1). [Scan] → kamera
 *   (T-02); [Cari Manual] di sana kembali ke sini dengan kolom cari langsung aktif. Sementara halaman berikutnya belum
 *   dibuat: [Riwayat] (T-12) menjelaskan lewat pesan. [Lihat Keranjang] → Keranjang (T-05).
 * - Titik aman (U-04): selama halaman ini terbuka (termasuk halaman alur transaksi di atasnya), pengaturan fitur baru
 *   dari CMS ditahan dan baru diterapkan setelah kembali ke Dashboard.
 * - Mode Edit Transaksi (`?edit=<id transaksi>`, T-14 [+ Tambah Produk]): judul "Tambah Produk", isi = draf edit (bukan
 *   keranjang), stok tersedia termasuk jumlah di transaksi itu, kartu / [Scan] → Isi Jumlah → langsung kembali ke
 *   halaman Edit. Tanpa bar keranjang dan alat pratinjau (pemilik 09/11/2026: Scan tetap tampil, Log Q-177).
 */
export default function TransaksiScreen() {
  const { mode, t } = useAppTheme();
  // Jarak di atas & bawah baris kolom cari: 16 dp (= jarak samping, Q-352/Q-354), layar pendek rapat (Log Q-499, Q-500)
  const searchSpace = useSearchRowSpace();
  const klasik = mode === 'klasik';
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const { holdUpdates } = useStoreLink();
  const params = useLocalSearchParams<{ contoh?: string; edit?: string }>();
  const editId = params.edit;
  const [editTx] = useState(() => (editId ? getTransaction(editId) : null));
  const [products] = useFocusData(listProducts);
  // Pengaturan harga toko (Log Q-100); dibaca ulang saat halaman tampil lagi
  const [settings] = useFocusData(loadPriceSettings);
  // Pratinjau "draf kemarin" (`?contoh=kemarin`, build pengembangan saja) disiapkan sekali sebelum keranjang dibaca di bawah
  useState(() => !editId && params.contoh === 'kemarin' && preview?.yesterdayDraft(loadCart(), loadPriceSettings().defaultMode));
  // Keranjang (atau draf edit) dibaca ulang setiap halaman tampil lagi, mis. setelah item ditambah / diubah di Isi Jumlah
  const loadItems = useCallback(() => (editId ? (loadEditCart(editId) ?? EMPTY_CART) : loadCart()), [editId]);
  const [cart, reloadCart] = useFocusData(loadItems);
  // Ditanya sekali saat halaman dibuka; isi keranjang yang berubah sesudahnya selalu bertanggal hari ini
  const [askDraft, setAskDraft] = useState(() => !editId && isEarlierDayDraft(cart, new Date()));
  // Mode edit: jumlah produk di transaksi tersimpan ikut tersedia
  const held = (id: string) => (editId ? heldQty(editTx, id) : 0);
  const [query, setQuery] = useState('');
  const [barHeight, setBarHeight] = useState(0);

  // Titik aman U-04: tahan pengaturan fitur baru dari CMS selama halaman ini ada di tumpukan; dilepas saat ditutup
  useEffect(() => holdUpdates(), [holdUpdates]);

  // Kembali dari Scan lewat [Cari Manual]: kolom cari langsung aktif (keyboard muncul). Ditunda sesaat supaya keyboard
  // tidak tertahan animasi pindah halaman di Android. Pendengar "focus" biasa, bukan useFocusEffect (kinerja 02/11/2026).
  const navigation = useNavigation();
  // Keluar dari Catat Transaksi (Kembali) saat keranjang berisi pesanan yang sedang diubah / dibayar dan belum disimpan:
  // keranjang dikosongkan, pesanan tetap seperti semula (pratinjau Pesanan, pemilik 19/11/2026, Log Q-285)
  // Dibaca saat halaman tampil: keranjang ini berasal dari pesanan yang sedang diubah / dibayar
  const [orderCart] = useFocusData(orderCartId);
  type NavAction = Parameters<typeof navigation.dispatch>[0];
  // Navigasi keluar yang ditahan: pencegah dimatikan dulu (render ulang), baru navigasinya dijalankan. Menjalankannya
  // langsung di dalam pencegah membuat pencegah terpicu lagi berulang-ulang (sama dengan useLeaveGuard)
  const [leaveAction, setLeaveAction] = useState<NavAction | null>(null);
  usePreventRemove(!!orderCart && !leaveAction, ({ data }) => {
    const number = abandonOrderCart();
    saveCart(EMPTY_CART);
    if (number) toast.show(noBreak(`Pesanan ${number} tidak diubah dan belum dibayar. Keranjang dikosongkan.`), 'info');
    setLeaveAction(data.action);
  });
  useEffect(() => {
    if (leaveAction) navigation.dispatch(leaveAction);
  }, [leaveAction, navigation]);
  const searchRef = useRef<ComponentRef<typeof TextInput>>(null);

  // Animasi "masuk keranjang" (Log Q-358): titik asal (tengah layar) dan tujuan (angka item di bar keranjang) diukur di
  // layar, relatif terhadap kotak halaman ini; lingkaran hanya digambar selama animasi
  const rootRef = useRef<ComponentRef<typeof View>>(null);
  const barTextRef = useRef<ComponentRef<typeof View>>(null);
  // Letak awal baris pertama tulisan bar (tulisannya rata tengah): angka item ada di awal baris. Tidak tersedia di web
  const barLineX = useRef<number | null>(null);
  const [fly, setFly] = useState<{ from: Point; to: Point } | null>(null);
  const [countScale] = useState(() => new Animated.Value(1));
  const finishFly = useCallback(() => {
    setFly(null);
    pulse(countScale);
  }, [countScale]);
  useEffect(
    () =>
      navigation.addListener('focus', () => {
        if (!takeCartFly()) return;
        // "Kurangi animasi" di pengaturan HP dihormati: tanpa lemparan (bar tetap menunjukkan jumlah barunya)
        void AccessibilityInfo.isReduceMotionEnabled().then((isReduced) => {
          if (isReduced) return;
          // Mulai secepatnya (pemilik 21/11/2026: jeda 350 ms terasa terlalu lama), tidak menunggu animasi kembali dari Isi
          // Jumlah selesai: letak asal & tujuan diukur relatif terhadap kotak halaman ini, jadi tetap benar walau halaman masih
          // bergeser. Bar keranjang yang baru muncul (produk pertama) mungkin belum tergambar: dicoba lagi tiap frame, ±10 kali
          const start = (triesLeft: number) =>
            rootRef.current?.measureInWindow((rootX, rootY, rootW, rootH) => {
              barTextRef.current?.measureInWindow((x, y, width, height) => {
                if (!width || !rootW) {
                  if (triesLeft > 0) requestAnimationFrame(() => start(triesLeft - 1));
                  return;
                }
                // Tujuan: sedikit masuk dari awal baris (tengah angka); di web tanpa letak baris → tengah tulisan
                const targetX = barLineX.current === null ? x + width / 2 : x + barLineX.current + 8;
                setFly({ from: { x: rootW / 2, y: rootH / 2 }, to: { x: targetX - rootX, y: y + Math.min(height, 32) / 2 - rootY } });
              });
            });
          requestAnimationFrame(() => start(10));
        });
      }),
    [navigation],
  );
  useEffect(
    () =>
      navigation.addListener('focus', () => {
        if (takeSearchFocus()) setTimeout(() => searchRef.current?.focus(), 300);
      }),
    [navigation],
  );

  const gap = t.space.md;
  const grid = useGrid(gap, { scaleWithText: true });
  // Klasik 1 kolom; pembanding UAT (Log Q-286 C): Klasik grid berfoto seperti Modern
  const { choices } = useUat();
  const klasikGrid = klasik && choices.produk === 'grid';
  const columns = klasik && !klasikGrid ? 1 : grid.columns;

  const sorted = useMemo(() => sortByName(products), [products]);
  // Ketikan langsung tampil di kolom; daftar hasil diperbarui sesudahnya dan boleh disela ketikan berikutnya (React
  // useDeferredValue). Dulu setiap huruf menunggu seluruh daftar digambar ulang: ±130–200 ms per ketikan (Log Q-439)
  const searchQuery = useDeferredValue(query);
  const shown = useMemo(() => searchProductsOrCategory(sorted, searchQuery), [sorted, searchQuery]);

  // Baris keranjang + harga paketnya. Produk yang sudah dihapus (diarsip) sejak draf dibuat tidak dihitung; Keranjang
  // (T-05) yang akan memberi tahu dan membuangnya.
  const totals = useMemo(() => {
    const byId = new Map(products.map((product) => [product.id, product]));
    const lines: CartLine[] = [];
    for (const item of cart.items) {
      const product = byId.get(item.productId);
      if (product) lines.push({ item, product, pkgs: listPackages(product.id) });
    }
    // Diskon tambahan dari Keranjang ikut dihitung, jadi Total di bar sama dengan TOTAL di Keranjang
    return cartTotals(lines, settings, cart.extraDiscount);
  }, [cart, products, settings]);

  const inCartQty = useMemo(() => new Map(cart.items.map((i) => [i.productId, i.qty])), [cart]);

  const changeCart = (next: CartDraft) => {
    saveCart(next);
    reloadCart();
  };

  const pick = (pickedProduct: Product) => {
    if (pickedProduct.stock + held(pickedProduct.id) <= 0) {
      toast.show(noBreak(`${pickedProduct.name} habis, jadi belum bisa dijual. Tambah stoknya lewat Kelola Produk & Stok.`), 'info');
      return;
    }
    // navigate (bukan push): ketukan ganda tidak membuka Isi Jumlah dua kali di tumpukan halaman
    router.navigate({ pathname: '/t03', params: { id: pickedProduct.id, ...(inCartQty.has(pickedProduct.id) ? { ubah: '1' } : {}), ...(editId ? { edit: editId, dari: 'pilih' } : {}) } });
  };

  // Draf dilanjutkan → ditandai hari ini, supaya tidak ditanyakan lagi setiap halaman dibuka
  const continueDraft = () => {
    changeCart({ ...cart, updatedAt: new Date().toISOString() });
    setAskDraft(false);
  };

  // Bar keranjang hanya untuk Catat Transaksi (mode edit kembali ke halaman Edit setelah Isi Jumlah)
  const hasCart = !editId && cart.items.length > 0;
  const draftDate = cart.updatedAt ? formatTanggalPanjang(new Date(cart.updatedAt)) : '';

  return (
    <SafeAreaView ref={rootRef} style={[styles.flex, { backgroundColor: t.screenBackground }]} edges={['left', 'right']}>
      <AppHeader
        title={editId ? 'Tambah Produk' : 'Catat Transaksi'}
        onBack={() => router.back()}
        action={editId ? undefined : { icon: 'history', label: 'Riwayat', accessibilityLabel: 'Riwayat Transaksi', ambiguous: true, navigate: true, onPress: () => router.navigate('/t12') }}
      />

      {/* Kolom cari tetap di atas saat daftar digulir */}
      {/* Jarak atas = bawah = samping kolom pencarian (pemilik 21/11/2026, Log Q-352, Q-354; dikembalikan 06/12/2026, Q-499),
          layar pendek lebih rapat. Seluruh jarak bawah milik kotak kolom ini, bukan daftar: jarak atas daftar ikut tergulir,
          jadi dulu jarak di bawah kolom menyusut saat produk digulir */}
      <View style={[contentStyle, { paddingHorizontal: size.screenGutter, paddingVertical: searchSpace }]}>
        <SearchField value={query} onChangeText={setQuery} placeholder="Cari nama atau barcode" accessibilityLabel="Cari produk, nama atau barcode" inputRef={searchRef} />
      </View>

      <PageList<Product>
        key={columns}
        style={styles.flex}
        data={shown}
        numColumns={columns}
        keyExtractor={(product) => product.id}
        // Gambar pertama sebanyak baris yang muat di layar HP (sama dengan P-01, kinerja 31/10/2026)
        initialNumToRender={columns > 1 ? 3 : 6}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          contentStyle,
          // Ruang di bawah daftar: FAB Scan + bar keranjang tidak boleh menutup kartu terakhir
          { paddingHorizontal: size.screenGutter, paddingBottom: FAB_SPACE + t.space.lg + (hasCart ? barHeight : insets.bottom), gap },
        ]}
        columnWrapperStyle={columns > 1 ? { gap } : undefined}
        renderItem={({ item }) => {
          const look = lookOf(item.category);
          const out = stockStatus(item) === 'out' && held(item.id) === 0;
          const inCart = inCartQty.get(item.id);
          return (
            <ProductCard
              name={item.name}
              price={formatPrice(item)}
              stock={`Stok: ${formatStock(item)}`}
              // Hanya label Habis yang tampil (§2.1): kasir cukup melihat angka stok
              status={out ? 'out' : undefined}
              disabled={out}
              // Penanda produk yang sudah dipilih (Log Q-82 d), supaya kasir tidak lupa / tidak memilih dua kali
              note={inCart ? `${editId ? 'Di transaksi' : 'Di keranjang'}: ${formatQty(item, inCart)}` : undefined}
              icon={look.icon}
              photo={item.photo}
              tone={look.tone}
              tile={klasikGrid}
              onPress={() => pick(item)}
              style={columns > 1 ? { width: grid.itemWidth } : undefined}
            />
          );
        }}
        ListEmptyComponent={
          <View style={[styles.empty, { gap: t.space.md, paddingVertical: t.space.xl }]}>
            <Icon name={products.length ? 'magnify-close' : 'package-variant-closed'} size={48} color={colors.onSurfaceVariant} />
            <AppText variant="section" style={styles.center}>
              {products.length ? 'Produk tidak ditemukan' : 'Belum ada produk'}
            </AppText>
            <AppText style={styles.center}>
              {products.length
                ? `Tidak ada produk dengan nama, kategori, atau barcode “${query.trim()}”. Periksa lagi ejaannya.`
                : 'Tambahkan dulu barang yang dijual lewat Kelola Produk & Stok, lalu pilih barangnya di sini.'}
            </AppText>
            {products.length ? (
              <AppButton label="Hapus ketikan pencarian" variant="secondary" icon="close" onPress={() => setQuery('')} />
            ) : (
              <AppButton label="Buka Kelola Produk & Stok" variant="secondary" icon="package-variant-closed" onPress={() => router.navigate('/p01')} />
            )}
          </View>
        }
        ListFooterComponent={
          // Alat pratinjau: hanya di build pengembangan (Log Q-378)
          editId || !preview ? undefined : (
            <preview.TransaksiPreview
              onYesterdayDraft={() => {
                const draft = preview?.yesterdayDraft(cart, settings.defaultMode);
                reloadCart();
                setAskDraft(!!draft && draft.items.length > 0);
              }}
              onEmptyCart={() => changeCart(EMPTY_CART)}
            />
          )
        }
      />

      <Fab icon="barcode-scan" label="Scan" extended bottomOffset={hasCart ? barHeight : 0} onPress={() => router.navigate(editId ? { pathname: '/t02', params: { edit: editId } } : '/t02')} />

      {hasCart && (
        // Bar keranjang menempel di bawah layar, hanya saat keranjang berisi (§2.1)
        <View
          onLayout={(event) => setBarHeight(event.nativeEvent.layout.height)}
          style={[
            styles.bar,
            {
              paddingHorizontal: size.screenGutter,
              paddingTop: t.space.md,
              paddingBottom: insets.bottom + t.space.md,
              gap: t.space.sm,
              borderTopWidth: klasik ? 1 : 0,
              boxShadow: klasik ? undefined : '0 -2px 8px 0 rgba(0,0,0,0.10)',
            },
          ]}
        >
          <View style={[contentStyle, { gap: t.space.sm }]}>
            {/* Di tengah, sejajar tombol selebar layar di bawahnya (pemilik 03/11/2026, Log Q-83) */}
            {/* Berdenyut sekali saat animasi "masuk keranjang" sampai (Log Q-358) */}
            <Animated.View ref={barTextRef} style={{ transform: [{ scale: countScale }] }}>
              <AppText
                variant="bodyStrong"
                num
                accessibilityLiveRegion="polite"
                style={styles.center}
                onTextLayout={(event) => {
                  barLineX.current = event.nativeEvent.lines[0]?.x ?? null;
                }}
              >
                {`${totals.lines} item  ·  Total ${formatRupiah(totals.total)}`}
              </AppText>
            </Animated.View>
            {/* navigate (bukan push): ketukan ganda tidak membuka Keranjang dua kali */}
            <AppButton label="Lihat Keranjang" onPress={() => router.navigate('/t05')} />
          </View>
        </View>
      )}

      <ConfirmDialog
        visible={askDraft}
        title="Lanjutkan transaksi kemarin?"
        confirmLabel="Lanjutkan"
        onConfirm={continueDraft}
        cancelLabel="Kosongkan"
        onCancel={() => {
          changeCart(EMPTY_CART);
          // Draf kemarin yang berasal dari pesanan: tandanya ikut dilepas, supaya keranjang baru tidak dianggap pesanan itu
          stopPayingOrder();
          setAskDraft(false);
        }}
        // Ditutup tanpa memilih (tombol Kembali HP) = lanjutkan: isi keranjang tetap ada, tidak ada yang hilang
        onDismiss={continueDraft}
      >
        <AppText>{noBreak(`Keranjang dari ${draftDate} belum disimpan: ${totals.lines} item, total ${formatRupiah(totals.total)}. Harga dan stok dicek lagi saat transaksi disimpan.`)}</AppText>
      </ConfirmDialog>
      {fly && <CartFly from={fly.from} to={fly.to} onDone={finishFly} />}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  empty: { alignItems: 'center' },
  center: { textAlign: 'center' },
  bar: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: colors.surfaceContainerLowest, borderTopColor: colors.outlineVariant },
});
