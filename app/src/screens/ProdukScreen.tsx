import { router, useLocalSearchParams } from 'expo-router';
import { useDeferredValue, useMemo, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { preview } from '@/build/preview';
import { PageList } from '@/components/PageList';
import { AppButton } from '@/components/AppButton';
import { AppHeader } from '@/components/AppHeader';
import { AppText } from '@/components/AppText';
import { CheckRow } from '@/components/CheckRow';
import { ConfirmDialog, DialogReason } from '@/components/ConfirmDialog';
import { useGrid } from '@/components/grid';
import { Icon, type IconName } from '@/components/Icon';
import { contentStyle, useGutter, useScrollEndSpace, useSearchRowSpace } from '@/components/layout';
import { noBreak } from '@/components/noBreak';
import { ProductCard } from '@/components/ProductCard';
import { lookOf } from '@/components/productLook';
import { SearchField } from '@/components/SearchField';
import { Segmented } from '@/components/Segmented';
import { ActionSheet } from '@/components/Sheet';
import { StatusBadge } from '@/components/StatusBadge';
import { StoreLinkBanner } from '@/components/StoreLinkBanner';
import { useToast } from '@/components/Toast';
import { useFocusData } from '@/components/useFocusData';
import { useOwnerPin } from '@/components/useOwnerPin';
import { addToPlan as addPlanItems, shoppingPlaceMap } from '@/db/belanja';
import { archiveProduct, getProduct, listProducts } from '@/db/produk';
import { formatPrice, formatStock, lowStockProducts, searchProductsOrCategory, selectAllState, sortByName, stockStatus, suggestedTarget, type Product } from '@/domain/produk';
import { deleteBlockers, type DeleteBlocker, type ShoppingPlace } from '@/domain/produk-hapus';
import { planBlock } from '@/domain/rencana-belanja';
import type { ProductExample } from '@/preview';
import { useStoreLink } from '@/sync/StoreLink';
import { useAppTheme } from '@/theme/ThemeContext';
import { colors, fonts, size } from '@/theme/tokens';
import { useSafeSave } from '@/components/useSafeSave';

/**
 * Tombol pintas tiap alasan "Produk Belum Bisa Dihapus" (Log Q-48): ke halaman tempat masalahnya diselesaikan, untuk
 * produk itu (produk di HP ini). `page` hanya dipakai untuk produk contoh Pratinjau (dijelaskan lewat pesan).
 */
const BLOCKER_SHORTCUT: Record<DeleteBlocker['kind'], { label: string; icon: IconName; page: string }> = {
  stok: { label: 'Buka Sesuaikan Stok', icon: 'package-variant', page: 'data contoh tidak bisa disesuaikan, coba dengan produk di HP ini' },
  rencana: { label: 'Buka Rencana Belanja', icon: 'clipboard-list-outline', page: 'produk contoh tidak ada di Rencana Belanja sungguhan' },
  sedang: { label: 'Buka Sedang Belanja', icon: 'cart-outline', page: 'produk contoh tidak ada di Sedang Belanja sungguhan' },
  riwayat: { label: 'Buka Riwayat Belanja', icon: 'history', page: 'produk contoh tidak ada di Riwayat Belanja sungguhan' },
};

/**
 * Tempat produk HP ini di alur belanja (Rencana / Sedang Belanja / belum masuk stok), dibaca sekaligus untuk semua produk
 * (tanda di Stok Menipis, Log Q-305; syarat Hapus Produk). Dibaca ulang saat halaman tampil lagi.
 */
const loadPlaces = () => shoppingPlaceMap();
type Tab = 'semua' | 'menipis';

/**
 * P-01 / P-03 Kelola Produk & Stok (Fitur 1 §1.1–1.3): cari nama/barcode (menyaring tab aktif), tab Semua Produk /
 * Stok Menipis (n).
 * - Semua Produk (P-01): kartu produk (Klasik daftar 1 kolom, Modern grid), urut nama, FAB Tambah Produk, tekan
 *   kartu → action sheet Edit / Hapus. Keadaan: berisi, kosong, pencarian tanpa hasil.
 * - Hapus Produk (P-07, §1.7): syarat terpenuhi → dialog "Hapus Produk?" → arsip; tidak → dialog "Produk Belum Bisa
 *   Dihapus" berisi alasannya.
 * - Stok Menipis (P-03): daftar centang produk Menipis + Habis (Habis di atas, lalu rasio stok/minimum terkecil),
 *   [Pilih Semua] mengikuti pencarian, "Sudah ada di Rencana" tidak bisa dicentang, tombol [Masukkan ke Rencana
 *   Belanja (n)] menempel di bawah. Rencana Belanja dimatikan (CMS): daftar peringatan saja (§1.9).
 */
export default function ProdukScreen() {
  const { mode, t } = useAppTheme();
  // Jarak di atas & bawah baris kolom cari (Log Q-491)
  const searchSpace = useSearchRowSpace();
  const klasik = mode === 'klasik';
  const toast = useToast();
  // Penyimpanan gagal (mis. memori HP penuh) → dijelaskan, isian tetap (Log Q-101 f)
  const safeSave = useSafeSave();
  // Hapus Produk meminta PIN pemilik bila menyala, setelah [Hapus] di dialog konfirmasi (Log Q-172)
  const pin = useOwnerPin();
  const insets = useSafeAreaInsets();
  const endSpace = useScrollEndSpace();
  const gutter = useGutter();
  const { link } = useStoreLink();
  // Bawaan: produk yang tersimpan di database HP ini (P-04); contoh lain hanya untuk melihat keadaan tertentu
  const [example, setExample] = useState<ProductExample>('hp');
  // Produk di HP: dibaca saat halaman dibuat (tanpa kedipan "Belum ada produk") dan dibaca ulang setiap halaman tampil
  // lagi (mis. kembali dari Tambah Produk), tanpa menggambar ulang daftar bila isinya sama (useFocusData)
  const [dbProducts, reloadProducts] = useFocusData(listProducts);
  // ?tab=menipis: dibuka langsung di tab Stok Menipis (mis. dari daftar Pratinjau atau "Lihat" stok menipis di Dashboard)
  const params = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<Tab>(params.tab === 'menipis' ? 'menipis' : 'semua');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<Product | null>(null);
  const [checked, setChecked] = useState<ReadonlySet<string>>(new Set());
  // Produk contoh: Telur Ayam sudah ada di Rencana Belanja; produk di HP ini: dari Rencana Belanja sungguhan (Fitur 4)
  const [examplePlan, setExamplePlan] = useState<ReadonlySet<string>>(new Set(['12']));
  const [realPlaces, reloadPlan] = useFocusData(loadPlaces);
  // Hapus Produk: produk yang sedang dikonfirmasi + alasan belum bisa dihapus (kosong = boleh)
  const [deleting, setDeleting] = useState<{ product: Product; blockers: DeleteBlocker[] } | null>(null);
  // Produk contoh yang dihapus (hanya di layar; kembali saat keadaan contoh diganti)
  const [removedExamples, setRemovedExamples] = useState<ReadonlySet<string>>(new Set());

  // Produk contoh Pratinjau (build pengembangan saja, Log Q-378); di build UAT/pilot `example` selalu 'hp'
  const demo = preview?.PRODUCT_EXAMPLES;
  const examples = !demo || example === 'kosong' ? [] : example === 'aman' ? demo.safe : example === 'belanja' ? demo.shopping : demo.products;
  // Tempat produk di alur belanja: produk di HP ini dari tabel belanja (sumber yang sama dengan archiveProduct); produk
  // contoh Pratinjau dari data contoh di layar ini
  const shoppingOf = (id: string): ShoppingPlace[] =>
    example === 'hp'
      ? (realPlaces[id] ?? [])
      : [...new Set<ShoppingPlace>([...(examplePlan.has(id) ? (['rencana'] as const) : []), ...((example === 'belanja' && demo?.shoppingPlaces[id]) || [])])];
  const all = example === 'hp' ? dbProducts : examples.filter((example) => !removedExamples.has(example.id));
  // Rencana Belanja dimatikan lewat CMS (HP ini) atau contoh: tab Stok Menipis jadi daftar peringatan saja (§1.9)
  const rencanaOn = example !== 'rencanaMati' && (link ? link.features.rencana_belanja : true);
  // Diurutkan dulu baru dicari: hasil cari menaruh yang cocok nama di atas yang cocok kategori (Log Q-355). Urutan dan daftar
  // stok menipis hanya dihitung ulang bila daftar produknya berubah, bukan di setiap ketikan (Log Q-439)
  const sorted = useMemo(() => sortByName(all), [all]);
  const menipisAll = useMemo(() => lowStockProducts(all), [all]);
  // Ketikan langsung tampil di kolom; daftar hasil diperbarui sesudahnya dan boleh disela ketikan berikutnya (React
  // useDeferredValue). Dulu setiap huruf menunggu seluruh daftar digambar ulang: ±130–200 ms per ketikan (Log Q-439)
  const searchQuery = useDeferredValue(query);
  const semua = useMemo(() => searchProductsOrCategory(sorted, searchQuery), [sorted, searchQuery]);
  const menipis = useMemo(() => searchProductsOrCategory(menipisAll, searchQuery), [menipisAll, searchQuery]);
  const shown = tab === 'semua' ? semua : menipis;
  // Yang sudah di Rencana, sedang dibelanjakan, atau belum masuk stok tidak bisa dicentang (Log Q-305)
  const selectable = menipis.filter((product) => !planBlock(shoppingOf(product.id))).map((product) => product.id);
  const allState = selectAllState(selectable, checked);
  const gap = t.space.md;
  const grid = useGrid(gap, { scaleWithText: true });
  // Semua Produk: Klasik daftar 1 kolom (K-01e v2), Modern grid; Stok Menipis: selalu 1 kolom (daftar centang)
  const columns = tab === 'menipis' || klasik ? 1 : grid.columns;
  const searching = query.trim() !== '';
  const showBar = tab === 'menipis' && rencanaOn && menipisAll.length > 0;

  const addProduct = () => {
    // Produk baru tersimpan di HP, jadi kembali dari P-04 menampilkan data HP ini
    setExample('hp');
    router.navigate('/p04');
  };
  // P-02 → P-06: hanya produk yang tersimpan di HP ini yang bisa diedit; produk contoh di layar dijelaskan
  const editProduct = (targetProduct: Product) => {
    if (example !== 'hp') {
      toast.show(noBreak('Ini produk contoh. Pilih "Data di HP ini" di bagian Pratinjau untuk mengedit produk sungguhan.'), 'info');
      return;
    }
    router.navigate({ pathname: '/p06', params: { id: targetProduct.id } });
  };
  const productGone = () => {
    reloadProducts();
    toast.show('Produk ini sudah tidak ada di HP ini (mungkin baru dihapus). Daftar sudah diperbarui.', 'info');
  };
  // P-02 → P-07: syarat diperiksa dari data terbaru (produk di HP dibaca ulang dari database)
  const deleteProduct = (targetProduct: Product) => {
    const current = example === 'hp' ? getProduct(targetProduct.id) : targetProduct;
    if (!current) {
      productGone();
      return;
    }
    setDeleting({ product: targetProduct, blockers: deleteBlockers({ unit: current.unit, stock: current.stock, shopping: shoppingOf(targetProduct.id) }) });
  };
  const confirmDelete = () => {
    if (!deleting) return;
    const { product } = deleting;
    setDeleting(null);
    pin.guard('untuk menghapus produk', () => deleteNow(product));
  };
  const deleteNow = (product: Product) => {
    if (example === 'hp') {
      // Syarat diperiksa ulang saat menulis: stok bisa berubah sejak dialog dibuka
      const saveResult = safeSave(() => archiveProduct(product.id, shoppingOf(product.id)));
      if (!saveResult) return;
      if (!saveResult.ok) {
        if ('blockers' in saveResult) setDeleting({ product, blockers: saveResult.blockers });
        else productGone();
        return;
      }
      reloadProducts();
    } else {
      setRemovedExamples((current) => new Set([...current, product.id]));
    }
    setChecked((current) => {
      const next = new Set(current);
      next.delete(product.id);
      return next;
    });
    toast.show(`Produk ${product.name} dihapus.`, 'success');
  };
  const toggle = (id: string) =>
    setChecked((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const toggleAll = () =>
    setChecked((current) => {
      const next = new Set(current);
      for (const id of selectable) {
        if (allState === 'all') next.delete(id);
        else next.add(id);
      }
      return next;
    });
  const addToPlan = () => {
    const checkedCount = checked.size;
    if (example !== 'hp') {
      // Produk contoh Pratinjau tidak masuk Rencana Belanja sungguhan: tanda "Sudah di Rencana" hanya di layar ini
      setExamplePlan((current) => new Set([...current, ...checked]));
      setChecked(new Set());
      toast.show(`Contoh saja: ${checkedCount} produk contoh ditandai sudah di Rencana Belanja. Pakai "Data di HP ini" untuk Rencana sungguhan.`, 'info');
      return;
    }
    // Pintu A (§4.2): Target tiap produk = Minimum Disarankan (Log Q-206), tetap bisa diubah di Rencana Belanja
    const items = dbProducts.filter((product) => checked.has(product.id)).map((product) => ({ productId: product.id, target: suggestedTarget(product) }));
    const added = safeSave(() => addPlanItems(items), 'Rencana Belanja');
    if (added === undefined) return;
    setChecked(new Set());
    reloadPlan();
    // Produk yang ternyata sudah diurus di halaman lain (mis. HP kedua / tab lain) dilewati dan dijelaskan (Log Q-305)
    const skipped = items.length - added;
    toast.show(
      added
        ? `${added} produk dimasukkan ke Rencana Belanja.${skipped ? ` ${skipped} produk lain sudah ada di alur belanja.` : ''}`
        : 'Produk yang dicentang sudah ada di alur belanja (Rencana, Sedang Belanja, atau belum masuk stok).',
      added ? 'success' : 'info',
    );
  };

  const caption =
    shown.length === 0
      ? null
      : searching
        ? `${shown.length} produk cocok dengan “${query.trim()}”`
        : tab === 'semua'
          ? `${all.length} produk, urut nama`
          : // Stok Menipis: ajakan di kedua mode (keputusan pemilik 29/10/2026). Rencana Belanja mati: tidak ada
            // yang bisa dicentang, jadi tanpa keterangan
            rencanaOn
            ? 'Centang produk yang mau dimasukkan ke Rencana Belanja.'
            : null;

  const empty =
    all.length === 0 ? (
      <EmptyState
        icon="package-variant-closed"
        title="Belum ada produk"
        text="Tambahkan barang yang dijual di toko. Setelah itu barangnya bisa dipilih saat mencatat transaksi."
        action={
          tab === 'semua' ? (
            <AppButton label="Tambah Produk" icon="plus" onPress={addProduct} />
          ) : (
            <AppButton label="Buka Semua Produk" variant="secondary" icon="package-variant-closed" onPress={() => setTab('semua')} />
          )
        }
      />
    ) : tab === 'menipis' && menipisAll.length === 0 ? (
      <EmptyState icon="check-circle-outline" title="Semua stok aman" text="Tidak ada produk yang stoknya di bawah stok minimum." />
    ) : (
      <EmptyState
        icon="magnify-close"
        title="Produk tidak ditemukan"
        text={`Tidak ada ${tab === 'menipis' ? 'produk stok menipis' : 'produk'} dengan nama, kategori, atau barcode “${query.trim()}”. Periksa lagi ejaannya.`}
        action={<AppButton label="Hapus ketikan pencarian" variant="secondary" icon="close" onPress={() => setQuery('')} />}
      />
    );

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: t.screenBackground }]} edges={['left', 'right']}>
      {/* [+ Tambah] di header, bukan tombol melayang (pemilik 28/11/2026, Log Q-393): menambah jarang dibanding melihat daftar
          (ramai hanya di awal memakai aplikasi), dan tombol melayang menutupi isi baris terakhir yang terlihat. Daftar kosong
          tetap punya tombol besar di tengah */}
      <AppHeader
        title="Kelola Produk & Stok"
        onBack={() => router.back()}
        // Ada di kedua tab: isi header tetap sama saat tab diganti, supaya user tidak mencari tombol yang hilang-muncul (pemilik
        // 28/11/2026 sempat meminta hanya di Semua Produk, lalu dibatalkan; di header tombol ini tidak menutupi daftar)
        action={all.length > 0 ? { icon: 'plus', label: 'Tambah', accessibilityLabel: 'Tambah Produk', onPress: addProduct } : undefined}
      />

      {/* Bagian atas tetap: kolom cari dan tab selalu terlihat saat daftar digulir */}
      <View style={[contentStyle, { paddingHorizontal: size.screenGutter, paddingTop: searchSpace, paddingBottom: t.space.sm, gap: searchSpace }]}>
        <StoreLinkBanner />
        <SearchField value={query} onChangeText={setQuery} placeholder="Cari nama atau barcode" accessibilityLabel="Cari produk, nama atau barcode" />
        {/* Tab + keterangan jumlah rapat (8 dp), lebih rapat dari jarak antarbagian (pemilik 17/11/2026, Log Q-269) */}
        <View style={{ gap: t.space.sm }}>
          <Segmented<Tab>
            accessibilityLabel="Tab daftar produk"
            value={tab}
            options={[
              { value: 'semua', label: 'Semua Produk' },
              // Angka dalam lingkaran kecil, sama dengan tab Rencana Belanja (Log Q-257 c, Q-269)
              { value: 'menipis', label: 'Stok Menipis', count: menipisAll.length, a11y: `Stok Menipis, ${menipisAll.length} produk` },
            ]}
            onChange={setTab}
          />
          {/* Tanpa hasil: pesan di bawah sudah menjelaskan, baris keterangan tidak perlu */}
          {caption && (
            <AppText variant="caption" accessibilityLiveRegion="polite">
              {caption}
            </AppText>
          )}
        </View>
      </View>

      <PageList<Product>
        key={`${tab}-${columns}`}
        style={styles.flex}
        data={shown}
        numColumns={columns}
        keyExtractor={(product) => product.id}
        // Gambar pertama hanya sebanyak baris yang muat di layar HP; sisanya digambar sesudahnya. Bawaan FlatList 10 baris
        // membuat halaman terasa lambat dibuka (kinerja 31/10/2026; dokumentasi React Native "Optimizing FlatList
        // Configuration": initialNumToRender cukup untuk mengisi layar). Satu baris = 1 kartu (Klasik, Stok Menipis) atau
        // 2+ kartu grid (Modern, kartu lebih tinggi), jadi grid cukup 3 baris
        initialNumToRender={columns > 1 ? 3 : 6}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          contentStyle,
          {
            paddingHorizontal: size.screenGutter,
            paddingTop: t.space.xs,
            paddingBottom: endSpace,
            gap: tab === 'menipis' ? t.space.sm : gap,
          },
        ]}
        columnWrapperStyle={columns > 1 ? { gap } : undefined}
        ListHeaderComponent={
          tab === 'menipis' && rencanaOn && selectable.length > 0 ? (
            <View style={{ marginBottom: t.space.sm }}>
              <CheckRow
                title={allState === 'all' ? `Batalkan Pilih Semua (${selectable.length})` : `Pilih Semua (${selectable.length})`}
                state={allState === 'all' ? 'checked' : allState === 'some' ? 'mixed' : 'unchecked'}
                onToggle={toggleAll}
                accessibilityLabel={`Pilih semua ${selectable.length} produk yang tampil`}
              />
            </View>
          ) : undefined
        }
        renderItem={({ item }) => {
          if (tab === 'menipis') {
            const min = `Min ${formatStock({ unit: item.unit, stock: item.minStock })}`;
            const detail = `Stok ${formatStock(item)}  ·  ${min}`;
            // Hanya "Habis" yang ditandai (Q-34): paling mendesak; "Menipis" tidak perlu karena tabnya sudah Stok Menipis.
            // Ditulis merah di baris stok, bukan badge di baris sendiri (pemilik 17/11/2026, Log Q-267 b): ±28 dp per produk
            const out = stockStatus(item) === 'out';
            const stockLine = out ? <OutLine min={min} /> : detail;
            if (!rencanaOn) return <WarningRow title={item.name} subtitle={stockLine} out={out} detail={detail} />;
            // Sudah diurus di alur belanja (Log Q-305): tanda tempatnya, tidak bisa dicentang, ditekan → alasannya
            const block = planBlock(shoppingOf(item.id));
            return (
              <CheckRow
                title={item.name}
                subtitle={stockLine}
                state={checked.has(item.id) ? 'checked' : 'unchecked'}
                onToggle={block ? null : () => toggle(item.id)}
                trailing={block ? <StatusBadge kind={block.badge} /> : undefined}
                disabledReason={block?.reason}
                accessibilityLabel={`${item.name}. ${out ? 'Habis. ' : ''}${detail.replace('·', ',')}${block ? `. ${block.reason}` : ''}`}
              />
            );
          }
          const look = lookOf(item.category);
          return (
            <ProductCard
              name={item.name}
              category={item.category}
              price={formatPrice(item)}
              stock={`Stok: ${formatStock(item)}`}
              status={stockStatus(item)}
              icon={look.icon}
              photo={item.photo}
              tone={look.tone}
              onPress={() => setSelected(item)}
              style={columns > 1 ? { width: grid.itemWidth } : undefined}
            />
          );
        }}
        ListEmptyComponent={empty}
        ListFooterComponent={
          // Alat pratinjau: hanya di build pengembangan (Log Q-378)
          preview ? (
            <preview.ProdukPreview
              example={example}
              onExampleChange={(next) => {
                setExample(next);
                setRemovedExamples(new Set());
                setQuery('');
                setChecked(new Set());
              }}
              dbProducts={dbProducts}
              onProductsChanged={reloadProducts}
              onCleared={() => setChecked(new Set())}
            />
          ) : undefined
        }
        ListFooterComponentStyle={{ marginHorizontal: -size.screenGutter, marginTop: t.space.lg }}
      />

      {/* Tombol menempel di bawah (§1.3); nonaktif dengan alasan bila belum ada yang dicentang */}
      {showBar && (
        <View style={[styles.bar, { paddingHorizontal: gutter, paddingTop: t.panelPad, paddingBottom: insets.bottom + t.panelPad }]}>
          <AppButton
            label={`Masukkan ke Rencana Belanja (${checked.size})`}
            icon="clipboard-plus-outline"
            disabled={checked.size === 0}
            disabledReason="Centang dulu produk yang mau dimasukkan ke Rencana Belanja."
            // Petunjuk yang sama sudah tertulis di atas daftar, jadi alasan hanya muncul saat tombol ditekan; Klasik juga
            // (pemilik 17/11/2026, Log Q-267 c), bagian bawah yang tetap ±40 dp lebih pendek
            reasonBelow={false}
            onPress={addToPlan}
          />
        </View>
      )}

      {/* FAB hanya di tab Semua Produk dan bila sudah ada produk (kosong: tombol di tengah layar) */}

      <ActionSheet
        visible={!!selected}
        title={selected?.name ?? ''}
        onClose={() => setSelected(null)}
        actions={[
          { label: 'Edit Produk', icon: 'square-edit-outline', onPress: () => selected && editProduct(selected) },
          { label: 'Hapus Produk', icon: 'trash-can-outline', danger: true, onPress: () => selected && deleteProduct(selected) },
        ]}
      />

      {/* P-07 Hapus Produk (§1.7): arsip; riwayat tetap menampilkan namanya */}
      <ConfirmDialog
        visible={!!deleting && deleting.blockers.length === 0}
        danger
        title="Hapus Produk?"
        confirmLabel="Hapus"
        onCancel={() => setDeleting(null)}
        onConfirm={confirmDelete}
      >
        <AppText>{`“${deleting?.product.name ?? ''}” akan dihapus dari daftar produk. Riwayat transaksi dan laporan tetap tersimpan.`}</AppText>
      </ConfirmDialog>
      <ConfirmDialog visible={!!deleting && deleting.blockers.length > 0} title="Produk Belum Bisa Dihapus" onCancel={() => setDeleting(null)}>
        <AppText>{`“${deleting?.product.name ?? ''}” belum bisa dihapus karena:`}</AppText>
        {deleting?.blockers.map((b, i) => {
          const shortcut = BLOCKER_SHORTCUT[b.kind];
          return (
            <DialogReason
              key={b.kind}
              separated={i > 0}
              action={{
                label: shortcut.label,
                icon: shortcut.icon,
                onPress: () => {
                  const target = deleting?.product.id;
                  setDeleting(null);
                  // Produk di HP ini: halaman tempat masalahnya diselesaikan, produk itu disorot; produk contoh dijelaskan
                  if (example !== 'hp' || !target) toast.show(noBreak(`Contoh saja: ${shortcut.page}.`), 'info');
                  else if (b.kind === 'stok') router.navigate({ pathname: '/p09', params: { id: target } });
                  // Rencana Belanja bertab (Log Q-224): tab sesuai alasannya
                  else if (b.kind === 'rencana') router.navigate({ pathname: '/r01', params: { tab: 'rencana', sorot: target } });
                  else if (b.kind === 'sedang') router.navigate({ pathname: '/r01', params: { tab: 'sedang' } });
                  else router.navigate({ pathname: '/r01', params: { tab: 'riwayat' } });
                },
              }}
            >
              {b.text}
            </DialogReason>
          );
        })}
      </ConfirmDialog>
      {pin.element}
    </SafeAreaView>
  );
}

