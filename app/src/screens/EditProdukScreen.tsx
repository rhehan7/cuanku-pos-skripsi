import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppButton } from '@/components/AppButton';
import { backLabel } from '@/components/backLabel';
import { AppHeader } from '@/components/AppHeader';
import { AppText } from '@/components/AppText';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Field } from '@/components/Field';
import { InfoText } from '@/components/InfoText';
import { JumlahField } from '@/components/JumlahField';
import { type Amount, amountToQty, KeypadFormScroll, useKeypadForm } from '@/components/KeypadForm';
import { ProductPhotoField } from '@/components/PhotoPicker';
import { BarcodeBlock, CategoryField, PackagePriceBlock, UnitField } from '@/components/ProductFormParts';
import { ProductMissing } from '@/components/ProductMissing';
import { RupiahField } from '@/components/RupiahField';
import { StoreLinkBanner } from '@/components/StoreLinkBanner';
import { useToast } from '@/components/Toast';
import { openPackageDraft } from '@/components/packageDraft';
import { usePackageDraft } from '@/components/usePackageDraft';
import { useFocusData } from '@/components/useFocusData';
import { useLeaveGuard } from '@/components/useLeaveGuard';
import { deletePhoto } from '@/db/foto';
import { shoppingPlaces } from '@/db/belanja';
import { getProduct, listProducts, setProductPhoto, takenValues, updateProduct } from '@/db/produk';
import { extremePriceChange, isBelowCost, sellBelowCostMessage, showBelowCost } from '@/domain/harga';
import { samePackages } from '@/domain/harga-paket';
import { emptyEntry, gramToEntryText } from '@/domain/jumlah';
import { averageCostRoundingNote } from '@/domain/pembulatan-modal';
import { formatStock, sortByName, type ProductUnit } from '@/domain/produk';
import { liveDraftErrors } from '@/domain/produk-baru';
import { averageCost, editChanged, toDraft, unitLocked, unitLockReason, validateEditProduct, type EditProductDraft, type StoredProduct } from '@/domain/produk-edit';
import { formatRupiah, rupiahValue } from '@/domain/rupiah';
import { useAppTheme } from '@/theme/ThemeContext';
import { colors, size } from '@/theme/tokens';
import { useOwnerPin } from '@/components/useOwnerPin';
import { useSafeSave } from '@/components/useSafeSave';

type FieldId = 'hargaJual' | 'stokMin' | 'barcode';

/** Angka tersimpan dibuka sebagai "angka lama tersorot" (K-02b mode ubah): ketikan pertama menggantinya. */
function initialAmounts(storedProduct: StoredProduct): Record<FieldId, Amount> {
  return {
    hargaJual: { entry: { text: String(storedProduct.price), replace: true }, unit: 'rupiah' },
    // Berat dibuka dalam kg (5.500 gram → 5,5; §1.6)
    stokMin: { entry: { text: storedProduct.unit === 'kg' ? gramToEntryText(storedProduct.minStock, 'kg') : String(storedProduct.minStock), replace: true }, unit: storedProduct.unit === 'kg' ? 'kg' : 'pcs' },
    // Barcode lewat Keypad Kode (Log Q-532); yang tersimpan tersorot seperti kolom lain, ketikan pertama menggantinya
    barcode: { entry: { text: storedProduct.barcode ?? '', replace: !!storedProduct.barcode }, unit: 'kode' },
  };
}

/**
 * P-06 Edit Produk (Fitur 1 §1.6), dibuka dari action sheet P-02 (`/p06?id=…`). Tanpa id (dari Pratinjau): produk
 * pertama di HP ini. Produk tidak ada / sudah dihapus → penjelasan + kembali ke Kelola Produk.
 */
export default function EditProdukScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const [product] = useState(() => {
    const target = id ?? sortByName(listProducts())[0]?.id;
    return target ? getProduct(target) : null;
  });
  return product ? <EditForm key={product.id} product={product} /> : <ProductMissing title="Edit Produk" emptyHint="Tambahkan produk dulu di Kelola Produk & Stok, lalu tekan kartu produknya untuk mengedit." hasId={!!id} />;
}

