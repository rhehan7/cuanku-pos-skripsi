import { router, useNavigation } from 'expo-router';
import { useEffect, useEffectEvent, useState, type ComponentProps } from 'react';
import { View } from 'react-native';

import { addCategory, listCategories } from '@/db/kategori';
import { searchCategories, showCategorySearch } from '@/domain/kategori';
import { formatPackageSize, type PricePackage } from '@/domain/harga-paket';
import { nameCharError } from '@/domain/produk-baru';
import { formatRupiah } from '@/domain/rupiah';
import type { ProductUnit } from '@/domain/produk';
import { useAppTheme } from '@/theme/ThemeContext';
import { AppButton } from './AppButton';
import { AppText } from './AppText';
import { CategoryNameDialog } from './CategoryNameDialog';
import { Field } from './Field';
import { ChoiceLabel } from './FieldLabel';
import { PickerField } from './PickerField';
import { RupiahField } from './RupiahField';
import { newScanKey, takeScanResult } from './scanHandoff';
import { Segmented } from './Segmented';
import { useToast } from './Toast';
import { useFocusData } from './useFocusData';
import { useSafeSave } from './useSafeSave';

/** Bagian form produk yang sama di Tambah Produk (P-04) dan Edit Produk (P-06), Fitur 1 §1.4 / §1.6. */

/**
 * Kategori: bottom sheet "Pilih kategori" + [Tambah kategori baru] → dialog Nama kategori, [Ubah daftar kategori] → Kelola
 * Kategori (P-12). Kategori baru langsung tersimpan di HP dan terpilih; nama yang sudah ada ditolak. Daftar dimuat ulang
 * setiap halaman tampil lagi (mis. kembali dari P-12); kategori terpilih yang ternyata sudah dihapus dikosongkan + dijelaskan.
 */
