import { useEffect, useRef } from 'react';

import { applyKey, isKeyEnabled, type JumlahEntry, type JumlahUnit, type KeypadKey } from '@/domain/jumlah';
import { rejectMessage } from '@/domain/jumlah-pesan';
import { KeypadPanel, type DoneAction } from './KeypadPanel';

type Slot = Exclude<KeypadKey, 'hapus' | 'kosongkan'> | null;

// Tata letak C.1: varian berat 4 kolom (pecahan di kanan, koma di kiri bawah), varian pcs 3 kolom
const LAYOUT_BERAT: Slot[][] = [
  ['7', '8', '9', '¼'],
  ['4', '5', '6', '½'],
  ['1', '2', '3', '¾'],
  [',', '0', null, null],
];
const LAYOUT_PCS: Slot[][] = [
  ['7', '8', '9'],
  ['4', '5', '6'],
  ['1', '2', '3'],
  [null, '0', null],
];

const KEY_LABEL: Partial<Record<KeypadKey, string>> = { ',': 'koma', '¼': 'seperempat', '½': 'setengah', '¾': 'tiga perempat' };

interface KeypadJumlahProps {
  /** Isi kolom yang sedang diisi. */
  entry: JumlahEntry;
  /** pcs → varian pcs; kg/gram → varian berat (gram: koma & pecahan nonaktif). */
  unit: JumlahUnit;
  onChange: (entry: JumlahEntry) => void;
  /** Ada → versi form dengan [Tutup] (Log Q-321). Tidak ada → versi dialog (keypad selalu tampil). */
  onDone?: () => void;
  /** Label tombol penutup keypad (lihat KeypadPanel `closeLabel`). */
  closeLabel?: DoneAction;
}

/** Keypad Jumlah K-02 (spesifikasi C.1): satu komponen untuk semua isian jumlah pcs/berat. */
export function KeypadJumlah({ entry, unit, onChange, onDone, closeLabel }: KeypadJumlahProps) {
  // Isian terakhir yang dihasilkan keypad, untuk ketukan cepat sebelum layar sempat diperbarui.
  // Direset setiap kali isian dari luar berubah (misalnya ganti satuan).
  const latest = useRef<JumlahEntry | null>(null);
  useEffect(() => {
    latest.current = null;
  }, [entry, unit]);

  return (
    <KeypadPanel<Exclude<KeypadKey, 'hapus' | 'kosongkan'>>
      layout={unit === 'pcs' ? LAYOUT_PCS : LAYOUT_BERAT}
      isEnabled={(key) => isKeyEnabled(key, unit)}
      keyLabel={(key) => KEY_LABEL[key] ?? key}
      // Pesan penolakan berlaku untuk satuan saat tombol ditekan; hilang sendiri bila satuan diganti
      hintScope={unit}
      onDone={onDone}
      closeLabel={closeLabel}
      onKey={(key) => {
        const current = latest.current ?? entry;
        const result = applyKey(current, key, unit);
        if (result.rejected) return rejectMessage(result.rejected, current, key, unit);
        latest.current = result.entry;
        onChange(result.entry);
        return null;
      }}
    />
  );
}
