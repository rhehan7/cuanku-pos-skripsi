import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ActionButton } from '@/components/ActionButton';
import { AppButton } from '@/components/AppButton';
import { AppHeader } from '@/components/AppHeader';
import { AppText } from '@/components/AppText';
import { ResultCard, RichBody } from '@/components/CalcCard';
import { ConfirmDialog, DialogBullet } from '@/components/ConfirmDialog';
import { JumlahField } from '@/components/JumlahField';
import { type Amount, amountToQty, KeypadFormScroll, useKeypadForm } from '@/components/KeypadForm';
import { backLabel } from '@/components/backLabel';
import { noBreak } from '@/components/noBreak';
import { Notice, noticeForeground } from '@/components/Notice';
import { readPackageDraft, savePackageDraft, type PackageDraftData } from '@/components/packageDraft';
import { RupiahField } from '@/components/RupiahField';
import { useToast } from '@/components/Toast';
import { useLeaveGuard } from '@/components/useLeaveGuard';
import {
  calcPrice,
  CALC_MODE_NAME,
  completePackages,
  explainCalc,
  formatPackageSize,
  moreForSamePrice,
  packageWarnings,
  validatePackages,
  type CalcMode,
  type PackageDraft,
} from '@/domain/harga-paket';
import { isBelowCost, packageBelowCostMessage, showBelowCost } from '@/domain/harga';
import { costForQty } from '@/domain/isi-jumlah';
import { roundingCaption } from '@/domain/pengaturan-harga';
import { loadPriceSettings } from '@/db/pengaturan';
import { emptyEntry, gramToEntryText } from '@/domain/jumlah';
import type { ProductUnit } from '@/domain/produk';
import { emptyRupiah, rupiahValue } from '@/domain/rupiah';
import { useAppTheme } from '@/theme/ThemeContext';
import { colors, size } from '@/theme/tokens';

/** Dibuka dari Pratinjau (tanpa titipan dari form produk): contoh Telur Ayam dari spesifikasi §1.5, tidak disimpan. */
const EXAMPLE: PackageDraftData = {
  productName: 'Telur Ayam (contoh)',
  unit: 'kg',
  basePrice: 30500,
  packages: [
    { size: 250, price: 8000 },
    { size: 500, price: 15500 },
    // 2 kg Rp60.000 (Rp30.000/kg) lebih murah per kg dari Harga Jual, jadi contoh tidak langsung berperingatan (Log Q-67)
    { size: 2000, price: 60000 },
  ],
  saveLabel: null,
  // Persediaan contoh 4,5 kg senilai Rp119.250 (modal Rp26.500/kg, contoh E.4): pesan harga paket di bawah modal bisa dicoba
  stockValue: { value: 119_250_000, stock: 4500 },
};

/**
 * Keterangan kolom Harga Jual terkunci, hanya Klasik (pemilik 02/11/2026, Log Q-68/Q-70): menyebut langkah mengubahnya
 * dengan nama tombol seperti di layar ("← Kembali"). Modern tanpa keterangan; bila kolomnya ditekan, toast tetap menjelaskan
 * ("jangan pernah diam").
 */
// '← Kembali' dan Harga Jual disambung spasi tak-terputus (U+00A0) supaya tidak terpatah di dua baris
const lockedHint = (unit: ProductUnit) => `Harga untuk beli 1 ${unit === 'pcs' ? 'pcs (eceran)' : 'kg'}. Jika ingin diubah, tekan '${backLabel(true)}' lalu ubah nilai kolom Harga\u00A0Jual.`;

/** Isi awal kolom Ukuran: berat yang pas ¼ kg dibuka dalam kg (¼, 1½), selain itu dalam gram (mis. 100). */
function sizeAmount(unit: ProductUnit, sizeQty: number | null): Amount {
  if (unit === 'pcs') return { entry: sizeQty ? { text: String(sizeQty), replace: true } : emptyEntry, unit: 'pcs' };
  if (!sizeQty) return { entry: emptyEntry, unit: 'kg' };
  return sizeQty % 250 === 0 ? { entry: { text: gramToEntryText(sizeQty, 'kg'), replace: true }, unit: 'kg' } : { entry: { text: String(sizeQty), replace: true }, unit: 'gram' };
}