export function CategoryField({ value, onChange, error }: { value: string | null; onChange: (id: string | null) => void; error?: string }) {
  const { mode } = useAppTheme();
  const klasik = mode === 'klasik';
  const toast = useToast();
  // Penyimpanan gagal (mis. memori HP penuh) → dijelaskan, isian tetap (Log Q-101 f)
  const safeSave = useSafeSave();
  // Daftar kategori dibaca ulang setiap halaman tampil lagi (mis. kembali dari Kelola Kategori), tanpa menggambar ulang
  // bila isinya sama (useFocusData)
  const [categories, reloadCategories] = useFocusData(listCategories);
  const [newCategory, setNewCategory] = useState<{ name: string; error: string | null } | null>(null);

  // Kategori terpilih ternyata sudah dihapus (lewat Kelola Kategori saat form masih terbuka) → kosongkan + jelaskan.
  // Diperiksa saat halaman tampil lagi lewat pendengar "focus" (lebih ringan dari useFocusEffect, Log bagian 5
  // 02/11/2026); useEffectEvent membaca pilihan terbaru tanpa memasang ulang pendengarnya.
  const checkGone = useEffectEvent(() => {
    if (value && !listCategories().some((category) => category.id === value)) {
      onChange(null);
      toast.show('Kategori yang dipilih sudah dihapus. Pilih kategori lagi.', 'info');
    }
  });
  const navigation = useNavigation();
  useEffect(() => navigation.addListener('focus', () => checkGone()), [navigation]);

  const saveCategory = () => {
    if (!newCategory) return;
    const result = safeSave(() => addCategory(newCategory.name));
    if (!result) return;
    if (!result.ok) {
      setNewCategory({ ...newCategory, error: result.error });
      return;
    }
    reloadCategories();
    onChange(result.category.id);
    setNewCategory(null);
    toast.show(`Kategori ${result.category.name} ditambahkan dan dipilih.`, 'success');
  };

  return (
    <>
      <PickerField<string>
        label="Kategori"
        required
        placeholder="Pilih kategori"
        sheetTitle="Pilih kategori"
        options={categories.map((category) => ({ value: category.id, label: category.name }))}
        value={value}
        onChange={onChange}
        // Kolom cari bila kategori lebih dari 8 (Log Q-51); tidak ketemu → [Tambah kategori baru] berisi ketikannya
        search={{
          placeholder: 'Cari kategori',
          show: showCategorySearch,
          filter: (opts, query) => searchCategories(opts.map((option) => ({ ...option, name: option.label })), query),
          empty: (query) => (query ? `Tidak ada kategori “${query}”. Tekan Tambah kategori baru untuk membuatnya.` : 'Belum ada kategori. Tekan Tambah kategori baru untuk membuatnya.'),
          // Keterangan (pemilik 31/10/2026, Log Q-53): belum mengetik, Klasik hanya cara memakai (jumlah kategori tidak
          // dibutuhkan user); saat mencari, jumlah hasil (+ cara memilih di Klasik)
          hint: (shownCount, _total, query) =>
            query
              ? `${shownCount} kategori cocok dengan “${query}”.${klasik ? ' Tekan kategori untuk memilihnya.' : ''}`
              : klasik
                ? 'Ketik nama untuk mencari, atau pilih langsung dari daftar di bawah.'
                : '',
        }}
        // Dulu kedua tombol bergaris sama (Log Q-53); sejak 08/11/2026 [Tambah kategori baru] tombol utama (Log Q-123)
        footerActions={[
          // [Tambah kategori baru] tombol utama: lebih sering dipakai daripada [Ubah daftar kategori], sama dengan [Tambah
          // Pelanggan] di Pilih Pelanggan (pemilik 08/11/2026, Log Q-123; menggantikan Q-53 "kedua tombol bergaris")
          { label: 'Tambah kategori baru', icon: 'plus', primary: true, onPress: (query) => setNewCategory({ name: query, error: null }) },
          { label: 'Ubah daftar kategori', icon: 'square-edit-outline', onPress: () => router.navigate('/p12') },
        ]}
        error={error}
      />
      <CategoryNameDialog
        visible={!!newCategory}
        title="Tambah kategori baru"
        confirmLabel="Simpan Kategori"
        value={newCategory?.name ?? ''}
        error={newCategory?.error ?? null}
        // Karakter yang tidak bisa dicetak langsung dijelaskan saat diketik (Log Q-59)
        onChange={(value) => setNewCategory({ name: value, error: nameCharError(value) })}
        onCancel={() => setNewCategory(null)}
        onConfirm={saveCategory}
      />
    </>
  );
}

/**
 * Satuan pcs/berat. `locked` = alasan terkunci (Edit Produk, produk sudah/pernah punya stok): tampil sebagai kolom terkunci
 * 🔒 dengan alasan itu, karena angka stok dan harga yang sudah tercatat tidak bisa dipindah antara pcs dan berat (§1.4).
 */
export function UnitField({ value, onChange, locked }: { value: ProductUnit; onChange: (unit: ProductUnit) => void; locked?: string | null }) {
  const { mode, t } = useAppTheme();
  const klasik = mode === 'klasik';
  if (locked) {
    return (
      <Field
        label="Satuan"
        value={value === 'kg' ? 'berat (kg atau gram)' : 'pcs'}
        state="locked"
        message={locked}
      />
    );
  }
  return (
    <View style={{ gap: t.space.xs }}>
      <ChoiceLabel label="Satuan" required />
      <Segmented<ProductUnit>
        accessibilityLabel="Satuan produk"
        value={value}
        onChange={onChange}
        options={[
          { value: 'pcs', label: 'pcs', a11y: 'pcs, dijual per buah atau bungkus' },
          { value: 'kg', label: 'berat', a11y: 'berat, ditimbang dalam kilogram atau gram' },
        ]}
      />
      {klasik && <AppText variant="caption">pcs = dijual per buah/bungkus. Berat = ditimbang (kg atau gram).</AppText>}
    </View>
  );
}