/** Baris stok produk Habis di Stok Menipis (Log Q-267 b): ikon + "Habis · Min 20 pcs" merah tebal, menggantikan badge. */
function OutLine({ min }: { min: string }) {
  return (
    <View style={[styles.outLine, { gap: 4 }]}>
      <Icon name="close-circle" size={16} color={colors.error} />
      <AppText variant="caption" num style={{ color: colors.error, fontFamily: fonts.bodyBold }}>
        {`Habis  ·  ${min}`}
      </AppText>
    </View>
  );
}

/** Baris Stok Menipis saat Rencana Belanja dimatikan (§1.9): peringatan saja, rata, tidak bisa ditekan. */
function WarningRow({ title, subtitle, out, detail }: { title: string; subtitle: ReactNode; out: boolean; detail: string }) {
  const { t } = useAppTheme();
  return (
    <View
      accessible
      accessibilityLabel={`${title}. ${out ? 'Habis. ' : ''}${detail.replace('·', ',')}`}
      style={[styles.warnRow, { gap: 2, paddingVertical: t.space.sm, paddingHorizontal: t.space.md, borderRadius: t.radius.field }]}
    >
      <AppText variant="bodyStrong">{title}</AppText>
      {typeof subtitle === 'string' ? (
        <AppText variant="caption" num color="onSurface">
          {subtitle}
        </AppText>
      ) : (
        subtitle
      )}
    </View>
  );
}

