import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppButton } from '@/components/AppButton';
import { AppHeader } from '@/components/AppHeader';
import { AppText } from '@/components/AppText';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { JumlahField } from '@/components/JumlahField';
import { KeypadFormScroll, useKeypadForm, type Amount } from '@/components/KeypadForm';
import { KeypadRupiah } from '@/components/KeypadRupiah';
import { contentStyle, useGutter } from '@/components/layout';
import { ModeSwitch } from '@/components/ModeSwitch';
import { noBreak } from '@/components/noBreak';
import { PageHintsProvider } from '@/components/PageHints';
import { PreviewSection } from '@/components/PreviewSection';
import { RupiahField } from '@/components/RupiahField';
import { Segmented } from '@/components/Segmented';
import { useToast } from '@/components/Toast';
import { belowCostMessage, isBelowCost, showBelowCost } from '@/domain/harga';
import { COST_LOCKED_MESSAGE } from '@/domain/produk-baru';
import { emptyEntry, entryToGram } from '@/domain/jumlah';
import { emptyRupiah, formatRupiah, rupiahValue, type RupiahEntry } from '@/domain/rupiah';
import { useAppTheme } from '@/theme/ThemeContext';
import { fontScaleFactor, size } from '@/theme/tokens';

type Example = 'form' | 'dialog';

/** K-04 Keypad Rupiah: versi form (dengan [Selesai]) dan versi dialog (selalu tampil, mis. Uang Diterima). */
export default function KeypadRupiahScreen() {
  const { t, fontScale } = useAppTheme();
  const [example, setExample] = useState<Example>('form');
  // Pilihan pratinjau disembunyikan selama keypad form terbuka, supaya ruangnya sama dengan layar form asli
  const [keypadOpen, setKeypadOpen] = useState(false);
  // Layar sempit (< 360 dp, batas ikut Ukuran huruf): dua kontrol pratinjau bersusun supaya label tidak patah
  const narrow = useWindowDimensions().width < 360 * fontScaleFactor[fontScale];
  const gutter = useGutter();

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: t.screenBackground }]} edges={['left', 'right']}>
      <AppHeader title={`Keypad Rupiah (${noBreak('K-04')})`} onBack={() => router.back()} />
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

type FieldId = 'hargaJual' | 'stokAwal' | 'hargaBeli' | 'hargaUbah';

const FORM_INITIAL: Record<FieldId, Amount> = {
  hargaJual: { entry: emptyRupiah, unit: 'rupiah' },
  stokAwal: { entry: emptyEntry, unit: 'kg' },
  hargaBeli: { entry: emptyRupiah, unit: 'rupiah' },
  // Edit Produk: harga lama tersorot, ketikan pertama menggantikannya
  hargaUbah: { entry: { text: '30500', replace: true }, unit: 'rupiah' },
};

/**
 * Versi form (Fitur 1 §1.4, Tambah Produk): kolom uang dan kolom jumlah dalam satu form; keypad yang naik
 * mengikuti jenis kolom yang ditekan. Harga Beli Stok Saat Ini selalu tampil, terkunci selama Stok Saat Ini 0 dan wajib bila
 * Stok Saat Ini > 0 (Log Q-55).
 */
