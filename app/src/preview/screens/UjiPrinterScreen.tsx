import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Linking, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppButton } from '@/components/AppButton';
import { AppHeader } from '@/components/AppHeader';
import { AppText } from '@/components/AppText';
import { ChoiceList } from '@/components/ChoiceList';
import { contentStyle } from '@/components/layout';
import { loadNotaSettings } from '@/db/pengaturan';
import { getTransaction, listTransactions } from '@/db/transaksi-baca';
import { encodeNota, encodeSample, PAPER_WIDTHS, type PaperWidth } from '@/domain/escpos';
import { buildNota, notaOptions } from '@/domain/nota';
import {
  ensurePrinterPermission,
  ensureScanPermission,
  isPrinterCandidate,
  mightBePrinter,
  PESAN_PRINTER,
  printer,
  printerAvailable,
  printerErrorCode,
  scanPermissionError,
  startScan,
  WRITE_SPEEDS,
  type PermissionResult,
  type PrinterDevice,
  type WriteSpeed,
} from '@/printer/printer';
import { setPaper, setWriteSpeed } from '@/printer/printerStore';
import { usePrinter } from '@/printer/usePrinter';
import { useStoreLink } from '@/sync/StoreLink';
import { useAppTheme } from '@/theme/ThemeContext';
import { colors, size } from '@/theme/tokens';


type Message = { text: string; detail?: string; error: boolean } | null;

/** Kesalahan izin dengan kode yang dipilih layar (bukan dari modul Kotlin). */
const permissionError = (code: 'IZIN_DITOLAK' | 'IZIN_CARI_DITOLAK' | 'IZIN_LOKASI_DITOLAK') => Object.assign(new Error(PESAN_PRINTER[code]), { code });

/**
 * Alat uji printer thermal (Panduan 5.1, jalur paralel; bukan halaman desain): minta izin Bluetooth → printer yang sudah
 * di-pair atau [Cari printer di sekitar] → sambungkan (pairing otomatis bila belum) → [Cetak contoh] (nota contoh + gambar
 * uji) / cetak transaksi terakhir, untuk 58 mm dan 80 mm. Hasilnya dicatat di Log bagian 1 dan 5. Hanya jalan di
 * development build; di Expo Go dan browser menjelaskan bahwa modul printer belum ada.
 */