/** Keadaan kosong (§1.1): Klasik ikon polos tanpa ilustrasi (B.4); Modern ikon dalam lingkaran pastel. */
function EmptyState({ icon, title, text, action }: { icon: IconName; title: string; text: string; action?: ReactNode }) {
  const { mode, t } = useAppTheme();
  const klasik = mode === 'klasik';
  return (
    <View style={[styles.empty, { gap: t.space.md, paddingVertical: t.space.xl }]}>
      <View style={[styles.emptyIcon, !klasik && { backgroundColor: colors.primaryContainer, width: 96, height: 96, borderRadius: 999 }]}>
        <Icon name={icon} size={klasik ? 64 : 48} color={klasik ? colors.onSurfaceVariant : colors.onPrimaryContainer} />
      </View>
      <AppText variant="section" accessibilityRole="header" style={styles.center}>
        {title}
      </AppText>
      <AppText color="onSurfaceVariant" style={styles.center}>
        {text}
      </AppText>
      {action ? <View style={styles.stretch}>{action}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  empty: { alignItems: 'center' },
  emptyIcon: { alignItems: 'center', justifyContent: 'center' },
  center: { textAlign: 'center' },
  stretch: { alignSelf: 'stretch' },
  bar: { borderTopWidth: size.line, borderTopColor: colors.outlineVariant, backgroundColor: colors.surfaceContainerLowest },
  outLine: { flexDirection: 'row', alignItems: 'center' },
  warnRow: { minHeight: size.field, justifyContent: 'center', borderWidth: size.line, borderColor: colors.outlineVariant, backgroundColor: colors.surfaceContainerLowest },
});