function EditForm({ product: opened }: { product: StoredProduct }) {
  const { mode, t } = useAppTheme();
  // Persediaan dibaca ulang saat halaman tampil lagi (mis. kembali dari Sesuaikan Stok); isian form tetap seperti diketik
  const loadStored = useCallback(() => getProduct(opened.id), [opened.id]);
  const [stored] = useFocusData(loadStored);
  const loadShopping = useCallback(() => shoppingPlaces(opened.id), [opened.id]);
  const [shopping] = useFocusData(loadShopping);
  const product = stored ?? opened;
  // Stok/persediaan berubah sejak halaman dibuka = sudah disimpan lewat Sesuaikan Stok
  const stockSaved = product.stock !== opened.stock || product.inventoryValue !== opened.inventoryValue;
  const klasik = mode === 'klasik';
  const toast = useToast();
  // Penyimpanan gagal (mis. memori HP penuh) → dijelaskan, isian tetap (Log Q-101 f)
  const safeSave = useSafeSave();
  // Ubah harga jual / harga paket meminta PIN pemilik bila menyala (Log Q-172)
  const pin = useOwnerPin();
  const form = useKeypadForm(initialAmounts(product));
  const original = toDraft(product);
  const [name, setName] = useState(product.name);
  const [categoryId, setCategoryId] = useState<string | null>(product.categoryId);
  const [unit, setUnit] = useState<ProductUnit>(product.unit);
  // Foto produk (Log Q-104): ganti/hapus baru berlaku saat disimpan, sama dengan isian lain
  const [photo, setPhoto] = useState<string | null>(product.photo ?? null);
  // Foto baru yang belum tersimpan (diisi di penanganan event): dibuang filenya bila tidak jadi disimpan
  const unsavedPhoto = useRef<string | null>(null);
  useEffect(() => {
    const pending = unsavedPhoto;
    return () => deletePhoto(pending.current);
  }, []);
  const changePhoto = (next: string | null) => {
    deletePhoto(unsavedPhoto.current);
    unsavedPhoto.current = next;
    setPhoto(next);
  };
  const [submitted, setSubmitted] = useState(false);
  // Konfirmasi harga di bawah modal; `then`: sesudah disimpan kembali ke Kelola Produk, atau lanjut ke Sesuaikan Stok
  const [confirmRugi, setConfirmRugi] = useState<null | 'leave' | 'adjust'>(null);
  // Konfirmasi harga berubah jauh (salah ketik angka nol, Log Q-101 e), sebelum konfirmasi harga di bawah modal
  const [confirmExtreme, setConfirmExtreme] = useState<null | 'leave' | 'adjust'>(null);
  // Dialog "Simpan perubahan dulu?" sebelum [Sesuaikan Stok] (§1.6)
  const [askSave, setAskSave] = useState(false);
  const [taken, setTaken] = useState(() => takenValues(product.id));

  // Harga paket (P-05): dititipkan ke halaman Pengaturan Harga lalu diambil lagi saat form ini tampil kembali
  const { packages, setPackages, draftKey } = usePackageDraft(() => product.packages ?? []);

  // Alur belanja ikut mengunci Satuan (audit menyeluruh 10/12/2026); dibaca bersama data produk saat halaman tampil
  const lockState = { ...product, shopping };
  const locked = unitLocked(lockState);
  const amt = form.amounts;
  const minText = amt.stokMin.entry.text;
  const minStock = minText === '' ? null : amountToQty(unit, amt.stokMin);
  const price = rupiahValue(amt.hargaJual.entry.text);
  const barcode = amt.barcode.entry.text;
  // Hasil [Scan barcode] mengisi kolom Barcode (kolom berkeypad, Log Q-532)
  const putBarcode = (code: string) => form.setAmounts((a) => ({ ...a, barcode: { entry: { text: code, replace: false }, unit: 'kode' } }));
  const draft: EditProductDraft = { name, categoryId, unit, price, minStock, barcode, packages };
  // Sebelum [Simpan]: hanya karakter nama/barcode yang salah, langsung saat diketik (Log Q-59); sesudahnya semua kolom
  const errors = submitted ? validateEditProduct(draft, taken) : liveDraftErrors(draft);
  const per = `/${unit}`;
  const avgCost = averageCost(product);
  // Harga jual di bawah Harga Modal (C.5, Edit Produk): langsung terlihat; selama Harga Jual masih diketik, baru tampil
  // bila digitnya sudah sebanyak Harga Modal (pemilik 04/11/2026, Log Q-96)
  const rugi = avgCost !== null && showBelowCost(price, avgCost, form.active === 'hargaJual');
  const photoChanged = photo !== (product.photo ?? null);
  // Ada perubahan yang belum disimpan: isian produk atau foto
  const changed = editChanged(original, draft) || photoChanged;
  const leave = useLeaveGuard(changed, 'Perubahan produk ini belum disimpan dan akan hilang.');

  const changeUnit = (to: ProductUnit) => {
    if (to === unit) return;
    setUnit(to);
    // Stok Minimum tidak bisa dipindah antara pcs dan berat, jadi dikosongkan dan diberitahukan
    form.setAmounts((a) => ({ ...a, stokMin: { entry: emptyEntry, unit: to === 'kg' ? 'kg' : 'pcs' } }));
    // Ukuran harga paket juga tidak bisa dipindah antar satuan, jadi ikut dikosongkan
    const hadPackages = packages.length > 0;
    setPackages([]);
    toast.show(
      `Satuan diganti ke ${to === 'kg' ? 'berat' : 'pcs'}. Stok Minimum${hadPackages ? ' dan harga paket' : ''} dikosongkan, isi lagi dalam ${to === 'kg' ? 'kg atau gram' : 'pcs'}.`,
      'info',
    );
  };

  const goAdjust = () => router.navigate({ pathname: '/p09', params: { id: product.id } });

  /** Simpan ke database; `then` = 'leave' kembali ke halaman asal, 'adjust' lanjut ke Sesuaikan Stok (form tetap di sini). */
  const doSave = (then: 'leave' | 'adjust') => {
    // PIN diminta paling akhir, setelah semua konfirmasi harga, tepat sebelum menulis
    const priceChanged = draft.price !== original.price || !samePackages(original.packages ?? [], draft.packages ?? []);
    if (priceChanged) pin.guard('untuk mengubah harga', () => writeSave(then));
    else writeSave(then);
  };
  const writeSave = (then: 'leave' | 'adjust') => {
    // Hanya foto yang berubah: data produk tidak perlu ditulis ulang
    const saveResult = safeSave(() => (editChanged(original, draft) ? updateProduct(product.id, draft) : { ok: true as const, name: product.name }));
    if (!saveResult) return;
    if (!saveResult.ok) {
      if ('missing' in saveResult) {
        toast.show('Produk ini sudah tidak ada di HP ini (mungkin baru dihapus). Perubahan tidak disimpan.', 'error');
        router.back();
        return;
      }
      setTaken(takenValues(product.id));
      toast.show('Ada kolom yang belum benar. Lihat tulisan merah di bawah kolomnya.', 'error');
      return;
    }
    if (photoChanged && safeSave(() => setProductPhoto(product.id, photo))) {
      // Foto lama tidak dipakai lagi setelah foto baru / penghapusan tersimpan
      if (product.photo && product.photo !== photo) deletePhoto(product.photo);
      unsavedPhoto.current = null;
    }
    toast.show(`Perubahan produk ${saveResult.name} disimpan.`, 'success');
    if (then === 'leave') leave.leaveAfterSave();
    else goAdjust();
  };

  /** Isian benar? Bila belum, kolomnya ditandai dan dijelaskan. */
  const validOrExplain = () => {
    setSubmitted(true);
    if (Object.keys(validateEditProduct(draft, taken)).length) {
      toast.show('Ada kolom yang belum benar. Lihat tulisan merah di bawah kolomnya.', 'error');
      return false;
    }
    return true;
  };

  // Harga di bawah modal → tanya dulu (C.5), lalu simpan
  const saveAfterExtreme = (then: 'leave' | 'adjust') => {
    if (avgCost !== null && isBelowCost(price, avgCost)) setConfirmRugi(then);
    else doSave(then);
  };
  // Urutan konfirmasi: harga berubah jauh (bila juga di bawah modal, digabung dalam dialog yang sama) → harga di bawah
  // modal → simpan
  const saveThen = (then: 'leave' | 'adjust') => {
    if (extremePriceChange(original.price, price)) setConfirmExtreme(then);
    else saveAfterExtreme(then);
  };

  /*
   * [Sesuaikan Stok] dengan isian yang belum disimpan → "Simpan perubahan dulu?" (§1.6): stok disimpan langsung di
   * halaman Sesuaikan Stok, jadi isian produk yang belum disimpan harus diputuskan dulu supaya tidak tercampur.
   */
  const openAdjust = () => {
    form.close();
    if (changed) setAskSave(true);
    else goAdjust();
  };
  // [Buang Perubahan]: isian kembali seperti tersimpan, lalu ke Sesuaikan Stok
  const discardAndAdjust = () => {
    setAskSave(false);
    setName(product.name);
    setCategoryId(product.categoryId);
    setUnit(product.unit);
    setPackages(product.packages ?? []);
    // Foto kembali ke yang tersimpan; foto baru yang belum disimpan dibuang (foto tersimpan bukan "belum tersimpan")
    deletePhoto(unsavedPhoto.current);
    unsavedPhoto.current = null;
    setPhoto(product.photo ?? null);
    form.setAmounts(initialAmounts(product));
    setSubmitted(false);
    goAdjust();
  };
  const saveAndAdjust = () => {
    setAskSave(false);
    if (validOrExplain()) saveThen('adjust');
  };

  const save = () => {
    form.close();
    if (!validOrExplain()) return;
    if (!changed) {
      // Stok sudah diubah lewat Sesuaikan Stok (tersimpan di sana) dan isian lain tetap: [Simpan Perubahan] dianggap selesai,
      // kembali ke halaman sebelumnya seperti simpan biasa (pemilik 05/11/2026)
      if (stockSaved) {
        toast.show(`Perubahan stok ${product.name} sudah tersimpan.`, 'success');
        leave.leaveAfterSave();
        return;
      }
      // "Jangan pernah diam": tidak ada yang diubah → dijelaskan, tetap di halaman ini
      toast.show(`Belum ada yang diubah. Ubah isian dulu, atau tekan ${backLabel(klasik)}.`, 'info');
      return;
    }
    saveThen('leave');
  };

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: t.screenBackground }]} edges={['left', 'right']}>
      <AppHeader title="Edit Produk" onBack={() => router.back()} />
      <KeypadFormScroll form={form}>
        <View style={{ paddingHorizontal: size.screenGutter, paddingTop: t.space.md, gap: t.space.lg }}>
          <StoreLinkBanner />

          <ProductPhotoField photo={photo} onChange={changePhoto} />

          {/* Urutan sama dengan Tambah Produk (Log Q-46): Stok Minimum, lalu kartu Persediaan menempati tempat Stok Saat
              Ini + Harga Beli, lalu Harga Jual (Harga Modal di kartu tepat di atasnya), Barcode */}
          <Field
            label="Nama Produk"
            required
            value={name}
            onChangeText={setName}
            placeholder="Contoh: Kopi ABC Susu"
            state={errors.name ? 'error' : 'normal'}
            message={errors.name}
            inputProps={{ autoCapitalize: 'words' }}
          />
          <CategoryField value={categoryId} onChange={setCategoryId} error={errors.category} />
          <UnitField value={unit} onChange={changeUnit} locked={locked ? unitLockReason(lockState) : null} />
          <View ref={form.fieldRef('stokMin')}>
            <JumlahField
              label="Stok Minimum"
              required
              error={!!errors.minStock}
              message={errors.minStock ?? 'Batas pengingat Stok Menipis. Isi 0 bila tidak perlu pengingat.'}
              {...form.fieldProps('stokMin')}
            />
          </View>
          <Inventory product={product} avgCost={avgCost} onAdjust={openAdjust} />
          <View ref={form.fieldRef('hargaJual')}>
            <RupiahField
              label="Harga Jual"
              required
              suffix={per}
              error={rugi || !!errors.price}
              message={
                rugi && avgCost !== null
                  ? sellBelowCostMessage(price, avgCost, per)
                  : (errors.price ?? (klasik ? 'Harga baru hanya berlaku untuk transaksi berikutnya.' : undefined))
              }
              {...form.rupiahProps('hargaJual')}
            />
          </View>
          <PackagePriceBlock
            unit={unit}
            basePrice={price}
            packages={packages}
            error={errors.packages}
            onOpen={() => {
              openPackageDraft(draftKey, {
                productName: name.trim() || product.name,
                unit,
                basePrice: price,
                packages,
                saveLabel: 'Simpan Perubahan',
                stockValue: product.stock > 0 && product.inventoryValue > 0 ? { value: product.inventoryValue, stock: product.stock } : null,
              });
              router.navigate({ pathname: '/p05', params: { draft: draftKey } });
            }}
          />
          <View ref={form.fieldRef('barcode')}>
            <BarcodeBlock field={form.rupiahProps('barcode')} onScanned={putBarcode} error={errors.barcode} />
          </View>

          <View style={{ marginTop: t.space.sm, marginBottom: t.space.lg }}>
            <AppButton label="Simpan Perubahan" icon="check" onPress={save} />
          </View>
        </View>
      </KeypadFormScroll>

      {/* Harga berubah jauh dari harga tersimpan (Log Q-101 e); digambar hanya saat dibuka */}
      {confirmExtreme && (
        <ConfirmDialog
          visible
          title="Harga berubah jauh"
          confirmLabel="Tetap simpan"
          cancelLabel="Periksa lagi"
          onCancel={() => setConfirmExtreme(null)}
          onConfirm={() => {
            const then = confirmExtreme;
            setConfirmExtreme(null);
            // Pertanyaan jual rugi sudah ikut di dialog ini (lihat di bawah), jadi langsung disimpan
            doSave(then);
          }}
        >
          <AppText num>{extremePriceChange(original.price, price, per) ?? ''}</AppText>
          {/* Harga yang berubah jauh sering sekaligus di bawah modal (mis. nol kurang satu). Keduanya digabung dalam satu
              dialog supaya user tidak menekan [Tetap simpan] dua kali untuk satu angka (pemilik 05/11/2026) */}
          {avgCost !== null && isBelowCost(price, avgCost) ? (
            <>
              <AppText num>{sellBelowCostMessage(price, avgCost, per)}</AppText>
              <AppText>Kalau harganya memang benar dan sengaja dijual rugi (misalnya cuci gudang), perubahan tetap bisa disimpan.</AppText>
            </>
          ) : (
            <AppText>Kalau harganya memang benar, perubahan tetap bisa disimpan.</AppText>
          )}
        </ConfirmDialog>
      )}

      {/* Harga jual di bawah Harga Modal (C.5), dialog K-05a */}
      <ConfirmDialog
        visible={confirmRugi !== null}
        title="Harga modal lebih mahal dari harga jual"
        confirmLabel="Tetap simpan"
        cancelLabel="Periksa lagi"
        onCancel={() => setConfirmRugi(null)}
        onConfirm={() => {
          const then = confirmRugi ?? 'leave';
          setConfirmRugi(null);
          doSave(then);
        }}
      >
        {avgCost !== null && <AppText>{sellBelowCostMessage(price, avgCost, per)}</AppText>}
        <AppText>Kalau memang sengaja dijual rugi (misalnya cuci gudang), perubahan tetap bisa disimpan.</AppText>
      </ConfirmDialog>

      {/* §1.6: isian belum disimpan lalu [Sesuaikan Stok] ditekan. Kembali HP / di luar dialog = Batal. Digambar hanya
          saat dibuka (dialog tersembunyi tetap menambah elemen tampilan) */}
      {askSave && (
      <ConfirmDialog
        visible
        title="Simpan perubahan dulu?"
        stacked
        confirmLabel="Simpan & Lanjut"
        onConfirm={saveAndAdjust}
        extraAction={{ label: 'Buang Perubahan', onPress: discardAndAdjust, danger: true }}
        cancelLabel="Batal"
        onCancel={() => setAskSave(false)}
      >
        <AppText>Ada perubahan data produk yang belum disimpan. Simpan dulu sebelum menyesuaikan stok, atau buang perubahannya.</AppText>
      </ConfirmDialog>
      )}

      {leave.dialog}
      {pin.element}
    </SafeAreaView>
  );
}