export default function UjiPrinterScreen() {
  const { t } = useAppTheme();
  const { link } = useStoreLink();
  const nota = notaOptions(loadNotaSettings(), link?.storeName);
  const [paired, setPaired] = useState<PrinterDevice[] | null>(null);
  const [found, setFound] = useState<PrinterDevice[] | null>(null);
  const [scanning, setScanning] = useState(false);
  const [connected, setConnected] = useState<PrinterDevice | null>(null);
  // Lebar kertas dan kecepatan kirim sama dengan yang dipakai [Cetak] di aplikasi (disimpan di HP)
  const { paper, speed } = usePrinter();
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<Message>(null);
  const [bluetoothOff, setBluetoothOff] = useState(false);
  // Izin pernah ditolak dengan "Jangan tanya lagi": hanya bisa diberikan dari Pengaturan HP → Aplikasi
  const [blocked, setBlocked] = useState(false);
  const stopScan = useRef<(() => void) | null>(null);
  const [showAll, setShowAll] = useState(false);
  const shownFound = (found ?? []).filter((d) => showAll || isPrinterCandidate(d));
  const hiddenCount = (found ?? []).filter((d) => !isPrinterCandidate(d)).length;

  // Halaman ditutup saat masih mencari: pencarian dihentikan (menghabiskan baterai dan memperlambat sambungan Bluetooth)
  useEffect(() => () => stopScan.current?.(), []);

  // Satu langkah sekaligus; kesalahan diterjemahkan ke pesan untuk user (kode dari modul Kotlin)
  const run = async (label: string, work: () => Promise<string | void>) => {
    setBusy(label);
    setMessage(null);
    try {
      const done = await work();
      if (done) setMessage({ text: done, error: false });
    } catch (e) {
      const code = printerErrorCode(e);
      setBluetoothOff(code === 'BLUETOOTH_MATI');
      if (code === 'TERPUTUS') setConnected(null);
      // Rincian teknis hanya di alat uji ini, untuk dicatat di Log; layar aplikasi hanya menampilkan pesannya
      setMessage({ text: PESAN_PRINTER[code], detail: `${code}: ${(e as Error)?.message ?? e}`, error: true });
    } finally {
      setBusy(null);
    }
  };

  const checkPermission = (r: PermissionResult, code: 'IZIN_DITOLAK' | 'IZIN_CARI_DITOLAK' | 'IZIN_LOKASI_DITOLAK') => {
    setBlocked(r === 'blocked');
    if (r !== 'granted') throw permissionError(code);
  };

  const loadPaired = () =>
    run('Memuat printer…', async () => {
      checkPermission(await ensurePrinterPermission(), 'IZIN_DITOLAK');
      const list = await printer.pairedDevices();
      setBluetoothOff(false);
      setPaired(list);
      return list.length ? `${list.length} perangkat pernah di-pair (belum tentu ada di dekat HP).` : 'Belum ada perangkat yang pernah di-pair. Pakai [Cari printer di sekitar].';
    });

  const scan = () =>
    run('Mencari printer di sekitar…', async () => {
      checkPermission(await ensureScanPermission(), scanPermissionError());
      stopScan.current?.();
      setFound([]);
      setScanning(true);
      try {
        stopScan.current = await startScan(
          // Android bisa mengabarkan perangkat yang sama lebih dari sekali: yang lama diganti
          (d) => setFound((list) => [...(list ?? []).filter((x) => x.address !== d.address), d]),
          () => {
            stopScan.current = null;
            setScanning(false);
          },
        );
      } catch (e) {
        setScanning(false);
        throw e;
      }
      setBluetoothOff(false);
      return 'Mencari ±12 detik. Nyalakan printer dan dekatkan ke HP.';
    });

  const connect = (d: PrinterDevice) =>
    run(d.paired ? `Menghubungkan ke ${d.name}…` : `Memasangkan dan menghubungkan ke ${d.name}… (bila diminta kode, coba 0000 atau 1234)`, async () => {
      stopScan.current?.();
      stopScan.current = null;
      setScanning(false);
      checkPermission(await ensurePrinterPermission(), 'IZIN_DITOLAK');
      const startedAt = Date.now();
      setConnected(await printer.connect(d.address));
      return `Tersambung ke ${d.name} (${((Date.now() - startedAt) / 1000).toFixed(1)} detik).`;
    });

  // Kirim byte ke printer dan laporkan ukuran + lamanya (bahan catatan uji)
  const send = (label: string, bytes: () => Uint8Array) =>
    run(label, async () => {
      const data = bytes();
      const startedAt = Date.now();
      await printer.write(data, speed);
      return `Terkirim ${data.length.toLocaleString('id-ID')} byte dalam ${((Date.now() - startedAt) / 1000).toFixed(1)} detik. Periksa hasil cetaknya.`;
    });

  const printLast = () => {
    const last = listTransactions(1)[0];
    const tx = last ? getTransaction(last.id) : null;
    if (!tx) return setMessage({ text: 'Belum ada transaksi di HP ini. Pakai [Cetak contoh], atau buat transaksi contoh dulu.', error: true });
    send('Mencetak transaksi terakhir…', () => encodeNota(buildNota(tx, nota), paper));
  };

  const deviceButton = (d: PrinterDevice) => {
    const tags = [d.isPrinter ? 'printer' : mightBePrinter(d) ? null : 'bukan printer?', d.bleOnly ? 'BLE' : null, d.paired ? null : 'belum di-pair'].filter(Boolean);
    return (
      <AppButton
        key={d.address}
        label={`${connected?.address === d.address ? '✓ ' : ''}${d.name}${tags.length ? ` (${tags.join(', ')})` : ''}`}
        variant={connected?.address === d.address ? 'primary' : 'secondary'}
        disabled={!!busy}
        disabledReason={busy ?? ''}
        reasonBelow={false}
        onPress={() => connect(d)}
      />
    );
  };

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: t.screenBackground }]} edges={['left', 'right', 'bottom']}>
      <AppHeader title="Uji Printer" onBack={() => router.back()} />
      <ScrollView>
        <View style={[contentStyle, { padding: size.screenGutter, gap: t.space.md }]}>
          <AppText variant="caption">
            Alat uji printer thermal Bluetooth (jalur paralel). Nyalakan printer, lalu cari di sekitar atau pilih yang pernah di-pair.
          </AppText>
          {!printerAvailable ? (
            <AppText style={{ color: colors.error }}>
              {PESAN_PRINTER.TIDAK_TERSEDIA} Alat ini perlu development build Cuanku (bukan Expo Go / browser).
            </AppText>
          ) : (
            <>
              <AppText variant="bodyStrong">
                {connected ? `Printer: ${connected.name} · tersambung` : 'Printer: belum tersambung'}
              </AppText>
              <AppButton label={scanning ? 'Sedang mencari…' : 'Cari printer di sekitar'} variant="secondary" icon="magnify" disabled={!!busy || scanning} disabledReason={busy ?? 'Sedang mencari, tunggu sampai selesai.'} reasonBelow={false} onPress={scan} />
              {found && (
                <>
                  <AppText variant="bodyStrong">Perangkat ditemukan</AppText>
                  {shownFound.length === 0 ? (
                    <AppText variant="caption">{scanning ? 'Belum ada printer yang ditemukan…' : 'Tidak ada printer ditemukan. Pastikan printer menyala dan dekat dengan HP, lalu cari lagi.'}</AppText>
                  ) : (
                    shownFound.map(deviceButton)
                  )}
                  {/* Perangkat tanpa nama / BLE / jelas bukan printer disembunyikan (usulan T-11, Log Q-190); untuk uji laptop bisa dibuka */}
                  {hiddenCount > 0 && (
                    <AppButton
                      label={showAll ? 'Sembunyikan perangkat yang bukan printer' : `Tampilkan ${hiddenCount} perangkat lain (tanpa nama / bukan printer)`}
                      variant="text"
                      onPress={() => setShowAll(!showAll)}
                    />
                  )}
                </>
              )}
              <AppButton label="Muat yang pernah di-pair" variant="secondary" icon="bluetooth" disabled={!!busy} disabledReason={busy ?? ''} reasonBelow={false} onPress={loadPaired} />
              {paired && paired.length > 0 && (
                <>
                  <AppText variant="bodyStrong">Pernah di-pair (belum tentu ada di dekat HP)</AppText>
                  {paired.map(deviceButton)}
                </>
              )}
              {bluetoothOff && <AppButton label="Nyalakan Bluetooth" variant="secondary" icon="bluetooth" onPress={() => run('Membuka dialog Bluetooth…', async () => printer.requestEnable())} />}
              {blocked && <AppButton label="Buka pengaturan aplikasi" variant="secondary" icon="cog-outline" onPress={() => Linking.openSettings()} />}
              <AppText variant="bodyStrong">Lebar kertas</AppText>
              <ChoiceList<string>
                accessibilityLabel="Lebar kertas"
                value={String(paper)}
                onChange={(v) => setPaper(Number(v) as PaperWidth)}
                options={PAPER_WIDTHS.map((w) => ({ value: String(w), label: `${w} mm`, description: w === 58 ? '32 huruf per baris' : '48 huruf per baris' }))}
              />
              <AppText variant="bodyStrong">Kecepatan kirim</AppText>
              <AppText variant="caption">Bila gambar atau nota panjang terpotong / acak, pilih yang lebih lambat lalu cetak lagi. Berlaku juga untuk [Cetak] di aplikasi.</AppText>
              <ChoiceList<WriteSpeed>
                accessibilityLabel="Kecepatan kirim"
                value={speed}
                onChange={setWriteSpeed}
                options={(Object.keys(WRITE_SPEEDS) as WriteSpeed[]).map((k) => ({ value: k, label: WRITE_SPEEDS[k].label, description: `${WRITE_SPEEDS[k].chunk} byte per kiriman, jeda ${WRITE_SPEEDS[k].pauseMs} ms` }))}
              />
              <AppButton
                label="Cetak contoh"
                icon="printer"
                disabled={!connected || !!busy}
                disabledReason={busy ?? 'Sambungkan printer dulu.'}
                onPress={() => send('Mencetak contoh…', () => encodeSample(nota, paper, new Date()))}
              />
              <AppButton label="Cetak transaksi terakhir" variant="secondary" icon="receipt" disabled={!connected || !!busy} disabledReason={busy ?? 'Sambungkan printer dulu.'} onPress={printLast} />
              <AppButton
                label="Putuskan printer"
                variant="text"
                disabled={!connected || !!busy}
                disabledReason={busy ?? 'Printer belum tersambung.'}
                reasonBelow={false}
                onPress={() => run('Memutuskan…', async () => (await printer.disconnect(), setConnected(null), 'Printer diputuskan.'))}
              />
            </>
          )}
          {busy && <AppText>{busy}</AppText>}
          {message && (
            <>
              <AppText style={{ color: message.error ? colors.error : colors.onSurface }}>{message.text}</AppText>
              {message.detail && <AppText variant="caption">Rincian teknis: {message.detail}</AppText>}
            </>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
});
