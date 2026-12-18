import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppButton } from '@/components/AppButton';
import { AppHeader } from '@/components/AppHeader';
import { AppText } from '@/components/AppText';
import { Field } from '@/components/Field';
import { JumlahField } from '@/components/JumlahField';
import { KeypadFormScroll, useKeypadForm, type Amount } from '@/components/KeypadForm';
import { KeypadJumlah } from '@/components/KeypadJumlah';
import { contentStyle, useGutter } from '@/components/layout';
import { ModeSwitch } from '@/components/ModeSwitch';
import { noBreak } from '@/components/noBreak';
import { PageHintsProvider } from '@/components/PageHints';
import { PreviewSection } from '@/components/PreviewSection';
import { Segmented } from '@/components/Segmented';
import { useToast } from '@/components/Toast';
import {
  convertEntry,
  emptyEntry,
  entryToCount,
  entryToGram,
  formatBerat,
  type JumlahEntry,
  type JumlahUnit,
} from '@/domain/jumlah';
import { useAppTheme } from '@/theme/ThemeContext';
import { fontScaleFactor, size } from '@/theme/tokens';

type Example = 'form' | 'dialog';

/** Isian di contoh dialog: hanya jumlah (tanpa kolom uang). */
interface JumlahAmount {
  entry: JumlahEntry;
  unit: JumlahUnit;
}

function useAmount(unit: JumlahUnit) {
  const [amount, setAmount] = useState<JumlahAmount>({ entry: emptyEntry, unit });
  const setEntry = (entry: JumlahEntry) => setAmount((a) => ({ ...a, entry }));
  const changeUnit = (to: 'kg' | 'gram') =>
    setAmount((a) => (a.unit === 'pcs' ? a : { unit: to, entry: convertEntry(a.entry, a.unit, to) }));
  return { amount, setAmount, setEntry, changeUnit };
}

/** K-02 Keypad Jumlah: versi form (dengan [Selesai]) dan versi dialog (selalu tampil). */
export default function KeypadJumlahScreen() {
  const { t, fontScale } = useAppTheme();
  const [example, setExample] = useState<Example>('form');
  // Pilihan pratinjau disembunyikan selama keypad form terbuka, supaya ruangnya sama dengan layar form asli
  const [keypadOpen, setKeypadOpen] = useState(false);
  // Layar sempit (< 360 dp, batas ikut Ukuran huruf): dua kontrol pratinjau bersusun supaya label tidak patah
  const narrow = useWindowDimensions().width < 360 * fontScaleFactor[fontScale];
  const gutter = useGutter();

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: t.screenBackground }]} edges={['left', 'right']}>
      <AppHeader title={`Keypad Jumlah (${noBreak('K-02')})`} onBack={() => router.back()} />
      {/* Pilihan pratinjau dalam satu baris, supaya ruang layar mirip layar asli */}
      <View
        style={[
          !narrow && styles.controls,
          { paddingHorizontal: gutter, paddingVertical: t.space.sm, gap: t.space.sm },
          keypadOpen && styles.hidden,
        ]}
      >
        <View style={!narrow && styles.flex}>
          <ModeSwitch dense />
        </View>
        <View style={!narrow && styles.flex}>
          <Segmented<Example>
            dense
            accessibilityLabel="Contoh"
            value={example}
            onChange={setExample}
            options={[
              { value: 'form', label: 'Form' },
              { value: 'dialog', label: 'Dialog' },
            ]}
          />
        </View>
      </View>
      {example === 'form' ? (
        <FormExample onKeypadChange={setKeypadOpen} />
      ) : (
        <PageHintsProvider>
          <DialogExample />
        </PageHintsProvider>
      )}
    </SafeAreaView>
  );
}

type FieldId = 'stokAwalBerat' | 'stokMinBerat' | 'stokAwalPcs';

const FORM_INITIAL: Record<FieldId, Amount> = {
  stokAwalBerat: { entry: emptyEntry, unit: 'kg' },
  stokMinBerat: { entry: emptyEntry, unit: 'kg' },
  stokAwalPcs: { entry: emptyEntry, unit: 'pcs' },
};

/**
 * Versi form (Fitur 1 §1.4): keypad tersembunyi, naik dari bawah saat kolom jumlah ditekan,
 * turun lewat [Selesai], tombol kembali HP, atau menekan area di luar keypad.
 */