function FormExample({ onKeypadChange }: { onKeypadChange: (open: boolean) => void }) {
  const { t } = useAppTheme();
  const form = useKeypadForm(FORM_INITIAL, onKeypadChange);
  const stokAwal = form.amounts.stokAwal;
  const unitBerat = stokAwal.unit === 'gram' ? 'gram' : 'kg';
  const adaStok = entryToGram(stokAwal.entry.text, unitBerat) > 0;
  const hargaJual = rupiahValue(form.amounts.hargaJual.entry.text);
  const hargaBeli = rupiahValue(form.amounts.hargaBeli.entry.text);
  // Harga beli > harga jual: error langsung terlihat (keputusan pemilik 28/10/2026); selama Harga Jual masih diketik,
  // baru tampil bila digitnya sudah sebanyak Harga Beli (pemilik 04/11/2026, Log Q-96)
  const rugi = adaStok && showBelowCost(hargaJual, hargaBeli, form.active === 'hargaJual');
  // Kolom wajib yang kosong baru ditandai setelah [Simpan] ditekan
  const [submitted, setSubmitted] = useState(false);
  const jualKosong = submitted && hargaJual === 0;
  const beliKosong = submitted && adaStok && hargaBeli === 0;
  const [confirmRugi, setConfirmRugi] = useState(false);
  const toast = useToast();

  const save = () => {
    form.close();
    setSubmitted(true);
    if (hargaJual === 0 || (adaStok && hargaBeli === 0)) {
      toast.show('Ada kolom wajib yang belum diisi. Lihat tulisan merah di bawah kolomnya.', 'error');
      return;
    }
    if (adaStok && isBelowCost(hargaJual, hargaBeli)) {
      setConfirmRugi(true);
      return;
    }
    toast.show('Contoh saja: produk disimpan.');
  };

  return (
    <View style={styles.flex}>
      <KeypadFormScroll form={form}>
        <PreviewSection
          title="Telur Ayam (Tambah Produk)"
          note="Tekan kolom harga untuk membuka Keypad Rupiah, kolom stok untuk Keypad Jumlah."
        >
          <View ref={form.fieldRef('hargaJual')}>
            <RupiahField
              label="Harga Jual"
              required
              suffix="/kg"
              error={jualKosong}
              message={jualKosong ? 'Isi harga jual per kg.' : undefined}
              {...form.rupiahProps('hargaJual')}
            />
          </View>
          <View ref={form.fieldRef('stokAwal')}>
            <JumlahField label="Stok Saat Ini" {...form.fieldProps('stokAwal')} />
          </View>
          {/* Selalu tampil, terkunci selama Stok Saat Ini 0 (sama dengan Tambah Produk P-04, Log Q-55) */}
          <View ref={form.fieldRef('hargaBeli')}>
            <RupiahField
              label="Harga Beli Stok Saat Ini"
              required
              suffix="/kg"
              locked={!adaStok}
              error={adaStok && (rugi || beliKosong)}
              message={
                !adaStok
                  ? COST_LOCKED_MESSAGE
                  : rugi
                    ? belowCostMessage(hargaJual, hargaBeli, '/kg')
                    : beliKosong
                      ? 'Isi harga beli per kg, karena Stok Saat Ini lebih dari 0.'
                      : 'Harga beli per kg.'
              }
              {...form.rupiahProps('hargaBeli')}
              onPress={adaStok ? form.rupiahProps('hargaBeli').onPress : () => toast.show(COST_LOCKED_MESSAGE, 'info')}
            />
          </View>
          <View style={{ marginTop: t.space.sm }}>
            <AppButton label="Simpan Produk" onPress={save} />
          </View>
        </PreviewSection>
        <PreviewSection title="Mode ubah (Edit Produk)" note="Harga lama tersorot; angka pertama yang diketik menggantikannya.">
          <View ref={form.fieldRef('hargaUbah')}>
            <RupiahField label="Harga Jual" required suffix="/kg" {...form.rupiahProps('hargaUbah')} />
          </View>
        </PreviewSection>
      </KeypadFormScroll>

      {/* Konfirmasi jual rugi (C.5), dialog K-05a */}
      <ConfirmDialog
        visible={confirmRugi}
        title="Harga beli lebih mahal dari harga jual"
        confirmLabel="Tetap simpan"
        cancelLabel="Periksa lagi"
        onCancel={() => setConfirmRugi(false)}
        onConfirm={() => {
          setConfirmRugi(false);
          toast.show('Contoh saja: produk disimpan walau harga beli lebih mahal.');
        }}
      >
        <AppText>{belowCostMessage(hargaJual, hargaBeli, '/kg')}</AppText>
        <AppText>Kalau memang sengaja dijual rugi (misalnya cuci gudang), produk tetap bisa disimpan.</AppText>
      </ConfirmDialog>
    </View>
  );
}

const TOTAL = 57500;

/**
 * Versi dialog (Fitur 2, Uang Diterima): keypad selalu tampil tanpa [Selesai]. Tombol cepat (Uang pas,
 * 50.000, 100.000) dan cara bayar dibuat di halaman Pembayaran (T-08); di sini hanya kolom uang + keypad.
 */
function DialogExample() {
  const { t } = useAppTheme();
  const gutter = useGutter();
  const [entry, setEntry] = useState<RupiahEntry>(emptyRupiah);
  const toast = useToast();

  const received = rupiahValue(entry.text);
  const short = TOTAL - received;

  return (
    <View style={styles.flex}>
      <ScrollView
        contentContainerStyle={[
          contentStyle,
          { paddingHorizontal: size.screenGutter, paddingTop: t.space.sm, paddingBottom: t.space.lg, gap: t.space.md },
        ]}
      >
        <View style={styles.spread}>
          <AppText variant="section" style={styles.shrink}>
            Total belanja
          </AppText>
          <AppText variant="amount" style={styles.noShrink}>
            {formatRupiah(TOTAL)}
          </AppText>
        </View>
        <RupiahField label="Uang Diterima" entry={entry} active />
        {received > 0 && short <= 0 && (
          <View style={styles.spread} accessibilityLiveRegion="polite">
            <AppText style={styles.shrink}>Kembalian</AppText>
            <AppText variant="bodyStrong" num style={styles.noShrink}>
              {formatRupiah(-short)}
            </AppText>
          </View>
        )}
      </ScrollView>

      <KeypadRupiah entry={entry} onChange={setEntry} />
      <View style={{ paddingHorizontal: gutter, paddingTop: t.space.sm, paddingBottom: t.space.lg, backgroundColor: t.screenBackground }}>
        <AppButton
          label="Simpan Transaksi"
          disabled={short > 0}
          // Teks alasan disetujui pemilik (Q-02)
          disabledReason={received === 0 ? 'Isi uang diterima dulu' : `Uang diterima masih kurang ${formatRupiah(short)}`}
          onPress={() => toast.show(`Contoh saja: transaksi disimpan, kembalian ${formatRupiah(-short)}`)}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  hidden: { display: 'none' },
  controls: { flexDirection: 'row' },
  // Nominal tidak pernah dipatah; teks di sebelahnya yang turun baris (Log 5, Ukuran huruf)
  spread: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
  shrink: { flexShrink: 1 },
  noShrink: { flexShrink: 0 },
});
