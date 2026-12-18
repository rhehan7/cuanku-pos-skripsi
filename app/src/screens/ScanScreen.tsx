import { CameraView, useCameraPermissions, type BarcodeScanningResult, type BarcodeType } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { AppState, Linking, StyleSheet, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppButton } from '@/components/AppButton';
import { AppHeader } from '@/components/AppHeader';
import { AppText } from '@/components/AppText';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Icon } from '@/components/Icon';
import { contentStyle } from '@/components/layout';
import { noBreak } from '@/components/noBreak';
import { putScanResult, requestSearchFocus } from '@/components/scanHandoff';
import { heldQty, loadEditCart } from '@/db/edit-draft';
import { loadCart } from '@/db/keranjang';
import { getTransaction } from '@/db/transaksi-baca';
import { listProducts } from '@/db/produk';
import { cleanScan, isDigitsOnly, scanOutcome } from '@/domain/scan';
import { useAppTheme } from '@/theme/ThemeContext';
import { colors, size } from '@/theme/tokens';

/** Jenis barcode produk (garis-garis): EAN/UPC di kemasan, Code 128/39 dan ITF di sebagian produk. QR tidak dibaca. */
const BARCODE_TYPES: BarcodeType[] = ['ean13', 'ean8', 'upc_a', 'upc_e', 'code128', 'code39', 'itf14'];
/** Barcode belum terbaca selama ini sejak kamera siap → saran cara memindai (jangan pernah diam). */
const SLOW_HINT_MS = 8000;

type Dialog =
  | { kind: 'unknown'; code: string }
  | { kind: 'out'; name: string }
  | { kind: 'notDigits'; code: string };

/**
 * T-02 Scan barcode (Fitur 2 §2.1). Kamera membaca barcode produk:
 * - Dari Catat Transaksi (bawaan): dikenal → Isi Jumlah (halaman Scan diganti, jadi Kembali dari Isi Jumlah langsung ke
 *   Catat Transaksi); sudah di keranjang → Isi Jumlah mode ubah, produk pcs langsung +1 (§2.1 "jumlahnya bertambah");
 *   habis → dijelaskan; tidak dikenal → Dialog Barcode Tidak Dikenal [Scan Ulang] / [Cari Manual].
 * - Dari Tambah/Edit Produk (`?untuk=produk&kunci=…`): angkanya dititipkan untuk kolom Barcode, lalu kembali ke form.
 * - Pratinjau dan uji otomatis (`?contoh=<angka>`): tanpa kamera, angka itu diproses seolah terbaca.
 * Izin kamera diminta saat halaman dibuka; ditolak → penjelasan + tombol izin / Pengaturan HP, dan jalan lain (cari /
 * ketik manual) selalu ada.
 */