function FormExample({ onKeypadChange }: { onKeypadChange: (open: boolean) => void }) {
  const { t } = useAppTheme();
  const form = useKeypadForm(FORM_INITIAL, onKeypadChange);
  const [name, setName] = useState('Telur Ayam');

  const renderField = (id: FieldId, label: string, required?: boolean) => (
    <View ref={form.fieldRef(id)} style={{ gap: t.space.xs }}>
      <JumlahField label={label} required={required} {...form.fieldProps(id)} />
    </View>
  );

  return (
    <KeypadFormScroll form={form}>
      <PreviewSection title="Telur Ayam (berat)" note="Contoh isian di Tambah Produk. Tekan kolom jumlah untuk membuka keypad.">
        <Field label="Nama Produk" required value={name} onChangeText={setName} />
        {renderField('stokAwalBerat', 'Stok Saat Ini')}
        {renderField('stokMinBerat', 'Stok Minimum', true)}
      </PreviewSection>
      <PreviewSection title="Kopi ABC (pcs)" note="Varian pcs: tanpa koma dan pecahan.">
        {renderField('stokAwalPcs', 'Stok Saat Ini')}
      </PreviewSection>
    </KeypadFormScroll>
  );
}

type Product = 'telur' | 'kopi';

const PRODUCTS: Record<Product, { name: string; info: string; unit: JumlahUnit; ubah: JumlahAmount }> = {
  telur: {
    name: 'Telur Ayam',
    info: `Rp30.500/kg · Stok ${formatBerat(4500)}`,
    unit: 'kg',
    ubah: { entry: { text: '600', replace: true }, unit: 'gram' },
  },
  kopi: {
    name: 'Kopi ABC',
    info: 'Rp2.000/pcs · Stok 25 pcs',
    unit: 'pcs',
    ubah: { entry: { text: '13', replace: true }, unit: 'pcs' },
  },
};

/**
 * Versi dialog (Fitur 2 §2.2 Isi Jumlah): keypad selalu tampil tanpa [Selesai].
 * Harga, paket, dan checkbox dibuat di halaman Isi Jumlah; di sini hanya kolom jumlah + keypad.
 */
function DialogExample() {
  const { t } = useAppTheme();
  const gutter = useGutter();
  const [product, setProduct] = useState<Product>('telur');
  const p = PRODUCTS[product];
  const { amount, setAmount, setEntry, changeUnit } = useAmount(p.unit);
  const toast = useToast();

  const switchProduct = (next: Product) => {
    setProduct(next);
    setAmount({ entry: emptyEntry, unit: PRODUCTS[next].unit });
  };

  const isZero =
    amount.unit === 'pcs' ? entryToCount(amount.entry.text) === 0 : entryToGram(amount.entry.text, amount.unit) === 0;
  const shown =
    amount.unit === 'pcs' ? `${entryToCount(amount.entry.text)} pcs` : formatBerat(entryToGram(amount.entry.text, amount.unit));

  return (
    <View style={styles.flex}>
      <ScrollView contentContainerStyle={[contentStyle, { paddingHorizontal: size.screenGutter, paddingTop: t.space.sm, paddingBottom: t.space.lg, gap: t.space.md }]}>
        <View style={{ gap: 2 }}>
          <AppText variant="section">{p.name}</AppText>
          <AppText variant="caption" num>
            {p.info}
          </AppText>
        </View>
        <JumlahField
          label="Jumlah"
          entry={amount.entry}
          unit={amount.unit}
          onUnitChange={amount.unit === 'pcs' ? undefined : changeUnit}
          active
        />
        <Segmented<Product>
          accessibilityLabel="Produk contoh"
          value={product}
          onChange={switchProduct}
          options={[
            { value: 'telur', label: 'Telur (berat)' },
            { value: 'kopi', label: 'Kopi (pcs)' },
          ]}
        />
        <AppButton label="Contoh mode ubah (angka lama tersorot)" variant="text" onPress={() => setAmount(p.ubah)} />
      </ScrollView>

      <KeypadJumlah entry={amount.entry} unit={amount.unit} onChange={setEntry} />
      <View style={{ paddingHorizontal: gutter, paddingTop: t.space.sm, paddingBottom: t.space.lg, backgroundColor: t.screenBackground }}>
        <AppButton
          label="Tambah ke Keranjang"
          disabled={isZero}
          disabledReason="Isi jumlah dulu"
          onPress={() => toast.show(`Contoh saja: ${shown} ${p.name} masuk keranjang`)}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  hidden: { display: 'none' },
  controls: { flexDirection: 'row' },
});