/**
 * Pengaturan Harga (§1.5): daftar harga paket yang sudah diatur + tombol ke P-05. Tombol baru bisa dipakai setelah
 * Harga Jual diisi, karena harga paket dibandingkan dengan harga eceran (tombol nonaktif menjelaskan alasannya).
 */
export function PackagePriceBlock({ unit, basePrice, packages, error, onOpen }: { unit: ProductUnit; basePrice: number; packages: readonly PricePackage[]; error?: string; onOpen: () => void }) {
  const { t } = useAppTheme();
  return (
    <View style={{ gap: t.space.xs }}>
      <AppText variant="bodyStrong">Pengaturan Harga</AppText>
      {packages.length ? (
        <AppText variant="caption" color="onSurface" num>
          {packages.map((pricePackage) => `${formatPackageSize(unit, pricePackage.size)} ${formatRupiah(pricePackage.price)}`).join(' · ')}
        </AppText>
      ) : (
        // Contoh mengikuti satuan: paket pcs per jumlah, paket berat per takaran (§1.5)
        <AppText variant="caption">{unit === 'kg' ? 'Opsional: harga paket, misalnya ¼ kg Rp8.000.' : 'Opsional: harga paket, misalnya 10 pcs Rp18.000.'}</AppText>
      )}
      {error ? (
        <AppText variant="caption" color="error">
          {error}
        </AppText>
      ) : null}
      <AppButton
        label={packages.length ? 'Ubah harga paket' : 'Atur harga paket'}
        variant="secondary"
        icon="tag-multiple-outline"
        disabled={basePrice <= 0}
        disabledReason="Isi Harga Jual dulu, karena harga paket dibandingkan dengan harga eceran."
        onPress={onOpen}
      />
    </View>
  );
}

/** Props kolom Barcode dari `useKeypadForm` (`form.rupiahProps('barcode')`, kolom ber-`unit: 'kode'`). */
export type BarcodeFieldProps = Pick<ComponentProps<typeof RupiahField>, 'entry' | 'active' | 'onPress' | 'onClear'>;

/**
 * Barcode: diketik lewat Keypad Kode (hanya angka, 0 di depan tetap; pemilik 11/12/2026, Log Q-532) atau [Scan barcode] →
 * kamera (T-02), hasilnya mengisi kolom saat form tampil lagi. Keterangan mengajak memakai Scan (Log Q-38).
 */
export function BarcodeBlock({ field, onScanned, error }: { field: BarcodeFieldProps; onScanned: (code: string) => void; error?: string }) {
  const { t } = useAppTheme();
  const navigation = useNavigation();
  const [scanKey] = useState(newScanKey);
  // Dibaca lewat useEffectEvent: pendengar tidak perlu dipasang ulang saat halaman memberi fungsi baru di setiap render
  const putScanned = useEffectEvent((code: string) => onScanned(code));
  // Barcode yang terbaca di halaman Scan diambil saat form tampil lagi (pendengar "focus" biasa, kinerja 02/11/2026)
  useEffect(
    () =>
      navigation.addListener('focus', () => {
        const code = takeScanResult(scanKey);
        if (code) putScanned(code);
      }),
    [navigation, scanKey],
  );
  return (
    <View style={{ gap: t.space.sm }}>
      <RupiahField
        kind="kode"
        label="Barcode"
        placeholder="Contoh: 8991002101234"
        {...field}
        error={!!error}
        message={error ?? 'Opsional. Tekan Scan barcode untuk memindai pakai kamera, atau ketik angka yang ada di bawah garis barcode.'}
      />
      <AppButton
        label="Scan barcode"
        variant="secondary"
        icon="barcode-scan"
        onPress={() => router.navigate({ pathname: '/t02', params: { untuk: 'produk', kunci: scanKey } })}
      />
    </View>
  );
}
