import { router, type Href } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppButton } from '@/components/AppButton';
import { AppText } from '@/components/AppText';
import { FontSizeChoice } from '@/components/FontSizeChoice';
import { contentStyle, useScrollEndSpace } from '@/components/layout';
import { ListRow } from '@/components/ListRow';
import { ModeSwitch } from '@/components/ModeSwitch';
import { noBreak } from '@/components/noBreak';
import { pinCaptureAllowed, setPinCaptureForTesting } from '@/components/PinSheet';
import { PreviewSection } from '@/components/PreviewSection';
import { Segmented } from '@/components/Segmented';
import { useToast } from '@/components/Toast';
import { seedBusyStoreYear, type BusyStoreProgress } from '@/preview/data-toko-ramai';
import { useAppTheme, type PreviewBackground } from '@/theme/ThemeContext';
import { colors, size } from '@/theme/tokens';

/** Halaman yang sudah dibuat di kode; tambah baris di sini setiap halaman baru (Log Desain bagian 4). */
const PAGES: { id: string; title: string; status: string; href: Href }[] = [
  { id: 'K-01', title: 'Fondasi visual', status: 'Draf v2', href: '/k01' },
  { id: 'K-02', title: 'Keypad Jumlah', status: 'Draf v3', href: '/k02' },
  { id: 'K-03', title: 'Satuan kg/gram + tooltip', status: 'Draf v9', href: '/k03' },
  { id: 'K-04', title: 'Keypad Rupiah', status: 'Draf v1', href: '/k04' },
  { id: 'K-05', title: 'Dialog, action sheet, bottom sheet, toast', status: 'Draf v1', href: '/k05' },
  { id: 'Galat', title: 'Layar kesalahan (contoh halaman yang error)', status: 'Draf v1', href: '/galat' },
  { id: 'U-01', title: 'Dashboard', status: 'Draf v4', href: '/u01' },
  { id: 'U-02', title: 'Pengaturan Toko', status: 'Draf v5', href: '/u02' },
  { id: 'U-03', title: 'Aktivasi Toko', status: 'Draf v1', href: '/u03' },
  { id: 'U-04 · U-05', title: 'Pemberitahuan fitur + banner HP dicabut / toko nonaktif', status: 'Draf v1', href: '/u04' },
  { id: 'P-01', title: 'Kelola Produk & Stok — tab Semua Produk', status: 'Draf v2', href: '/p01' },
  { id: 'P-03', title: 'Kelola Produk & Stok — tab Stok Menipis', status: 'Draf v6', href: { pathname: '/p01', params: { tab: 'menipis' } } },
  { id: 'P-02', title: 'Action sheet Edit/Hapus (tekan kartu produk)', status: 'Draf v1', href: '/p01' },
  { id: 'P-04', title: 'Tambah Produk', status: 'Draf v3', href: '/p04' },
  { id: 'P-05', title: 'Pengaturan Harga (contoh Telur Ayam)', status: 'Draf v9', href: '/p05' },
  { id: 'P-06', title: 'Edit Produk (produk pertama di HP ini)', status: 'Draf v1', href: '/p06' },
  { id: 'P-07', title: 'Hapus Produk (tekan kartu produk → Hapus Produk)', status: 'Draf v1', href: '/p01' },
  { id: 'P-12', title: 'Kelola Kategori', status: 'Draf v1', href: '/p12' },
  { id: 'P-09', title: 'Sesuaikan Stok — mode Manual (produk pertama di HP ini)', status: 'Draf v3', href: '/p09' },
  { id: 'P-08', title: 'Dialog Input Data (belanja contoh tertunda)', status: 'Draf v1', href: { pathname: '/p09', params: { contoh: '1' } } },
  { id: 'P-10', title: 'Sesuaikan Stok — mode Riwayat (belanja contoh)', status: 'Draf v1', href: { pathname: '/p09', params: { riwayat: '1' } } },
  { id: 'P-11', title: 'Dialog belanja yang sama (Barang Masuk 50 pcs lalu simpan)', status: 'Draf v2', href: { pathname: '/p09', params: { contoh: '1', manual: '1' } } },
  { id: 'T-01', title: 'Catat Transaksi', status: 'Draf v2', href: '/t01' },
  { id: 'T-02', title: 'Scan barcode (kamera)', status: 'Draf v1', href: '/t02' },
  { id: 'T-02 · dikenal', title: 'Scan — contoh barcode dikenal (Kopi ABC Susu, butuh 13 produk contoh)', status: 'Draf v1', href: { pathname: '/t02', params: { contoh: '8991002101234' } } },
  { id: 'T-02 · tak dikenal', title: 'Scan — contoh Barcode Tidak Dikenal', status: 'Draf v1', href: { pathname: '/t02', params: { contoh: '8991234567890' } } },
  { id: 'T-03 · T-04', title: 'Isi Jumlah + Stok Tidak Cukup (tekan kartu produk di Catat Transaksi)', status: 'Revisi v7', href: '/t01' },
  { id: 'T-05', title: 'Keranjang + Diskon tambahan', status: 'Revisi v6', href: '/t05' },
  { id: 'T-06 · T-07', title: 'Pilih Pelanggan + Tambah Pelanggan (dari Keranjang)', status: 'Draf v1', href: { pathname: '/t05', params: { pelanggan: '1' } } },
  { id: 'T-20', title: 'Kelola Pelanggan (dari Pilih Pelanggan)', status: 'Draf v1', href: '/t20' },
  { id: 'T-08', title: 'Pembayaran: tombol cepat di kolom kanan keypad (isi keranjang dulu)', status: 'Draf v1', href: '/t08' },
  { id: 'T-10', title: 'Layar Nota (transaksi terakhir di HP ini)', status: 'Draf v1', href: '/t10' },
  { id: 'T-11', title: 'Pilih Printer (juga dari [Sambungkan] di Layar Nota; dialog Menghubungkan / gagal)', status: 'Draf v1', href: '/t11' },
  { id: 'Uji printer', title: 'Alat uji printer thermal Bluetooth (hanya di development build)', status: 'Alat uji', href: '/uji-printer' },
  { id: 'T-12', title: 'Riwayat Transaksi (versi spesifikasi; dari [Riwayat] di Catat Transaksi)', status: 'Revisi v7', href: '/t12' },
  { id: 'T-13', title: 'Detail Transaksi (transaksi terakhir; juga dari baris Riwayat)', status: 'Revisi v2', href: '/t13' },
  { id: 'T-14', title: 'Edit Transaksi (Detail Transaksi → [Edit Transaksi]; PIN pemilik bila menyala)', status: 'Draf v1', href: '/t13' },
  { id: 'T-15', title: 'Batalkan Transaksi (Detail Transaksi → [Batalkan Transaksi]; pembanding alasan teks bebas di bagian Pratinjau Detail)', status: 'Draf v1', href: '/t13' },
  { id: 'T-16 – T-19', title: 'Hutang Pelanggan: Terima Pembayaran per pelanggan (dari kartu Hutang di Dashboard)', status: 'Revisi v2', href: '/t16' },
  { id: 'L-01 · L-02', title: 'Laporan (Penjualan, Laba Rugi, Arus Kas) + Pilih Periode', status: 'Draf v1', href: '/l01' },
  { id: 'R-01 · R-02', title: 'Rencana Belanja (tab Rencana) + Tambah / Edit Rencana', status: 'Revisi v2', href: '/r01?tab=rencana' },
  { id: 'R-03', title: 'Rencana Belanja tab Sedang Belanja', status: 'Revisi v2', href: '/r01?tab=sedang' },
  { id: 'R-04', title: 'Rencana Belanja tab Riwayat + Masukkan semua ke stok', status: 'Revisi v2', href: '/r01?tab=riwayat' },
  { id: 'R-04c', title: 'Cari Riwayat Belanja (Q-306)', status: 'Draf', href: '/r04-cari' },
  { id: 'R-02a', title: 'Pilih produk untuk Rencana Belanja (Q-328)', status: 'Draf', href: '/r02-pilih' },
  { id: 'L-09', title: 'Rincian Nilai Stok Barang (Q-333)', status: 'Draf', href: '/l09' },
  { id: 'B-01', title: 'Cadangkan & Pulihkan (Fitur 6)', status: 'Draf', href: '/b01' },
  { id: 'Y-01 · Y-02 · Y-03', title: 'Loyalitas Pelanggan (langsung Data Pelanggan, pilihan periode termasuk arsip) + Buat Periode', status: 'Revisi v2', href: '/y01' },
  { id: 'Pesanan', title: 'Pesanan lewat WhatsApp (tile Pesanan di Dashboard): Keranjang → [Simpan Pesanan] → Nota Pesanan', status: 'Draf v1', href: '/pesanan' },
  { id: 'T-01 · draf', title: 'Catat Transaksi — dialog draf kemarin', status: 'Draf v1', href: { pathname: '/t01', params: { contoh: 'kemarin' } } },
];

