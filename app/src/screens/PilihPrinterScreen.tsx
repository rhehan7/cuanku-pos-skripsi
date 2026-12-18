import { router, useNavigation } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Linking, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppButton } from '@/components/AppButton';
import { AppHeader } from '@/components/AppHeader';
import { AppText } from '@/components/AppText';
import { ChoiceList } from '@/components/ChoiceList';
import { Icon } from '@/components/Icon';
import { contentStyle } from '@/components/layout';
import { useToast } from '@/components/Toast';
import type { PaperWidth } from '@/domain/escpos';
import {
  ensureScanPermission,
  isPrinterCandidate,
  PESAN_PRINTER,
  printer,
  printerAvailable,
  printerErrorCode,
  scanPermissionError,
  startScan,
  type PrinterDevice,
} from '@/printer/printer';
import { connectPrinter, preparePrinter, setPaper } from '@/printer/printerStore';
import { PAPER_OPTIONS, usePrinter } from '@/printer/usePrinter';
import { useAppTheme } from '@/theme/ThemeContext';
import { colors, size } from '@/theme/tokens';

type ScanState = { kind: 'mencari' } | { kind: 'selesai' } | { kind: 'gagal'; text: string; openSettings?: boolean };

type ScanSetters = { paired: (printerDevice: PrinterDevice[]) => void; found: (printerDevice: PrinterDevice) => void; state: (scanState: ScanState) => void };

/** Penerima hasil pencarian untuk halaman ini (dari pengubah keadaan React yang tetap). */
function scanSetters(
  setPaired: (printerDevice: PrinterDevice[]) => void,
  setFound: (update: (list: PrinterDevice[]) => PrinterDevice[]) => void,
  setScan: (scanState: ScanState) => void,
  stopScan: { current: (() => void) | null },
): ScanSetters {
  return {
    paired: setPaired,
    // Android bisa mengabarkan perangkat yang sama lebih dari sekali (nama menyusul): yang lama diganti
    found: (device) => setFound((list) => [...list.filter((existing) => existing.address !== device.address), device]),
    state: (next) => {
      // Pencarian selesai / gagal: tidak ada lagi yang perlu dihentikan
      if (next.kind !== 'mencari') stopScan.current = null;
      setScan(next);
    },
  };
}

/**
 * Pencarian printer: izin + Bluetooth dulu (dialog bila perlu), lalu izin mencari ("Perangkat di sekitar" / Lokasi di HP
 * lama), lalu cari ±12 detik. Hasil dikabarkan lewat `on`; hasilnya fungsi untuk menghentikan pencarian (null = tidak
 * jadi mencari). Gagal menyiapkan → dialog menjelaskan sebabnya, halaman menyediakan [Coba lagi].
 */
async function runScan(setters: ScanSetters): Promise<(() => void) | null> {
  try {
    if (!(await preparePrinter())) {
      setters.state({ kind: 'gagal', text: 'Printer belum bisa dicari. Perbaiki yang dijelaskan tadi, lalu tekan Coba lagi.' });
      return null;
    }
    const perm = await ensureScanPermission();
    if (perm !== 'granted') {
      setters.state({ kind: 'gagal', text: PESAN_PRINTER[scanPermissionError()], openSettings: perm === 'blocked' });
      return null;
    }
    setters.paired(await printer.pairedDevices());
    return await startScan(setters.found, () => setters.state({ kind: 'selesai' }));
  } catch (error) {
    setters.state({ kind: 'gagal', text: PESAN_PRINTER[printerErrorCode(error)] });
    return null;
  }
}