/**
 * Blok PERSEDIAAN (§1.6): hanya informasi (rata, tidak timbul). Stok Saat Ini tidak bisa diketik, diubah lewat
 * [Sesuaikan Stok] (membuka P-09 untuk produk ini; sesudah disimpan, kartu ini menampilkan angka barunya). Harga Beli Terakhir "—" bila belum pernah ada stok masuk; Harga Modal "—" bila stok 0.
 */
function Inventory({ product, avgCost, onAdjust }: { product: StoredProduct; avgCost: number | null; onAdjust: () => void }) {
  const { mode, t } = useAppTheme();
  const klasik = mode === 'klasik';
  const per = `/${product.unit}`;
  const roundingNote = averageCostRoundingNote(product);
  return (
    <View
      style={[
        styles.card,
        { borderRadius: t.radius.card, borderWidth: klasik ? t.border.card : 0, elevation: t.elevation.card, padding: t.space.md, gap: t.space.sm },
      ]}
    >
      <AppText variant="section" accessibilityRole="header">
        Persediaan
      </AppText>
      <InfoRow label="Stok Saat Ini" value={formatStock(product)} />
      <View style={styles.divider} />
      <InfoRow label="Harga Beli Terakhir" value={product.lastPurchasePrice === null ? '—' : `${formatRupiah(product.lastPurchasePrice)}${per}`} />
      <View style={styles.divider} />
      <InfoRow label="Harga Modal (Rata-rata)" value={avgCost === null ? '—' : `${formatRupiah(avgCost)}${per}`} />
      {/* Harga Modal tidak bulat: ditulis dari angka berapa dibulatkan, ber-ⓘ (Q-87 no.2, Log Q-334, Q-335) */}
      {roundingNote && <InfoText>{roundingNote}</InfoText>}
      {avgCost === null && (
        <InfoText>
          {product.lastPurchasePrice === null ? 'Belum ada stok. Harga modal terbentuk setelah stok masuk.' : 'Stok habis. Harga modal terbentuk lagi setelah stok masuk.'}
        </InfoText>
      )}
      <View style={{ marginTop: t.space.xs }}>
        <AppButton
          label="Sesuaikan Stok"
          variant="secondary"
          icon="package-variant"
          onPress={onAdjust}
        />
      </View>
    </View>
  );
}

/** Satu baris "nama … nilai": nilai rata kanan; bila tidak muat sebaris, turun ke baris berikutnya (tetap rata kanan). */
function InfoRow({ label, value }: { label: string; value: string }) {
  const { t } = useAppTheme();
  return (
    <View style={[styles.info, { columnGap: t.space.md }]} accessible accessibilityLabel={`${label}: ${value === '—' ? 'belum ada' : value}`}>
      <AppText color="onSurfaceVariant">{label}</AppText>
      <AppText variant="bodyStrong" num style={styles.value}>
        {value}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: { backgroundColor: colors.surfaceContainerLowest, borderColor: colors.outline },
  divider: { height: 1, backgroundColor: colors.outlineVariant },
  info: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', minHeight: size.touchMin, alignContent: 'center' },
  value: { marginLeft: 'auto', textAlign: 'right' },
});
