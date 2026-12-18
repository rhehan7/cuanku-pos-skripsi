import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppButton } from '@/components/AppButton';
import { AppHeader } from '@/components/AppHeader';
import { AppText } from '@/components/AppText';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Field } from '@/components/Field';
import { BorderLabelContext } from '@/components/FieldLabel';
import { JumlahField } from '@/components/JumlahField';
import { type Amount, amountToQty, KeypadFormScroll, useKeypadForm } from '@/components/KeypadForm';
import { ProductPhotoField } from '@/components/PhotoPicker';
import { BarcodeBlock, CategoryField, PackagePriceBlock, UnitField } from '@/components/ProductFormParts';
import { RupiahField } from '@/components/RupiahField';
import { StoreLinkBanner } from '@/components/StoreLinkBanner';
import { useToast } from '@/components/Toast';
import { openPackageDraft } from '@/components/packageDraft';
import { usePackageDraft } from '@/components/usePackageDraft';
import { useLeaveGuard } from '@/components/useLeaveGuard';
import { deletePhoto } from '@/db/foto';
import { addProduct, setProductPhoto, takenValues } from '@/db/produk';
import { belowCostMessage, isBelowCost, showBelowCost } from '@/domain/harga';
import { emptyEntry } from '@/domain/jumlah';
import type { ProductUnit } from '@/domain/produk';
import { COST_LOCKED_MESSAGE, liveDraftErrors, validateNewProduct, type NewProductDraft } from '@/domain/produk-baru';
import { valueOf } from '@/domain/sesuaikan-stok';
import { emptyRupiah, rupiahValue } from '@/domain/rupiah';
import { useAppTheme } from '@/theme/ThemeContext';
import { size } from '@/theme/tokens';
import { useSafeSave } from '@/components/useSafeSave';

type FieldId = 'hargaJual' | 'stokAwal' | 'stokMin' | 'hargaBeli' | 'barcode';

const INITIAL: Record<FieldId, Amount> = {
  hargaJual: { entry: emptyRupiah, unit: 'rupiah' },
  stokAwal: { entry: emptyEntry, unit: 'pcs' },
  stokMin: { entry: emptyEntry, unit: 'pcs' },
  hargaBeli: { entry: emptyRupiah, unit: 'rupiah' },
  // Barcode lewat Keypad Kode (Log Q-532)
  barcode: { entry: emptyEntry, unit: 'kode' },
};

/**
 * P-04 Tambah Produk (Fitur 1 §1.4): disimpan ke database HP (SQLite). Kolom: Foto (menyusul), Nama, Kategori
 * (+ Tambah kategori baru), Satuan pcs/berat, Stok Minimum, Stok Saat Ini, Harga Beli Stok Saat Ini (terkunci selama
 * Stok Saat Ini 0), Harga Jual, Pengaturan Harga (P-05), Barcode. Kolom wajib yang belum benar ditandai setelah
 * [Simpan Produk]; harga beli > harga jual → error + konfirmasi (C.5). Keluar dengan isian belum disimpan → konfirmasi.
 */
