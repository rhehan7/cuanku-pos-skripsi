import { router } from 'expo-router';
import { useEffect, useSyncExternalStore } from 'react';
import { Linking, View } from 'react-native';

import { AppButton } from '@/components/AppButton';
import { AppText } from '@/components/AppText';
import { PickerField } from '@/components/PickerField';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Icon } from '@/components/Icon';
import { ProgressDialog } from '@/components/ProgressDialog';
import { useToast } from '@/components/Toast';
import { PAPER_WIDTHS, type PaperWidth } from '@/domain/escpos';
import type { NotaLine, NotaOptions } from '@/domain/nota';
import { useAppTheme } from '@/theme/ThemeContext';
import { colors } from '@/theme/tokens';
import { PESAN_PRINTER, printerAvailable } from './printer';
import { autoConnectPrinter, closePrinterDialog, getPrinterState, preparePrinter, printNota, printSample, setPaper, subscribePrinter, type PrinterState } from './printerStore';

/** Pilihan Lebar kertas (spesifikasi §2.7, Log Q-187): di Pilih Printer dan Pengaturan Toko. */
export const PAPER_OPTIONS = PAPER_WIDTHS.map((width) => ({
  value: String(width),
  label: `${width} mm`,
  description: width === 58 ? 'Kertas kecil, paling umum di toko. 32 huruf per baris.' : 'Kertas lebar. 48 huruf per baris.',
}));

/** Keadaan printer (printer terakhir, kertas, status, dialog); halaman digambar ulang hanya saat keadaan ini berubah. */
export function usePrinter(): PrinterState {
  return useSyncExternalStore(subscribePrinter, getPrinterState);
}

/** Buka Pilih Printer (T-11) setelah izin + Bluetooth siap (spesifikasi §2.7: dialog Bluetooth dulu bila mati). */
export async function openPrinterPicker() {
  if (await preparePrinter(() => void openPrinterPicker())) router.navigate('/t11');
}

/**
 * Dialog printer untuk seluruh aplikasi, dipasang sekali di akar (`_layout.tsx`): Menghubungkan / Mencetak (garis proses)
 * dan dialog gagal dengan [Tutup] [Coba Lagi] (atau [Buka Pengaturan] bila izin ditolak permanen).
 */
export function PrinterDialogs() {
  const { dialog } = usePrinter();
  return (
    <>
      {/* Baru digambar saat tampil: dialog ini ada di akar aplikasi, jadi selagi tidak dipakai tidak menambah elemen di
          setiap halaman (ukuran pasti 10/11/2026: +1 elemen di semua halaman) */}
      {dialog?.kind === 'progress' && <ProgressDialog visible text={dialog.text} />}
      {dialog?.kind === 'error' && (
        <ConfirmDialog
          visible
          title={dialog.title}
          cancelLabel="Tutup"
          onCancel={closePrinterDialog}
          confirmLabel={dialog.openSettings ? 'Buka Pengaturan' : dialog.retry ? 'Coba Lagi' : undefined}
          onConfirm={() => {
            const retry = dialog.retry;
            closePrinterDialog();
            if (dialog.openSettings) void Linking.openSettings();
            else retry?.();
          }}
        >
          {dialog.message}
        </ConfirmDialog>
      )}
    </>
  );
}

/**
 * Baris status printer di atas tombol [Cetak] (Layar Nota, Detail Transaksi): ikon + "Nama · tersambung" / "Belum
 * tersambung", dan tautan [Sambungkan] / [Ganti] ke Pilih Printer. Saat tampil, printer terakhir disambung otomatis.
 */
export function PrinterStatusRow({ showLink = true }: { showLink?: boolean }) {
  const { t } = useAppTheme();
  const toast = useToast();
  const { saved, status } = usePrinter();
  // Sekali saat halaman nota dibuka (spesifikasi §2.7 "Printer diingat"); tanpa dialog Bluetooth (Log Q-144)
  useEffect(() => autoConnectPrinter(), []);
  const connected = status === 'tersambung';
  const text =
    status === 'menyambung' && saved ? `Menyambung ke ${saved.name}…` : connected && saved ? `${saved.name} · tersambung` : saved ? `${saved.name} · belum tersambung` : 'Belum tersambung';
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.space.xs }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1, minWidth: 0, gap: t.space.xs }} accessible accessibilityLabel={`Printer: ${text}`} accessibilityLiveRegion="polite">
        <Icon name={connected ? 'printer-check' : 'printer-off-outline'} size={22} color={connected ? colors.success : colors.onSurfaceVariant} />
        <AppText color={connected ? 'onSurface' : 'onSurfaceVariant'} style={{ flex: 1, minWidth: 0 }}>
          {text}
        </AppText>
      </View>
      {showLink && (
        <AppButton
          label={saved ? 'Ganti' : 'Sambungkan'}
          accessibilityLabel={saved ? 'Ganti printer' : 'Sambungkan printer'}
          variant="text"
          compact
          edge="end"
          onPress={() => (printerAvailable ? void openPrinterPicker() : toast.show(PESAN_PRINTER.TIDAK_TERSEDIA, 'info'))}
        />
      )}
    </View>
  );
}

