import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppButton } from '@/components/AppButton';
import { AppHeader } from '@/components/AppHeader';
import { AppText } from '@/components/AppText';
import { ConfirmDialog, DialogBullet } from '@/components/ConfirmDialog';
import { contentStyle, useScrollEndSpace } from '@/components/layout';
import { ModeSwitch } from '@/components/ModeSwitch';
import { noBreak } from '@/components/noBreak';
import { PickerField } from '@/components/PickerField';
import { PreviewSection } from '@/components/PreviewSection';
import { ProductCard } from '@/components/ProductCard';
import { ActionSheet } from '@/components/Sheet';
import { useToast } from '@/components/Toast';
import { useAppTheme } from '@/theme/ThemeContext';
import { size } from '@/theme/tokens';

type Dialog = 'hapus' | 'belumBisa' | 'rugi' | null;

const CATEGORIES = [
  { value: 'sembako', label: 'Sembako' },
  { value: 'minuman', label: 'Minuman' },
  { value: 'makanan-ringan', label: 'Makanan Ringan' },
  { value: 'rokok', label: 'Rokok' },
  { value: 'kebutuhan-rumah', label: 'Kebutuhan Rumah' },
] as const;
type Category = (typeof CATEGORIES)[number]['value'];

/** K-05 Dialog konfirmasi, action sheet, bottom sheet, toast (brief §8, Fitur 1 §1.2 dan §1.7). */
export default function DialogSheetScreen() {
  const { t } = useAppTheme();
  // Isi berakhir di atas bilah navigasi HP + jarak lega (Log Q-383)
  const endSpace = useScrollEndSpace();
  const toast = useToast();
  const [dialog, setDialog] = useState<Dialog>(null);
  const [sheet, setSheet] = useState(false);
  const [category, setCategory] = useState<Category | null>(null);
  const close = () => setDialog(null);

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: t.screenBackground }]} edges={['left', 'right']}>
      <AppHeader title={`Dialog & sheet (${noBreak('K-05')})`} onBack={() => router.back()} />
      <ScrollView contentContainerStyle={[contentStyle, { paddingBottom: endSpace }]}>
        <View style={{ paddingHorizontal: size.screenGutter, paddingTop: t.space.lg, gap: t.space.sm }}>
          <AppText variant="caption">Coba setiap contoh di kedua mode tampilan:</AppText>
          <ModeSwitch />
        </View>

        <PreviewSection title="Dialog konfirmasi" note="Lapisan gelap di belakang; [Batal] selalu di kiri. Menekan di luar dialog atau tombol kembali HP = Batal.">
          <AppButton label="Hapus Kopi ABC (aksi berbahaya)" variant="dangerOutline" onPress={() => setDialog('hapus')} />
          <AppButton label="Hapus Gula Pasir (belum bisa)" variant="secondary" onPress={() => setDialog('belumBisa')} />
          <AppButton label="Simpan harga di bawah modal (biasa)" variant="secondary" onPress={() => setDialog('rugi')} />
        </PreviewSection>

        <PreviewSection title="Action sheet" note="Tekan kartu produk untuk membuka pilihan Edit / Hapus (Fitur 1 §1.2).">
          <ProductCard
            name="Kopi ABC"
            category="Minuman"
            price="Rp2.000/pcs"
            stock="Stok: 0 pcs"
            status="out"
            icon="cup-outline"
            onPress={() => setSheet(true)}
          />
        </PreviewSection>

        <PreviewSection title="Bottom sheet" note="Kolom pilihan membuka daftar dari bawah; memilih langsung mengisi kolom.">
          <PickerField<Category>
            label="Kategori"
            required
            placeholder="Pilih kategori"
            sheetTitle="Pilih kategori"
            options={[...CATEGORIES]}
            value={category}
            onChange={setCategory}
            footerActions={[
              {
                label: 'Tambah kategori baru',
                icon: 'plus',
                onPress: () => toast.show(noBreak('Contoh saja: tambah kategori baru dibuat di halaman Tambah Produk (P-04).'), 'info'),
              },
            ]}
          />
        </PreviewSection>

        <PreviewSection title="Toast" note="Pesan singkat di bawah layar, hilang sendiri (3–7 detik), bisa ditekan untuk menutup.">
          <AppButton label="Contoh sukses" variant="secondary" onPress={() => toast.show('Perubahan disimpan')} />
          <AppButton
            label="Contoh gagal"
            variant="secondary"
            onPress={() => toast.show('Gagal menyimpan. Coba lagi; data yang sudah diisi tidak hilang.', 'error')}
          />
          <AppButton label="Contoh info" variant="secondary" onPress={() => toast.show('2 produk dimasukkan ke Rencana Belanja', 'info')} />
        </PreviewSection>
      </ScrollView>

      <ActionSheet
        visible={sheet}
        title="Kopi ABC"
        onClose={() => setSheet(false)}
        actions={[
          {
            label: 'Edit Produk',
            icon: 'square-edit-outline',
            onPress: () => toast.show(noBreak('Contoh saja: halaman Edit Produk dibuat di P-06.'), 'info'),
          },
          { label: 'Hapus Produk', icon: 'trash-can-outline', danger: true, onPress: () => setDialog('hapus') },
        ]}
      />

      {/* Teks dialog dari spesifikasi Fitur 1 §1.7 */}
      <ConfirmDialog
        visible={dialog === 'hapus'}
        danger
        title="Hapus Produk?"
        confirmLabel="Hapus"
        onCancel={close}
        onConfirm={() => {
          close();
          toast.show('Kopi ABC dihapus dari daftar produk');
        }}
      >
        &ldquo;Kopi ABC&rdquo; akan dihapus dari daftar produk. Riwayat transaksi dan laporan tetap tersimpan.
      </ConfirmDialog>
      <ConfirmDialog visible={dialog === 'belumBisa'} title="Produk Belum Bisa Dihapus" onCancel={close}>
        <DialogBullet>Stok masih 25 pcs. Kosongkan lewat Sesuaikan Stok terlebih dahulu.</DialogBullet>
        <DialogBullet>Produk masih ada di Rencana Belanja.</DialogBullet>
      </ConfirmDialog>
      <ConfirmDialog
        visible={dialog === 'rugi'}
        title="Harga beli lebih mahal dari harga jual"
        confirmLabel="Tetap simpan"
        cancelLabel="Periksa lagi"
        onCancel={close}
        onConfirm={() => {
          close();
          toast.show('Produk disimpan');
        }}
      >
        <AppText>Harga beli Rp26.000/kg lebih mahal dari harga jual Rp20.000/kg. Produk ini dijual rugi.</AppText>
        <AppText>Kalau memang sengaja dijual rugi (misalnya cuci gudang), produk tetap bisa disimpan.</AppText>
      </ConfirmDialog>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
});