export default function ScanScreen() {
  const { mode, t } = useAppTheme();
  const klasik = mode === 'klasik';
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ untuk?: string; kunci?: string; contoh?: string; edit?: string }>();
  const forProduct = params.untuk === 'produk';
  const sample = params.contoh;
  const [permission, requestPermission, getPermission] = useCameraPermissions();
  const [ready, setReady] = useState(false);
  const [cameraError, setCameraError] = useState(false);
  const [slow, setSlow] = useState(false);
  const [torch, setTorch] = useState(false);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  // Kamera mengirim hasil berkali-kali per detik; hanya hasil pertama yang diproses sampai user memilih Scan Ulang
  const handling = useRef(false);

  // Izin belum pernah ditanyakan → langsung ditanyakan (satu ketukan lebih sedikit). Kembali dari Pengaturan HP → dicek lagi.
  useEffect(() => {
    if (sample || !permission || permission.granted || permission.status !== 'undetermined') return;
    requestPermission();
  }, [sample, permission, requestPermission]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (appState) => appState === 'active' && getPermission());
    return () => sub.remove();
  }, [getPermission]);

  // Saran bila barcode belum juga terbaca beberapa detik setelah kamera siap
  useEffect(() => {
    if (!ready) return;
    const timer = setTimeout(() => setSlow(true), SLOW_HINT_MS);
    return () => clearTimeout(timer);
  }, [ready]);

  const manual = () => {
    // Catat Transaksi: kolom cari langsung aktif; form produk: kembali ke kolom Barcode untuk diketik
    if (!forProduct) requestSearchFocus();
    router.back();
  };

  const handle = (data: string) => {
    if (handling.current) return;
    handling.current = true;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    if (forProduct) {
      const code = cleanScan(data);
      if (!isDigitsOnly(code)) {
        setDialog({ kind: 'notDigits', code });
        return;
      }
      if (params.kunci) putScanResult(params.kunci, code);
      router.back();
      return;
    }
    // Mode Edit Transaksi (T-14, `?edit=<id>`): isi = draf edit, dan jumlah produk di transaksi itu ikut tersedia
    const editId = params.edit;
    const editTx = editId ? getTransaction(editId) : null;
    const products = editId ? listProducts().map((product) => ({ ...product, stock: product.stock + heldQty(editTx, product.id) })) : listProducts();
    const outcome = scanOutcome(products, data, editId ? (loadEditCart(editId)?.items ?? []) : loadCart().items);
    const editParams = editId ? { edit: editId, dari: 'pilih' } : {};
    if (outcome.kind === 'unknown') setDialog({ kind: 'unknown', code: outcome.code });
    else if (outcome.kind === 'out') setDialog({ kind: 'out', name: outcome.product.name });
    // replace: halaman Scan tidak tertinggal di tumpukan, Kembali dari Isi Jumlah langsung ke Catat Transaksi
    else if (outcome.kind === 'open') router.replace({ pathname: '/t03', params: { id: outcome.product.id, ...editParams } });
    else router.replace({ pathname: '/t03', params: { id: outcome.product.id, ubah: '1', scan: String(outcome.added), ...editParams } });
  };

  // Pratinjau / uji otomatis: angka contoh diproses seolah terbaca, sesaat setelah halaman tampil. Effect Event: memakai
  // `handle` terbaru tanpa menjalankan ulang pengatur waktunya setiap halaman digambar ulang.
  const processSample = useEffectEvent((code: string) => handle(code));
  useEffect(() => {
    if (!sample) return;
    const timer = setTimeout(() => processSample(sample), 700);
    return () => clearTimeout(timer);
  }, [sample]);

  const again = () => {
    setDialog(null);
    handling.current = false;
  };

  const granted = !!permission?.granted;
  const showCamera = !sample && granted && !cameraError;
  const blocked = !sample && permission && !granted && permission.status !== 'undetermined';
  const manualLabel = forProduct ? 'Ketik Manual' : 'Cari Manual';

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: colors.scrim }]} edges={['left', 'right']}>
      <AppHeader title="Scan Barcode" onBack={() => router.back()} />

      <View style={styles.flex}>
        {showCamera && (
          <CameraView
            style={StyleSheet.absoluteFill}
            facing="back"
            enableTorch={torch}
            barcodeScannerSettings={{ barcodeTypes: BARCODE_TYPES }}
            // Dihentikan selama dialog terbuka (cara yang dianjurkan dokumentasi expo-camera)
            onBarcodeScanned={dialog ? undefined : (barcodeScanningResult: BarcodeScanningResult) => handle(barcodeScanningResult.data)}
            onCameraReady={() => setReady(true)}
            onMountError={() => setCameraError(true)}
            accessibilityLabel="Kamera pembaca barcode"
          />
        )}

        {blocked || cameraError ? (
          <View style={[styles.center, contentStyle, { padding: size.screenGutter, gap: t.space.md }]}>
            <Icon name="camera-off-outline" size={56} color={colors.inverseOnSurface} />
            <AppText variant="section" color="inverseOnSurface" style={styles.textCenter}>
              {cameraError ? 'Kamera tidak bisa dibuka' : 'Izinkan kamera'}
            </AppText>
            <AppText color="inverseOnSurface" style={styles.textCenter}>
              {noBreak(
                cameraError
                  ? `Kamera sedang dipakai aplikasi lain atau tidak tersedia di HP ini. Tutup aplikasi kamera lain lalu coba lagi, atau tekan ${manualLabel}.`
                  : permission?.canAskAgain
                    ? 'Kamera dipakai untuk membaca barcode produk. Tidak ada foto yang disimpan.'
                    : 'Izin kamera sudah ditolak di HP ini. Buka Pengaturan HP, pilih Izin → Kamera → Izinkan, lalu kembali ke sini.',
              )}
            </AppText>
            {!cameraError &&
              (permission?.canAskAgain ? (
                <AppButton label="Izinkan Kamera" icon="camera-outline" onPress={() => requestPermission()} />
              ) : (
                <AppButton label="Buka Pengaturan HP" icon="cog-outline" onPress={() => Linking.openSettings()} />
              ))}
          </View>
        ) : (
          // Bingkai bidik + petunjuk di atas gambar kamera (tidak menghalangi sentuhan)
          <View style={[styles.center, { padding: size.screenGutter, gap: t.space.md }]} pointerEvents="none">
            <View style={[styles.frame, { borderRadius: t.radius.card }]} />
            <View style={[styles.pill, { paddingHorizontal: t.space.md, paddingVertical: t.space.sm, borderRadius: t.radius.card }]}>
              <AppText color="inverseOnSurface" style={styles.textCenter} accessibilityLiveRegion="polite">
                {sample
                  ? `Contoh: membaca barcode ${sample}`
                  : slow
                    ? noBreak(`Barcode belum terbaca. Dekatkan HP, pastikan barcode terang dan tidak terlipat, atau tekan ${manualLabel}.`)
                    : 'Arahkan kamera ke garis barcode produk.'}
              </AppText>
            </View>
          </View>
        )}
      </View>

      {/* Tombol di bawah: senter (warung sering redup) dan jalan lain bila barcode tidak terbaca */}
      <View style={[styles.bottom, { padding: size.screenGutter, paddingBottom: insets.bottom + size.screenGutter }]}>
        {/* Klasik bersusun (label panjang "Nyalakan senter" tidak turun baris), Modern berdampingan */}
        <View style={[contentStyle, !klasik && styles.row, { gap: t.space.md }]}>
          {showCamera && (
            <View style={!klasik && styles.flex}>
              <AppButton
                label={klasik ? (torch ? 'Matikan senter' : 'Nyalakan senter') : 'Senter'}
                icon={torch ? 'flashlight-off' : 'flashlight'}
                variant="secondary"
                onPress={() => setTorch((current) => !current)}
              />
            </View>
          )}
          <View style={!klasik && styles.flex}>
            <AppButton label={manualLabel} icon={forProduct ? 'keyboard-outline' : 'magnify'} variant="secondary" onPress={manual} />
          </View>
        </View>
      </View>

      <ConfirmDialog
        visible={dialog?.kind === 'unknown'}
        title="Barcode Tidak Dikenal"
        cancelLabel="Scan Ulang"
        onCancel={again}
        confirmLabel="Cari Manual"
        onConfirm={manual}
      >
        <AppText num>{dialog?.kind === 'unknown' ? `${dialog.code} belum terdaftar di produk mana pun.` : ''}</AppText>
        {/* Kalimat dari pemilik (04/11/2026; tanpa huruf tebal, pemilik 05/11/2026) */}
        <AppText>Mungkin ini produk baru atau barcodenya belum diisi di produknya? Silahkan tambahkan atau lengkapi dulu lewat Kelola Produk & Stok.</AppText>
      </ConfirmDialog>
      <ConfirmDialog visible={dialog?.kind === 'out'} title="Stok habis" cancelLabel="Scan Ulang" onCancel={again}>
        <AppText>{dialog?.kind === 'out' ? noBreak(`${dialog.name} habis, jadi belum bisa dijual. Tambah stoknya lewat Kelola Produk & Stok.`) : ''}</AppText>
      </ConfirmDialog>
      <ConfirmDialog
        visible={dialog?.kind === 'notDigits'}
        title="Barcode tidak bisa dipakai"
        cancelLabel="Scan Ulang"
        onCancel={again}
        confirmLabel="Ketik Manual"
        onConfirm={manual}
      >
        <AppText>{dialog?.kind === 'notDigits' ? `Barcode yang terbaca (${dialog.code}) berisi huruf atau simbol. Barcode produk hanya berisi angka.` : ''}</AppText>
      </ConfirmDialog>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  textCenter: { textAlign: 'center' },
  row: { flexDirection: 'row' },
  // Bingkai lebar-pendek seperti bentuk barcode garis; tepi putih tebal supaya terlihat di atas gambar apa pun
  frame: { width: '86%', maxWidth: 360, aspectRatio: 2, borderWidth: 3, borderColor: colors.surfaceContainerLowest },
  pill: { backgroundColor: 'rgba(0,0,0,0.6)', maxWidth: 360 },
  // Panel tombol berlatar terang (Log Q-411): tombol bilah navigasi HP di bawahnya selalu gelap, jadi panel gelap
  // membuat tombol ◁ ○ □ hampir tidak terlihat
  bottom: { backgroundColor: colors.surfaceContainerLowest },
});