export default function TambahProdukScreen() {
  const { t } = useAppTheme();
  const toast = useToast();
  // Pembanding UAT Klasik (Log Q-253, Q-258): `?label=tepi` = label di garis tepi juga di Klasik (Modern selalu)
  const klasikBorderLabel = useLocalSearchParams<{ label?: string }>().label === 'tepi';
  // Penyimpanan gagal (mis. memori HP penuh) → dijelaskan, isian tetap (Log Q-101 f)
  const safeSave = useSafeSave();
  const form = useKeypadForm(INITIAL);
  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [unit, setUnit] = useState<ProductUnit>('pcs');
  // Foto produk (Log Q-104): file sudah diolah saat dipilih, baru dipasang ke produk saat [Simpan]
  const [photo, setPhoto] = useState<string | null>(null);
  // Foto terakhir yang belum tersimpan, untuk dibuang filenya bila halaman ditinggal tanpa disimpan (diisi di penanganan
  // event, bukan saat render)
  const unsavedPhoto = useRef<string | null>(null);
  useEffect(() => {
    const pending = unsavedPhoto;
    return () => deletePhoto(pending.current);
  }, []);
  const [submitted, setSubmitted] = useState(false);
  const [confirmRugi, setConfirmRugi] = useState(false);
  const [taken, setTaken] = useState(() => takenValues());

  // Harga paket (P-05): dititipkan ke halaman Pengaturan Harga lalu diambil lagi saat form ini tampil kembali
  const { packages, setPackages, draftKey } = usePackageDraft(() => []);

  const amt = form.amounts;
  const qty = (a: Amount) => amountToQty(unit, a);
  const price = rupiahValue(amt.hargaJual.entry.text);
  const stock = qty(amt.stokAwal);
  const cost = rupiahValue(amt.hargaBeli.entry.text);
  const barcode = amt.barcode.entry.text;
  // Hasil [Scan barcode] mengisi kolom Barcode (kolom berkeypad, Log Q-532)
  const putBarcode = (code: string) => form.setAmounts((a) => ({ ...a, barcode: { entry: { text: code, replace: false }, unit: 'kode' } }));
  const draft: NewProductDraft = { name, categoryId, unit, price, stock, minStock: amt.stokMin.entry.text === '' ? null : qty(amt.stokMin), cost, barcode, packages };
  // Kolom yang belum benar baru ditandai setelah [Simpan Produk] ditekan, lalu ikut diperbarui saat diperbaiki
  // Sebelum [Simpan]: hanya karakter nama/barcode yang salah, langsung saat diketik (Log Q-59); sesudahnya semua kolom
  const errors = submitted ? validateNewProduct(draft, taken) : liveDraftErrors(draft);
  const per = `/${unit}`;
  // Harga beli > harga jual: error di kolom Harga Jual langsung terlihat (C.5); selama Harga Jual masih diketik, baru
  // tampil bila digitnya sudah sebanyak Harga Beli (pemilik 04/11/2026, Log Q-96)
  const rugi = stock > 0 && showBelowCost(price, cost, form.active === 'hargaJual');
  const dirty = !!(name.trim() || categoryId || barcode.trim() || photo || packages.length || Object.values(amt).some((a) => a.entry.text !== ''));

  // Keluar (tombol Kembali atau tombol kembali HP) dengan isian belum disimpan → tanya dulu
  const leave = useLeaveGuard(dirty, 'Isian produk ini belum disimpan dan akan hilang.');

  const changeUnit = (to: ProductUnit) => {
    if (to === unit) return;
    setUnit(to);
    // Jumlah yang sudah diketik tidak bisa dipindah antara pcs dan berat, jadi dikosongkan dan diberitahukan
    const hadQty = amt.stokAwal.entry.text !== '' || amt.stokMin.entry.text !== '';
    const productUnit = to === 'kg' ? 'kg' : 'pcs';
    form.setAmounts((a) => ({ ...a, stokAwal: { entry: emptyEntry, unit: productUnit }, stokMin: { entry: emptyEntry, unit: productUnit } }));
    // Ukuran harga paket juga tidak bisa dipindah antar satuan (10 pcs ≠ 10 gram), jadi ikut dikosongkan
    const hadPackages = packages.length > 0;
    setPackages([]);
    const cleared = [hadQty && 'Stok Saat Ini dan Stok Minimum', hadPackages && 'harga paket'].filter(Boolean).join(' serta ');
    toast.show(
      cleared
        ? `Satuan diganti ke ${to === 'kg' ? 'berat' : 'pcs'}. ${cleared[0].toUpperCase()}${cleared.slice(1)} dikosongkan, isi lagi dalam ${to === 'kg' ? 'kg atau gram' : 'pcs'}.`
        : `Satuan diganti ke ${to === 'kg' ? 'berat: harga per kg, stok dalam kg atau gram' : 'pcs: harga dan stok per pcs'}.`,
      'info',
    );
  };

  const doSave = () => {
    const saveResult = safeSave(() => addProduct(draft));
    if (!saveResult) return;
    if (!saveResult.ok) {
      setTaken(takenValues());
      toast.show('Ada kolom yang belum benar. Lihat tulisan merah di bawah kolomnya.', 'error');
      return;
    }
    // Foto dipasang setelah produk tersimpan; file-nya tidak lagi "belum tersimpan" sehingga tidak dibuang saat keluar
    if (photo && setProductPhoto(saveResult.product.id, photo)) unsavedPhoto.current = null;
    toast.show(`Produk ${saveResult.product.name} disimpan.`, 'success');
    leave.leaveAfterSave();
  };

  const save = () => {
    form.close();
    setSubmitted(true);
    if (Object.keys(validateNewProduct(draft, taken)).length) {
      toast.show('Ada kolom yang belum benar. Lihat tulisan merah di bawah kolomnya.', 'error');
      return;
    }
    if (stock > 0 && isBelowCost(price, cost)) {
      setConfirmRugi(true);
      return;
    }
    doSave();
  };

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: t.screenBackground }]} edges={['left', 'right']}>
      <AppHeader title="Tambah Produk" onBack={() => router.back()} />
      {/* Pembanding UAT Klasik: label di garis tepi (`?label=tepi`); tanpa itu aturan bawaan (Modern menyala, Klasik mati) */}
      <BorderLabelContext.Provider value={klasikBorderLabel ? { klasik: true } : null}>
      <KeypadFormScroll form={form}>
        <View style={{ paddingHorizontal: size.screenGutter, paddingTop: t.space.md, gap: t.space.lg }}>
          <StoreLinkBanner />

          <ProductPhotoField
            photo={photo}
            onChange={(next) => {
              // Foto sebelumnya yang belum tersimpan tidak dipakai lagi: filenya langsung dibuang
              deletePhoto(unsavedPhoto.current);
              unsavedPhoto.current = next;
              setPhoto(next);
            }}
          />

          {/* Urutan (pemilik 30/10/2026, Log Q-46): data produk → Stok Minimum → Stok Saat Ini → Harga Beli → Harga Jual
              → Barcode, dikelompokkan menurut kemiripan isinya. Harga Beli muncul tepat di bawah kolom yang memunculkannya
              dan tepat di atas Harga Jual, jadi error jual rugi tampil di kolom Harga Jual (yang terakhir diisi) */}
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
          <UnitField value={unit} onChange={changeUnit} />
          <View ref={form.fieldRef('stokMin')}>
            <JumlahField
              label="Stok Minimum"
              required
              error={!!errors.minStock}
              message={errors.minStock ?? 'Batas pengingat Stok Menipis. Isi 0 bila tidak perlu pengingat.'}
              {...form.fieldProps('stokMin')}
            />
          </View>
          <View ref={form.fieldRef('stokAwal')}>
            {/* Nama + keterangan (Log Q-44 B): "Stok Saat Ini", sama dengan Edit Produk */}
            <JumlahField label="Stok Saat Ini" message="Jumlah barang ini yang ada di toko sekarang. Isi 0 bila belum ada barangnya." {...form.fieldProps('stokAwal')} />
          </View>
          {/* Harga Beli selalu tampil (pemilik 31/10/2026, Log Q-55), tetapi terkunci selama Stok Saat Ini masih 0:
              harga beli hanya dipakai bila ada stok. Menekan kolom terkunci menjelaskan alasannya */}
          <View ref={form.fieldRef('hargaBeli')}>
            <RupiahField
              label="Harga Beli Stok Saat Ini"
              required
              // "Harga beli per pcs/kg" mencegah salah isi total, juga di Modern (pemilik 21/11/2026, Log Q-347 butir 2)
              messageAlways
              suffix={per}
              locked={stock <= 0}
              error={stock > 0 && !!errors.cost}
              message={stock <= 0 ? COST_LOCKED_MESSAGE : (errors.cost ?? `Harga beli ${unit === 'kg' ? 'per kg' : 'per pcs'}.`)}
              {...form.rupiahProps('hargaBeli')}
              onPress={stock <= 0 ? () => toast.show(COST_LOCKED_MESSAGE, 'info') : form.rupiahProps('hargaBeli').onPress}
            />
          </View>
          <View ref={form.fieldRef('hargaJual')}>
            <RupiahField
              label="Harga Jual"
              required
              suffix={per}
              error={rugi || !!errors.price}
              message={rugi ? belowCostMessage(price, cost, per) : errors.price}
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
                productName: name.trim() || 'Produk baru',
                unit,
                basePrice: price,
                packages,
                saveLabel: 'Simpan Produk',
                // Harga modal produk baru = Harga Beli Stok Saat Ini (E.1), untuk pesan harga paket di bawah modal
                stockValue: stock > 0 && cost > 0 ? { value: valueOf(unit, stock, cost), stock } : null,
              });
              router.navigate({ pathname: '/p05', params: { draft: draftKey } });
            }}
          />
          <View ref={form.fieldRef('barcode')}>
            <BarcodeBlock field={form.rupiahProps('barcode')} onScanned={putBarcode} error={errors.barcode} />
          </View>

          <View style={{ marginTop: t.space.sm, marginBottom: t.space.lg }}>
            <AppButton label="Simpan Produk" icon="check" onPress={save} />
          </View>
        </View>
      </KeypadFormScroll>
      </BorderLabelContext.Provider>

      {/* Harga beli lebih mahal dari harga jual (C.5), dialog K-05a */}
      <ConfirmDialog
        visible={confirmRugi}
        title="Harga beli lebih mahal dari harga jual"
        confirmLabel="Tetap simpan"
        cancelLabel="Periksa lagi"
        onCancel={() => setConfirmRugi(false)}
        onConfirm={() => {
          setConfirmRugi(false);
          doSave();
        }}
      >
        <AppText>{belowCostMessage(price, cost, per)}</AppText>
        <AppText>Kalau memang sengaja dijual rugi (misalnya cuci gudang), produk tetap bisa disimpan.</AppText>
      </ConfirmDialog>

      {leave.dialog}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
});
