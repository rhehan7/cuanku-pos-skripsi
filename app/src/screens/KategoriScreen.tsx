import { router } from 'expo-router';
import { memo, useDeferredValue, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { preview } from '@/build/preview';
import { PageList } from '@/components/PageList';
import { AppButton } from '@/components/AppButton';
import { AppHeader } from '@/components/AppHeader';
import { AppText } from '@/components/AppText';
import { CategoryNameDialog } from '@/components/CategoryNameDialog';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Icon } from '@/components/Icon';
import { contentStyle, useScrollEndSpace, useSearchRowSpace } from '@/components/layout';
import { NameRow } from '@/components/NameRow';
import { SearchField } from '@/components/SearchField';
import { ActionSheet } from '@/components/Sheet';
import { StoreLinkBanner } from '@/components/StoreLinkBanner';
import { useToast } from '@/components/Toast';
import { useFocusData } from '@/components/useFocusData';
import { addCategory, archiveCategory, categoryProducts, listCategoryUsage, renameCategory, type CategoryUsage } from '@/db/kategori';
import { nameCharError } from '@/domain/produk-baru';
import { categoryInUse, categoryNameUnchanged, IN_USE_SHOWN, searchCategories, showCategorySearch } from '@/domain/kategori';
import { useAppTheme } from '@/theme/ThemeContext';
import { colors, size } from '@/theme/tokens';
import { useSafeSave } from '@/components/useSafeSave';


const usageText = (count: number) => (count > 0 ? `Dipakai ${count} produk` : 'Belum dipakai produk');

/**
 * P-12 Kelola Kategori (Fitur 1 §1.4, Log Q-37): dibuka dari bottom sheet Pilih kategori ([Ubah daftar kategori]) di
 * Tambah/Edit Produk, nanti juga dari Pengaturan Toko. Daftar kategori + jumlah produk; tekan kategori → action sheet
 * [Ubah Nama Kategori] / [Hapus Kategori] (pola sama dengan P-02); FAB [Tambah Kategori]. Hapus = arsip, hanya bila
 * tidak dipakai produk; yang masih dipakai → dialog berisi produknya, tiap produk membuka Edit Produk.
 */