/**
 * Layar awal sementara selama fase desain di kode: daftar halaman untuk dicek pemilik di Expo Go.
 * Diganti Dashboard (U-01) setelah halaman aplikasi tersedia.
 */
export default function PratinjauScreen() {
  const { t, previewBackground, setPreviewBackground } = useAppTheme();
  // Isi berakhir di atas bilah navigasi HP + jarak lega (Log Q-383)
  const endSpace = useScrollEndSpace();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.screenBackground }} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={[contentStyle, { paddingBottom: endSpace }]}>
        <View style={{ paddingHorizontal: size.screenGutter, paddingTop: t.space.lg, gap: t.space.sm }}>
          <AppText variant="title">Pratinjau desain</AppText>
          <AppText variant="caption">Cuanku PoS · pilih mode tampilan, lalu buka halaman yang ingin dicek.</AppText>
          <ModeSwitch />
          {/* Semua pembanding UAT di satu halaman, per halaman / sub fitur: versi sekarang + pembanding A, B (Log Q-284) */}
          <AppButton label="Pembanding UAT (uji ke user)" icon="compare-horizontal" variant="secondary" navigate onPress={() => router.navigate('/uat')} />
          {/* Pratinjau Log Q-269: warna latar berlaku di semua halaman (kedua mode) sampai diganti lagi; tersimpan di HP ini */}
          <AppText variant="bodyStrong" style={{ marginTop: t.space.sm }}>
            Pratinjau warna latar halaman (Q-269)
          </AppText>
          <Segmented<PreviewBackground>
            accessibilityLabel="Warna latar halaman"
            options={[
              { value: 'sekarang', label: 'Sekarang' },
              { value: 'a', label: 'A', a11y: 'A, abu kehijauan muda' },
              { value: 'b', label: 'B', a11y: 'B, abu kehijauan' },
              { value: 'c', label: 'C', a11y: 'C, tosca muda' },
            ]}
            value={previewBackground}
            onChange={setPreviewBackground}
          />
          <AppText variant="caption">Sekarang = D (dipilih 19/11) · A abu kehijauan muda · B abu kehijauan · C tosca muda. Berlaku di semua halaman sampai diganti.</AppText>
        </View>

        <PreviewSection title="Halaman" bleed>
          <View style={{ backgroundColor: colors.surfaceContainerLowest, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.outlineVariant }}>
            {PAGES.map((p, i) => (
              <ListRow
                key={p.id}
                divider={i > 0}
                meta={noBreak(p.id)}
                metaRight={p.status}
                title={p.title}
                amount=""
                // navigate (bukan push): ketukan ganda tidak membuka halaman yang sama dua kali (temuan pemilik 05/11/2026)
                onPress={() => router.navigate(p.href)}
              />
            ))}
          </View>
        </PreviewSection>

        <PreviewSection
          title="Ukuran huruf"
          note="Nanti di Pengaturan Toko → Tampilan (U-02). Berlaku di kedua mode dan untuk semua halaman pratinjau di atas."
        >
          <FontSizeChoice />
        </PreviewSection>

        {/* Alat uji (Log Q-180): hanya di mode pengembangan, tidak pernah ada di aplikasi produksi */}
        {__DEV__ && <PinCaptureTool />}
        {__DEV__ && <BusyStoreTool />}
      </ScrollView>
    </SafeAreaView>
  );
}