/**
 * Tombol [Cetak] nota. Aktif bila ada printer terakhir: bila belum tersambung, menyambung dulu lalu mencetak (kasir cukup
 * sekali tekan). Belum pernah memilih printer / aplikasi pratinjau → nonaktif dengan alasan.
 */
export function CetakButton({ lines }: { lines: () => readonly NotaLine[] }) {
  const toast = useToast();
  const { saved, status, printing } = usePrinter();
  const reason = !printerAvailable
    ? PESAN_PRINTER.TIDAK_TERSEDIA
    : !saved
      ? 'Sambungkan printer dulu: tekan Sambungkan di atas.'
      : printing
        ? 'Sedang mencetak…'
        : status === 'menyambung'
          ? `Sedang menyambung ke ${saved.name}…`
          : undefined;
  return (
    <AppButton
      label="Cetak"
      icon="printer-outline"
      variant="secondary"
      disabled={!!reason}
      disabledReason={reason}
      reasonBelow={false}
      onPress={async () => {
        if (await printNota(lines())) toast.show('Nota dicetak. Periksa hasilnya di printer.', 'success');
      }}
    />
  );
}

/**
 * Bagian printer di Pengaturan Toko (spesifikasi §2.7: printer bisa disiapkan sebelum ada transaksi): status, [Pasang
 * printer] / [Ganti printer], Lebar kertas, dan [Cetak contoh] untuk memastikan hasil cetak rapi (Log Q-188).
 */
export function PrinterSettings({ nota }: { nota: NotaOptions }) {
  const { t } = useAppTheme();
  const toast = useToast();
  const { saved, paper, printing, status } = usePrinter();
  const sampleReason = !printerAvailable
    ? PESAN_PRINTER.TIDAK_TERSEDIA
    : !saved
      ? 'Pasang printer dulu.'
      : printing
        ? 'Sedang mencetak…'
        : status === 'menyambung'
          ? `Sedang menyambung ke ${saved.name}…`
          : undefined;
  return (
    <View style={{ gap: t.space.sm }}>
      <AppText variant="bodyStrong">Printer Bluetooth</AppText>
      <PrinterStatusRow showLink={false} />
      <AppButton
        label={saved ? 'Ganti printer' : 'Pasang printer'}
        variant="secondary"
        icon="bluetooth"
        onPress={() => (printerAvailable ? void openPrinterPicker() : toast.show(PESAN_PRINTER.TIDAK_TERSEDIA, 'info'))}
      />
      {/* Kolom pilihan ▼ (Pengaturan Toko ringkas, Log Q-307) */}
      <PickerField<string>
        label="Lebar kertas"
        placeholder="Pilih lebar kertas"
        sheetTitle="Lebar kertas"
        value={String(paper)}
        onChange={(value) => setPaper(Number(value) as PaperWidth)}
        options={PAPER_OPTIONS}
        message={PAPER_OPTIONS.find((option) => option.value === String(paper))?.description}
      />
      <AppButton
        label="Cetak contoh"
        icon="printer-outline"
        variant="secondary"
        disabled={!!sampleReason}
        disabledReason={sampleReason}
        onPress={async () => {
          if (await printSample(nota)) toast.show('Contoh nota dicetak. Periksa apakah tulisannya rapi.', 'success');
        }}
      />
      {/* Petunjuk hasil cetak hanya berguna bila [Cetak contoh] bisa ditekan; saat nonaktif alasannya (ⓘ) sudah tampil di
          atas, dan dua keterangan bertumpuk tampak tidak sejajar (pemilik 12/11/2026) */}
      {!sampleReason && <AppText variant="caption">Hasil acak atau kosong? Printer ini mungkin tidak didukung. Coba printer struk lain.</AppText>}
    </View>
  );
}