/**
 * T-11 Pilih Printer (spesifikasi §2.7, Log Q-190): halaman buatan aplikasi sendiri, bukan pengaturan Bluetooth HP.
 * - Printer terakhir di atas, lalu perangkat yang ditemukan; [Cari] mengulang pencarian (otomatis saat halaman dibuka).
 * - Hanya calon printer yang tampil (tanpa nama, BLE saja, earphone/HP/laptop disembunyikan); sisanya lewat tautan.
 *   Printer yang pernah dipasangkan tetap tampil walau tidak terdeteksi pencarian (sebagian printer berhenti menyiarkan
 *   diri setelah dipasangkan).
 * - Memilih → dialog Menghubungkan → berhasil: kembali ke halaman asal, status tersambung; gagal: dialog dengan [Coba Lagi].
 * - Lebar kertas di bawah (disimpan bersama printer).
 */
export default function PilihPrinterScreen() {
  const { t } = useAppTheme();
  const toast = useToast();
  const navigation = useNavigation();
  const { saved, status, paper } = usePrinter();
  const [found, setFound] = useState<PrinterDevice[]>([]);
  const [paired, setPaired] = useState<PrinterDevice[]>([]);
  const [scan, setScan] = useState<ScanState | null>(printerAvailable ? { kind: 'mencari' } : null);
  const [showAll, setShowAll] = useState(false);
  const stopScan = useRef<(() => void) | null>(null);

  const stop = () => {
    stopScan.current?.();
    stopScan.current = null;
  };

  const searchAgain = () => {
    stop();
    setFound([]);
    setScan({ kind: 'mencari' });
    void runScan(scanSetters(setPaired, setFound, setScan, stopScan)).then((stopScanning) => (stopScan.current = stopScanning));
  };

  // Cari otomatis saat halaman dibuka; pencarian dihentikan saat halaman ditutup (baterai, dan memperlambat sambungan)
  useEffect(() => {
    if (!printerAvailable) return;
    let closed = false;
    void runScan(scanSetters(setPaired, setFound, setScan, stopScan)).then((stopScanning) => {
      // Halaman sudah ditutup sebelum pencarian sempat dimulai: langsung dihentikan
      if (closed) stopScanning?.();
      else stopScan.current = stopScanning;
    });
    return () => {
      closed = true;
      stopScan.current?.();
    };
  }, []);
  // Halaman lain menutupi (mis. Pengaturan HP dibuka dari dialog izin): pencarian dihentikan juga
  useEffect(() => navigation.addListener('blur', () => stopScan.current?.()), [navigation]);

  const choose = async (device: Pick<PrinterDevice, 'address' | 'name'> & { paired?: boolean }) => {
    stop();
    if (scan?.kind === 'mencari') setScan({ kind: 'selesai' });
    if (await connectPrinter({ address: device.address, name: device.name }, { unpaired: device.paired === false })) {
      toast.show(`Printer ${device.name} tersambung.`, 'success');
      router.back();
    }
  };

  if (!printerAvailable) {
    return (
      <SafeAreaView style={[styles.flex, { backgroundColor: t.screenBackground }]} edges={['left', 'right', 'bottom']}>
        <AppHeader title="Pilih Printer" onBack={() => router.back()} />
        <View style={[contentStyle, { padding: size.screenGutter }]}>
          <AppText>{PESAN_PRINTER.TIDAK_TERSEDIA}</AppText>
        </View>
      </SafeAreaView>
    );
  }

  // Ditemukan + pernah dipasangkan, tanpa printer terakhir (sudah di atas) dan tanpa alamat ganda
  const others = [...found, ...paired.filter((pairedDevice) => !found.some((foundDevice) => foundDevice.address === pairedDevice.address))].filter((device) => device.address !== saved?.address);
  const candidates = others.filter(isPrinterCandidate);
  const hidden = others.length - candidates.length;
  const shown = showAll ? others : candidates;
  const searching = scan?.kind === 'mencari';

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: t.screenBackground }]} edges={['left', 'right', 'bottom']}>
      <AppHeader title="Pilih Printer" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={[contentStyle, { padding: size.screenGutter, gap: t.space.md, paddingBottom: t.space.xl }]}>
        {saved && (
          <View style={{ gap: t.space.sm }}>
            <AppText variant="section">Printer terakhir</AppText>
            <DeviceRow
              name={saved.name}
              note={status === 'tersambung' ? 'Tersambung' : status === 'menyambung' ? 'Sedang menyambung…' : 'Belum tersambung'}
              connected={status === 'tersambung'}
              onPress={() => (status === 'tersambung' ? router.back() : void choose(saved))}
            />
          </View>
        )}

        <View style={{ gap: t.space.sm }}>
          <View style={[styles.row, { gap: t.space.sm }]}>
            <AppText variant="section" style={styles.flex}>
              Perangkat ditemukan
            </AppText>
            <AppButton
              label={searching ? 'Mencari…' : 'Cari'}
              accessibilityLabel={searching ? 'Sedang mencari printer' : 'Cari printer lagi'}
              icon="refresh"
              variant="text"
              compact
              edge="end"
              disabled={searching}
              disabledReason="Sedang mencari printer di sekitar, tunggu sebentar."
              reasonBelow={false}
              onPress={searchAgain}
            />
          </View>
          {searching && <AppText color="onSurfaceVariant">Mencari printer di sekitar… Nyalakan printer dan dekatkan ke HP.</AppText>}
          {scan?.kind === 'gagal' && (
            <View style={{ gap: t.space.sm }}>
              <AppText color="error">{scan.text}</AppText>
              {scan.openSettings ? (
                <AppButton label="Buka Pengaturan" variant="secondary" icon="cog-outline" onPress={() => void Linking.openSettings()} />
              ) : (
                <AppButton label="Coba lagi" variant="secondary" icon="refresh" onPress={searchAgain} />
              )}
            </View>
          )}
          {shown.map((device) => (
            <DeviceRow key={device.address} name={device.name} note={device.paired ? 'Pernah dipasangkan dengan HP ini' : 'Belum dipasangkan'} onPress={() => void choose(device)} />
          ))}
          {scan?.kind === 'selesai' && candidates.length === 0 && (
            <AppText color="onSurfaceVariant">Printer tidak ditemukan. Pastikan printer menyala dan dekat dengan HP, lalu tekan Cari.</AppText>
          )}
          {hidden > 0 && (
            <AppButton
              label={showAll ? 'Sembunyikan perangkat lain' : `Tampilkan ${hidden} perangkat lain`}
              variant="text"
              onPress={() => {
                setShowAll(!showAll);
                if (!showAll) toast.show('Perangkat lain biasanya earphone, HP, atau jam, bukan printer.', 'info');
              }}
            />
          )}
        </View>

        <View style={{ gap: t.space.sm }}>
          <AppText variant="section">Lebar kertas</AppText>
          <ChoiceList<string> accessibilityLabel="Lebar kertas" value={String(paper)} onChange={(value) => setPaper(Number(value) as PaperWidth)} options={PAPER_OPTIONS} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

/** Satu perangkat: nama + keterangan, [Sambung] di kanan (seluruh baris bisa ditekan lewat tombolnya). */
function DeviceRow({ name, note, connected, onPress }: { name: string; note: string; connected?: boolean; onPress: () => void }) {
  const { t } = useAppTheme();
  return (
    <View style={[styles.row, styles.device, { gap: t.space.sm, padding: t.space.sm, paddingLeft: t.space.md, borderRadius: t.radius.card }]}>
      <Icon name={connected ? 'printer-check' : 'printer-outline'} size={24} color={connected ? colors.success : colors.onSurfaceVariant} />
      <View style={[styles.flex, { gap: 2 }]}>
        <AppText variant="bodyStrong">{name}</AppText>
        <AppText variant="caption">{note}</AppText>
      </View>
      <AppButton label={connected ? 'Selesai' : 'Sambung'} accessibilityLabel={connected ? `${name} sudah tersambung. Kembali` : `Sambung ke ${name}`} variant="secondary" compact onPress={onPress} />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center' },
  device: { backgroundColor: colors.surfaceContainerLowest, borderWidth: size.line, borderColor: colors.outlineVariant },
});