/**
 * Izinkan screenshot / rekam layar PIN sementara, untuk melaporkan bug di lembar PIN (pemilik 09/11/2026, Log Q-180).
 * Hanya di memori: mati lagi saat aplikasi dibuka ulang, dan tidak berlaku di aplikasi produksi.
 */
function PinCaptureTool() {
  const toast = useToast();
  const [on, setOn] = useState(pinCaptureAllowed);
  return (
    <PreviewSection title="Alat uji PIN" note="Untuk memotret layar PIN saat melaporkan bug. Mati lagi saat aplikasi dibuka ulang; tidak ada di aplikasi produksi.">
      <AppButton
        label={on ? 'Lindungi layar PIN lagi' : 'Izinkan screenshot layar PIN'}
        variant="secondary"
        icon={on ? 'shield-lock-outline' : 'camera-outline'}
        onPress={() => {
          setPinCaptureForTesting(!on);
          setOn(!on);
          toast.show(on ? 'Layar PIN dilindungi lagi dari screenshot dan rekam layar.' : 'Layar PIN boleh di-screenshot sampai aplikasi dibuka ulang.', 'info');
        }}
      />
    </PreviewSection>
  );
}

/**
 * Isi data "toko ramai 1 tahun" untuk uji kinerja dengan data sangat banyak (Log Q-439). Butuh produk yang sudah ada
 * (data uji dari tools/uji/data-uji-kinerja.py); memakan waktu beberapa menit, kemajuannya tampil per hari simulasi.
 */
function BusyStoreTool() {
  const toast = useToast();
  const [progress, setProgress] = useState<BusyStoreProgress | null>(null);
  const [isRunning, setRunning] = useState(false);
  return (
    <PreviewSection title="Alat uji kinerja" note="Mengisi ±45.000 transaksi setahun, hutang, belanja, pesanan, dan catatan kas lewat jalur simpan aplikasi. Butuh beberapa menit; jangan tutup aplikasi.">
      <AppButton
        label={isRunning ? 'Sedang mengisi data…' : 'Isi data toko ramai 1 tahun'}
        variant="secondary"
        icon="database-plus-outline"
        disabled={isRunning}
        onPress={async () => {
          setRunning(true);
          const saved = await seedBusyStoreYear(setProgress);
          setRunning(false);
          toast.show(`Selesai: ${saved} penjualan tersimpan.`, 'success');
        }}
      />
      {progress && (
        <AppText variant="caption" accessibilityLiveRegion="polite">
          Hari {progress.day} dari {progress.days} · {progress.sales} penjualan
        </AppText>
      )}
    </PreviewSection>
  );
}