/** Angka di kolom jumlah → pcs / gram; kosong = null (belum diisi). */
function qtyOf(unit: ProductUnit, a: Amount): number | null {
  if (a.entry.text === '') return null;
  return amountToQty(unit, a);
}

/**
 * P-05 Pengaturan Harga (Fitur 1 §1.5): harga paket produk + Coba Hitung Harga (dua cara hitung, rumus E.2–E.3).
 * Dibuka dari [Atur harga paket] di Tambah/Edit Produk (`/p05?draft=…`); [Simpan Harga Paket] mengembalikan paket ke form,
 * dan paket tersimpan ke database bersama produknya. Tanpa titipan (dari Pratinjau): contoh Telur Ayam.
 */
export default function HargaPaketScreen() {
  const { draft } = useLocalSearchParams<{ draft?: string }>();
  const [data] = useState(() => readPackageDraft(draft));
  return <PackageForm data={data ?? EXAMPLE} draftKey={data ? (draft ?? null) : null} />;
}

function PackageForm({ data, draftKey }: { data: PackageDraftData; draftKey: string | null }) {
  const { mode, t } = useAppTheme();
  const klasik = mode === 'klasik';
  const toast = useToast();
  const { unit, basePrice } = data;
  // Pengaturan harga toko (Log Q-100), dibaca saat halaman dibuka
  const [settings] = useState(loadPriceSettings);

  // Setiap paket = satu baris dengan kunci tetap; kolom Ukuran `s:<kunci>` dan Harga paket `p:<kunci>` di form keypad
  const [rows, setRows] = useState<string[]>(() => data.packages.map((_, i) => `r${i}`));
  const nextRow = useRef(data.packages.length);
  const form = useKeypadForm<string>(
    Object.fromEntries([
      ...data.packages.flatMap((pricePackage, i) => [
        [`s:r${i}`, sizeAmount(unit, pricePackage.size)],
        [`p:r${i}`, { entry: { text: String(pricePackage.price), replace: true }, unit: 'rupiah' }],
      ]),
      ['beli', { entry: emptyEntry, unit: unit === 'pcs' ? 'pcs' : 'kg' }],
    ]) as Record<string, Amount>,
  );
  // Pesan "Isi …" untuk kolom kosong semua kartu langsung tampil setelah [Simpan] ditekan sekali
  const [submitted, setSubmitted] = useState(false);
  const [warn, setWarn] = useState(false);
  const [confirmLoss, setConfirmLoss] = useState(false);

  const amt = form.amounts;
  const drafts: PackageDraft[] = rows.map((id) => ({
    size: qtyOf(unit, amt[`s:${id}`]),
    price: amt[`p:${id}`].entry.text === '' ? null : rupiahValue(amt[`p:${id}`].entry.text),
  }));
  const validity = validatePackages(unit, drafts);
  /*
   * Pesan kolom diperiksa langsung (pemilik 02/11/2026), kecuali "Isi ukuran/harga paket" yang baru tampil setelah kartunya
   * mulai diisi lalu ditinggalkan (keypad kartu itu tertutup), supaya kartu baru tidak langsung penuh tulisan merah.
   * Ukuran yang salah (1 kg, 1 pcs, ukuran ganda) tampil begitu diketik. Setelah [Simpan], semua kolom kosong ditandai.
   */
  const rowErrors = (index: number) => {
    const id = rows[index];
    const draft = drafts[index];
    const rowValidity = validity[index];
    const typing = form.active === `s:${id}` || form.active === `p:${id}`;
    const showEmpty = submitted || ((draft.size !== null || draft.price !== null) && !typing);
    return { size: draft.size || showEmpty ? rowValidity.size : undefined, price: showEmpty ? rowValidity.price : undefined };
  };
  const packages = completePackages(unit, drafts);
  const buyQty = qtyOf(unit, amt.beli) ?? 0;
  // [Ganti jadi …] di kartu hasil (Q-69, sama dengan Isi Jumlah T-03; pemilik 04/11/2026): kolom Jumlah beli diisi jumlah
  // yang lebih banyak itu, dalam satuan kolom saat ini, jadi pemilik bisa melihat yang akan dilihat kasir
  const useMore = (qty: number) =>
    form.setAmounts((a) => {
      const buyUnit = a.beli.unit;
      const text = buyUnit === 'kg' || buyUnit === 'gram' ? gramToEntryText(qty, buyUnit) : String(qty);
      return { ...a, beli: { entry: { text, replace: false }, unit: buyUnit } };
    });
  // Cara hitung bawaan toko tampil lebih dulu
  const modes: CalcMode[] = settings.defaultMode === 'sisa' ? ['sisa', 'semua'] : ['semua', 'sisa'];
  // Diperiksa langsung saat paket diisi (pemilik 02/11/2026), bukan hanya saat [Simpan Harga Paket]
  const warnings = packageWarnings(unit, basePrice, packages);
  // Peringatan baris i: hanya bila barisnya lengkap dan benar (paket ganda/kosong belum diperiksa)
  const rowWarning = (index: number) => {
    const draft = drafts[index];
    if (validity[index].size || validity[index].price) return undefined;
    return warnings.find((warning) => warning.pkg.size === draft.size && warning.pkg.price === draft.price);
  };
  /*
   * Harga paket di bawah modal (C.5): harga modal untuk ukuran paket = rumus yang sama dengan HPP saat dijual (Log Q-92),
   * dibandingkan per paket utuh. Hanya kartu yang lengkap dan benar. Selama harga paket diketik berlaku aturan jumlah digit
   * (Log Q-96).
   */
  const lossOf = (index: number) => {
    const draft = drafts[index];
    if (!data.stockValue || validity[index].size || validity[index].price || !draft.size || draft.price === null) return null;
    const modal = costForQty(data.stockValue.value, data.stockValue.stock, draft.size);
    return isBelowCost(draft.price, modal) ? { modal, message: packageBelowCostMessage(formatPackageSize(unit, draft.size), draft.price, modal) } : null;
  };
  const losses = rows.map((_, i) => lossOf(i)).filter((loss) => loss !== null);
  const dirty = JSON.stringify(drafts) !== JSON.stringify(data.packages.map((pricePackage) => ({ size: pricePackage.size, price: pricePackage.price })));
  const leave = useLeaveGuard(dirty, 'Perubahan harga paket belum disimpan dan akan hilang.');
  const per = unit === 'pcs' ? 'pcs' : 'kg';

  const addRow = () => {
    const id = `r${nextRow.current++}`;
    form.setAmounts((a) => ({ ...a, [`s:${id}`]: sizeAmount(unit, null), [`p:${id}`]: { entry: emptyRupiah, unit: 'rupiah' } }));
    setRows((current) => [...current, id]);
  };
  const removeRow = (id: string) => {
    if (form.active === `s:${id}` || form.active === `p:${id}`) form.close();
    setRows((current) => current.filter((rowId) => rowId !== id));
  };

  const doSave = () => {
    setWarn(false);
    if (!draftKey) {
      toast.show(noBreak('Contoh saja: harga paket contoh tidak disimpan. Buka lewat Tambah/Edit Produk untuk menyimpannya.'), 'info');
      leave.leaveAfterSave();
      return;
    }
    savePackageDraft(draftKey, packages);
    // Paket baru tersimpan ke database bersama produknya, jadi diingatkan tombol simpan di form produk
    toast.show(`Harga paket dicatat. Tekan ${data.saveLabel ?? 'Simpan'} supaya ikut tersimpan.`, 'success');
    leave.leaveAfterSave();
  };
  const save = () => {
    form.close();
    setSubmitted(true);
    if (validatePackages(unit, drafts).some((packageError) => packageError.size || packageError.price)) {
      toast.show('Ada harga paket yang belum benar. Lihat tulisan merah di bawah kolomnya.', 'error');
      return;
    }
    if (losses.length) {
      setConfirmLoss(true);
      return;
    }
    afterLoss();
  };
  const afterLoss = () => {
    setConfirmLoss(false);
    if (warnings.length) {
      setWarn(true);
      return;
    }
    doSave();
  };

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: t.screenBackground }]} edges={['left', 'right']}>
      <AppHeader title="Pengaturan Harga" onBack={() => router.back()} />
      <KeypadFormScroll form={form}>
        <View style={{ paddingHorizontal: size.screenGutter, paddingTop: t.space.md, gap: t.space.lg }}>
          {/*
           * Nama produk sebesar judul bagian (pemilik 02/11/2026: sebelumnya lebih kecil dari "Harga Paket"), karena halaman
           * ini milik produk itu; Harga Jual di bawahnya adalah kolom, jadi labelnya sebesar label kolom lain.
           */}
          <View style={{ gap: t.space.md }}>
            <AppText variant="section" accessibilityRole="header">
              {data.productName}
            </AppText>
            {/*
             * Harga Jual tampil terkunci di atas, bukan di daftar paket (pemilik 02/11/2026: di produk pcs harga per pcs aneh
             * disebut paket). Satu tempat mengubahnya: kolom Harga Jual di form produk (Log Q-64).
             */}
            <RupiahField
              label="Harga Jual"
              entry={{ text: String(basePrice), replace: false }}
              suffix={`/${per}`}
              locked
              message={klasik ? lockedHint(unit) : undefined}
              onPress={() =>
                toast.show(
                  klasik
                    ? `Harga Jual tidak bisa diubah di sini. Tekan '${backLabel(true)}' lalu ubah nilai kolom Harga\u00A0Jual.`
                    : `Harga Jual tidak bisa diubah di sini. Tekan ${backLabel(false)} lalu ubah kolom Harga Jual.`,
                  'info',
                )
              }
            />
          </View>

          {/*
           * Pemisah Harga Jual dan Harga Paket hanya di Klasik (pemilik 02/11/2026): di Modern kolom Harga Jual tanpa
           * keterangan, jadi jarak antarbagian sudah cukup memisahkan.
           */}
          {klasik && <View style={styles.divider} />}

          {/* HARGA PAKET */}
          <View style={{ gap: t.space.md }}>
            {/* Judul bagian dan keterangannya satu kelompok, jaraknya lebih rapat dari jarak antarkomponen (pemilik 02/11/2026) */}
            <View style={{ gap: t.space.xs }}>
              <AppText variant="section" accessibilityRole="header">
                Harga Paket
              </AppText>
              <AppText variant="caption">
                {`Harga untuk pembelian banyak sekaligus. ${unit === 'pcs' ? 'Ukuran dalam pcs.' : 'Ukuran dalam kg atau gram.'}${rows.length ? '' : ' Belum ada harga paket.'}`}
              </AppText>
            </View>
            {rows.map((id, i) => {
              const errors = rowErrors(i);
              const warning = rowWarning(i);
              const loss = lossOf(i);
              const lossShown = !!loss && showBelowCost(drafts[i].price ?? 0, loss.modal, form.active === `p:${id}`);
              return (
                <View key={id} style={[styles.card, { borderRadius: t.radius.card, borderWidth: klasik ? t.border.card : 0, elevation: t.elevation.card, padding: t.space.md, gap: t.space.md }]}>
                  <View style={[styles.row, { gap: t.space.sm }]}>
                    <AppText variant="bodyStrong" style={styles.flex}>{`Paket ${i + 1}`}</AppText>
                    <ActionButton icon="trash-can-outline" label={`Hapus paket ${i + 1}`} onPress={() => removeRow(id)} />
                  </View>
                  <View ref={form.fieldRef(`s:${id}`)}>
                    <JumlahField label="Ukuran" error={!!errors.size} message={errors.size} {...form.fieldProps(`s:${id}`)} />
                  </View>
                  <View ref={form.fieldRef(`p:${id}`)}>
                    <RupiahField label="Harga paket" error={!!errors.price || lossShown} message={errors.price ?? (lossShown ? loss?.message : undefined)} {...form.rupiahProps(`p:${id}`)} />
                  </View>
                  {warning && (
                    <Notice tone="warning" title="Periksa harga paket ini">
                      <RichBody message={warning.card} after="Kalau memang sengaja, tetap bisa disimpan, jadi abaikan saja pesan ini!" color={noticeForeground('warning')} />
                    </Notice>
                  )}
                </View>
              );
            })}
            <AppButton label="Tambah Harga Paket" variant="secondary" icon="plus" onPress={addRow} />
          </View>

          <View style={[styles.divider]} />

          {/* COBA HITUNG HARGA */}
          <View style={{ gap: t.space.md }}>
            <View style={{ gap: t.space.xs }}>
              <AppText variant="section" accessibilityRole="header">
                Coba Hitung Harga
              </AppText>
              <AppText variant="caption">Ketik jumlah beli untuk melihat harga yang dibayar pembeli.</AppText>
            </View>
            <View ref={form.fieldRef('beli')}>
              <JumlahField label="Jumlah beli" {...form.fieldProps('beli')} />
            </View>
            {buyQty > 0 &&
              modes.map((calcMode) => {
                const calc = calcPrice(calcMode, unit, basePrice, packages, buyQty, settings);
                return (
                  <ResultCard
                    key={calcMode}
                    title={CALC_MODE_NAME[calcMode]}
                    isDefault={calcMode === settings.defaultMode}
                    explanation={explainCalc(calc, unit, basePrice, packages)}
                    more={moreForSamePrice(calc, unit, basePrice, packages, settings)}
                    onUseMore={useMore}
                  />
                );
              })}
            <AppText variant="caption">{roundingCaption(settings)}</AppText>
          </View>

          <View style={{ marginTop: t.space.sm, marginBottom: t.space.lg }}>
            <AppButton label="Simpan Harga Paket" icon="check" onPress={save} />
          </View>
        </View>
      </KeypadFormScroll>

      {/* Harga paket di bawah modal (C.5): boleh tetap disimpan, lalu peringatan urutan harga (bila ada) */}
      {/* Digambar hanya saat dibuka: dialog tersembunyi tetap menambah elemen tampilan (aturan kinerja) */}
      {confirmLoss && (
      <ConfirmDialog visible title="Harga paket di bawah modal" confirmLabel="Tetap simpan" cancelLabel="Periksa lagi" onCancel={() => setConfirmLoss(false)} onConfirm={afterLoss}>
        {losses.map((lossRow) => (
          <DialogBullet key={lossRow.message}>
            <AppText num>{lossRow.message}</AppText>
          </DialogBullet>
        ))}
        <AppText>Kalau memang sengaja dijual rugi (misalnya cuci gudang), harga paket tetap bisa disimpan.</AppText>
      </ConfirmDialog>
      )}

      {/* Peringatan harga paket (§1.5, Log Q-67): sama dengan yang tampil di kartu, boleh tetap disimpan */}
      <ConfirmDialog visible={warn} title="Periksa harga paket" confirmLabel="Tetap simpan" cancelLabel="Periksa lagi" onCancel={() => setWarn(false)} onConfirm={doSave}>
        {warnings.map(({ pkg, list }) => (
          <DialogBullet key={pkg.size}>
            <RichBody message={list} />
          </DialogBullet>
        ))}
        <AppText>Kalau memang sengaja, harga paket tetap bisa disimpan.</AppText>
      </ConfirmDialog>

      {leave.dialog}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center' },
  card: { backgroundColor: colors.surfaceContainerLowest, borderColor: colors.outline },
  divider: { height: 1, backgroundColor: colors.outlineVariant },
});
