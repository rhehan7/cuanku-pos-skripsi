import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { discountOverMessage, isDiscountTooBig } from '@/domain/diskon';
import { formatRupiah, rupiahValue, type RupiahEntry } from '@/domain/rupiah';
import { useAppTheme } from '@/theme/ThemeContext';
import { AppText } from './AppText';
import { KeypadRupiah } from './KeypadRupiah';
import { noBreak } from './noBreak';
import { RupiahField } from './RupiahField';
import { BottomSheet } from './Sheet';

interface DiskonSheetProps {
  subtotal: number;
  /** Total setelah diskon `amount` (rumus transaksi yang sama dengan Keranjang dan nota, termasuk pembulatan Per total). */
  totalFor: (amount: number) => number;
  /** Diskon yang sedang dipakai (0 = belum ada). */
  current: number;
  /** [Simpan Diskon] (angka yang diketik; 0 = tanpa diskon) atau [Hapus diskon] (0). Pemanggil menutup sheet. */
  onSave: (amount: number) => void;
  /** [Tutup], tombol Kembali HP, atau ketuk area gelap: batal, diskon tidak berubah. */
  onClose: () => void;
}

/**
 * Bottom sheet Diskon tambahan (Fitur 2 §2.5; pemilik 08/11/2026, Log Q-115 B). Halaman digelapkan supaya user fokus;
 * kolom langsung aktif dengan Keypad Rupiah di dalam sheet; Total berubah saat angka diketik. Keluar jelas: [Simpan Diskon]
 * = dipakai, [Tutup] / Kembali = tidak berubah. Menghapus diskon: [Kosongkan] keypad lalu [Simpan Diskon]; tanpa tombol ✕ /
 * [Hapus] tambahan di kolom karena sama fungsinya dengan [Kosongkan] tepat di bawahnya (pemilik 08/11/2026, Log Q-117). Hanya digambar saat dibuka; dipakai Keranjang dan nanti Edit Transaksi.
 */
export function DiskonSheet({ subtotal, totalFor, current, onSave, onClose }: DiskonSheetProps) {
  const { t } = useAppTheme();
  // Diskon lama tampil tersorot: ketikan pertama menggantinya (K-04b mode ubah)
  const [entry, setEntry] = useState<RupiahEntry>({ text: current ? String(current) : '', replace: true });
  const typed = rupiahValue(entry.text);
  // Diskon harus kurang dari Subtotal (§2.5, Log Q-107 b); selama diketik dijelaskan di bawah kolom
  const over = isDiscountTooBig(subtotal, typed);
  const total = totalFor(over ? 0 : typed);

  return (
    <BottomSheet
      visible
      title="Diskon tambahan"
      onClose={onClose}
      dock={
        <KeypadRupiah
          entry={entry}
          onChange={setEntry}
          done={{ label: 'Simpan Diskon', shortLabel: 'Simpan', icon: 'check' }}
          // Angka tidak sah: tidak disimpan; pesan merahnya sudah tampil di bawah kolom (tidak diam). 0 = diskon dihapus
          onDone={() => {
            if (!over) onSave(typed);
          }}
        />
      }
    >
      <Row label="Subtotal" value={formatRupiah(subtotal)} />
      <RupiahField
        label="Jumlah diskon"
        entry={entry}
        active
        error={over}
        message={over ? noBreak(`${discountOverMessage(subtotal)} Perbaiki angkanya dulu.`) : undefined}
      />
      <View style={[styles.row, { gap: t.space.sm }]}>
        <AppText variant="section" style={styles.flex}>
          Total
        </AppText>
        <AppText variant="section" num accessibilityLiveRegion="polite">
          {formatRupiah(total)}
        </AppText>
      </View>
    </BottomSheet>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  const { t } = useAppTheme();
  return (
    <View style={[styles.row, { gap: t.space.sm }]}>
      <AppText style={styles.flex}>{label}</AppText>
      <AppText num>{value}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  flex: { flex: 1 },
});