export default function KategoriScreen() {
  const { mode, t } = useAppTheme();
  // Jarak di atas & bawah baris kolom cari (Log Q-491)
  const searchSpace = useSearchRowSpace();
  const klasik = mode === 'klasik';
  const toast = useToast();
  // Penyimpanan gagal (mis. memori HP penuh) → dijelaskan, isian tetap (Log Q-101 f)
  const safeSave = useSafeSave();
  // Kategori + jumlah produk: dibaca saat halaman dibuat dan setiap tampil lagi (mis. kembali dari Edit Produk setelah
  // memindah produk), tanpa kedipan "Belum ada kategori" dan tanpa menggambar ulang bila isinya sama (useFocusData)
  const endSpace = useScrollEndSpace();
  const [list, reloadList] = useFocusData(listCategoryUsage);
  const reload = () => {
    reloadList();
  };
  const [query, setQuery] = useState('');
  // Ketikan langsung tampil; daftar disaring sesudahnya (useDeferredValue, sama dengan kolom cari lain, Log Q-439)
  const searchQuery = useDeferredValue(query);
  const searching = searchQuery.trim() !== '';
  const shown = useMemo(() => searchCategories(list, searchQuery), [list, searchQuery]);
  const [selected, setSelected] = useState<CategoryUsage | null>(null);
  const [adding, setAdding] = useState<{ name: string; error: string | null } | null>(null);
  const [renaming, setRenaming] = useState<{ category: CategoryUsage; name: string; error: string | null } | null>(null);
  const [deleting, setDeleting] = useState<{ category: CategoryUsage; products: { id: string; name: string }[] } | null>(null);

  const gone = () => {
    reload();
    toast.show('Kategori ini sudah tidak ada (mungkin baru dihapus). Daftar sudah diperbarui.', 'info');
  };

  const saveNew = () => {
    if (!adding) return;
    const saveResult = safeSave(() => addCategory(adding.name, 'kelola'));
    if (!saveResult) return;
    if (!saveResult.ok) {
      setAdding({ ...adding, error: saveResult.error });
      return;
    }
    setAdding(null);
    reload();
    toast.show(`Kategori ${saveResult.category.name} ditambahkan.`, 'success');
  };

  const saveRename = () => {
    if (!renaming) return;
    // "Jangan pernah diam": nama sama → dijelaskan, dialog ditutup
    if (categoryNameUnchanged(renaming.category.name, renaming.name)) {
      setRenaming(null);
      toast.show('Nama kategori tidak berubah.', 'info');
      return;
    }
    const saveResult = safeSave(() => renameCategory(renaming.category.id, renaming.name));
    if (!saveResult) return;
    if (!saveResult.ok) {
      if ('missing' in saveResult) {
        setRenaming(null);
        gone();
      } else setRenaming({ ...renaming, error: saveResult.error });
      return;
    }
    setRenaming(null);
    reload();
    toast.show(`Nama kategori diubah menjadi ${saveResult.name}.`, 'success');
  };

  // Syarat hapus dibaca dari data terbaru: produk aktif di kategori ini
  const askDelete = (categoryUsage: CategoryUsage) => setDeleting({ category: categoryUsage, products: categoryProducts(categoryUsage.id) });
  const confirmDelete = () => {
    if (!deleting) return;
    const { category } = deleting;
    const saveResult = safeSave(() => archiveCategory(category.id));
    if (!saveResult) return;
    if (!saveResult.ok) {
      // Diperiksa ulang saat menulis: produk bisa saja baru dipindah ke kategori ini
      if ('productCount' in saveResult) setDeleting({ category, products: categoryProducts(category.id) });
      else {
        setDeleting(null);
        gone();
      }
      return;
    }
    setDeleting(null);
    reload();
    toast.show(`Kategori ${saveResult.name} dihapus.`, 'success');
  };

  const inUse = deleting && deleting.products.length > 0 ? categoryInUse(deleting.category.name, deleting.products.length) : null;

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: t.screenBackground }]} edges={['left', 'right']}>
      {/* [+ Tambah] di header, bukan tombol melayang (pemilik 28/11/2026, Log Q-393): menambah jarang dibanding melihat daftar
          (ramai hanya di awal memakai aplikasi), dan tombol melayang menutupi isi baris terakhir yang terlihat. Daftar kosong
          tetap punya tombol besar di tengah */}
      <AppHeader
        title="Kelola Kategori"
        onBack={() => router.back()}
        action={list.length > 0 ? { icon: 'plus', label: 'Tambah', accessibilityLabel: 'Tambah Kategori', onPress: () => setAdding({ name: '', error: null }) } : undefined}
      />
      {/* Bagian atas tetap: kolom cari (bila kategori lebih dari 8, Log Q-51) dan keterangan selalu terlihat */}
      <View style={[contentStyle, { paddingHorizontal: size.screenGutter, paddingTop: searchSpace, paddingBottom: t.space.sm, gap: searchSpace }]}>
        <StoreLinkBanner />
        {/* Kolom cari dan keterangan jumlah di bawahnya rapat (4 dp), satu kelompok (pemilik 06/12/2026, Log Q-495) */}
        <View style={{ gap: t.space.xs }}>
          {showCategorySearch(list.length, query) && (
            <SearchField value={query} onChangeText={setQuery} placeholder="Cari kategori" accessibilityLabel="Cari kategori" />
          )}
          {shown.length > 0 && (
            <AppText variant="caption" accessibilityLiveRegion="polite">
              {searching
                ? `${shown.length} kategori cocok dengan “${searchQuery.trim()}”`
                : `${list.length} kategori, urut nama.${klasik ? ' Tekan kategori untuk mengubah nama atau menghapusnya.' : ''}`}
            </AppText>
          )}
        </View>
      </View>
      <PageList<CategoryUsage>
        style={styles.flex}
        data={shown}
        keyExtractor={(category) => category.id}
        // Gambar pertama sebanyak baris yang muat di layar HP (aturan kinerja, sama dengan daftar lain)
        initialNumToRender={8}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[contentStyle, { paddingHorizontal: size.screenGutter, paddingTop: t.space.xs, paddingBottom: endSpace, gap: t.space.md }]}
        renderItem={({ item }) => <CategoryRow category={item} onSelect={setSelected} />}
        ListEmptyComponent={
          list.length === 0 ? (
            <View style={[styles.empty, { gap: t.space.md, paddingVertical: t.space.xl }]}>
              <Icon name="shape-outline" size={klasik ? 64 : 48} color={colors.onSurfaceVariant} />
              <AppText variant="section" accessibilityRole="header" style={styles.center}>
                Belum ada kategori
              </AppText>
              <AppText color="onSurfaceVariant" style={styles.center}>
                Kategori mengelompokkan produk, misalnya Sembako atau Minuman. Setiap produk perlu satu kategori.
              </AppText>
              <View style={styles.stretch}>
                <AppButton label="Tambah Kategori" icon="plus" onPress={() => setAdding({ name: '', error: null })} />
              </View>
            </View>
          ) : (
            <View style={[styles.empty, { gap: t.space.md, paddingVertical: t.space.xl }]}>
              <Icon name="magnify-close" size={klasik ? 64 : 48} color={colors.onSurfaceVariant} />
              <AppText variant="section" accessibilityRole="header" style={styles.center}>
                Kategori tidak ditemukan
              </AppText>
              <AppText color="onSurfaceVariant" style={styles.center}>
                {`Tidak ada kategori dengan nama “${searchQuery.trim()}”. Periksa lagi ejaannya, atau tambahkan sebagai kategori baru.`}
              </AppText>
              <View style={[styles.stretch, { gap: t.space.sm }]}>
                <AppButton label="Tambah sebagai kategori baru" icon="plus" onPress={() => setAdding({ name: query.trim(), error: null })} />
                <AppButton label="Hapus ketikan pencarian" variant="secondary" icon="close" onPress={() => setQuery('')} />
              </View>
            </View>
          )
        }
        ListFooterComponent={
          // Alat pratinjau: hanya di build pengembangan (Log Q-378)
          preview ? <preview.KategoriPreview onAdded={reload} /> : undefined
        }
        ListFooterComponentStyle={{ marginHorizontal: -size.screenGutter, marginTop: t.space.lg }}
      />


      <ActionSheet
        visible={!!selected}
        title={selected?.name ?? ''}
        onClose={() => setSelected(null)}
        actions={[
          { label: 'Ubah Nama Kategori', icon: 'square-edit-outline', onPress: () => selected && setRenaming({ category: selected, name: selected.name, error: null }) },
          { label: 'Hapus Kategori', icon: 'trash-can-outline', danger: true, onPress: () => selected && askDelete(selected) },
        ]}
      />

      <CategoryNameDialog
        visible={!!adding}
        title="Tambah kategori baru"
        confirmLabel="Simpan Kategori"
        value={adding?.name ?? ''}
        error={adding?.error ?? null}
        // Karakter yang tidak bisa dicetak langsung dijelaskan saat diketik (Log Q-59)
        onChange={(value) => setAdding({ name: value, error: nameCharError(value) })}
        onCancel={() => setAdding(null)}
        onConfirm={saveNew}
      />

      <CategoryNameDialog
        visible={!!renaming}
        title="Ubah nama kategori"
        confirmLabel="Simpan"
        value={renaming?.name ?? ''}
        error={renaming?.error ?? null}
        // Semua produk di kategori ini ikut memakai nama baru (§1.4)
        message={renaming && renaming.category.productCount > 0 ? `Nama baru langsung dipakai di ${renaming.category.productCount} produk.` : undefined}
        onChange={(value) => renaming && setRenaming({ ...renaming, name: value, error: nameCharError(value) })}
        onCancel={() => setRenaming(null)}
        onConfirm={saveRename}
      />

      <ConfirmDialog
        visible={!!deleting && deleting.products.length === 0}
        danger
        title="Hapus Kategori?"
        confirmLabel="Hapus"
        onCancel={() => setDeleting(null)}
        onConfirm={confirmDelete}
      >
        <AppText>{`“${deleting?.category.name ?? ''}” akan dihapus dari daftar kategori.`}</AppText>
      </ConfirmDialog>

      {/* Masih dipakai: produknya ditampilkan, tiap produk membuka Edit Produk untuk mengganti kategorinya */}
      <ConfirmDialog visible={!!inUse} title="Kategori Belum Bisa Dihapus" onCancel={() => setDeleting(null)}>
        <AppText>{inUse?.message ?? ''}</AppText>
        {deleting?.products.slice(0, IN_USE_SHOWN).map((product) => (
          <AppButton
            key={product.id}
            label={`Edit ${product.name}`}
            variant="secondary"
            icon="square-edit-outline"
            onPress={() => {
              setDeleting(null);
              router.navigate({ pathname: '/p06', params: { id: product.id } });
            }}
          />
        ))}
        {inUse?.more ? <AppText variant="caption">{inUse.more}</AppText> : null}
      </ConfirmDialog>
    </SafeAreaView>
  );
}

/** Baris kategori: nama + jumlah produk. memo: tidak digambar ulang saat hasil cari berubah. */
const CategoryRow = memo(function CategoryRow({ category, onSelect }: { category: CategoryUsage; onSelect: (category: CategoryUsage) => void }) {
  return <NameRow name={category.name} detail={usageText(category.productCount)} onPress={() => onSelect(category)} />;
});

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  empty: { alignItems: 'center' },
  center: { textAlign: 'center' },
  stretch: { alignSelf: 'stretch' },
});
