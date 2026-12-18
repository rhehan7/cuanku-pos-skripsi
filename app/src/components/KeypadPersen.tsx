import { useEffect, useRef } from 'react';

import { applyPersenKey, persenRejectMessage, type PersenEntry, type PersenKey } from '@/domain/persen';
import { KeypadPanel, type DoneAction } from './KeypadPanel';

type Slot = Exclude<PersenKey, 'hapus' | 'kosongkan'> | null;

// Seperti varian pcs, dengan koma di kiri bawah (posisi koma sama dengan varian berat)
const LAYOUT: Slot[][] = [
  ['7', '8', '9'],
  ['4', '5', '6'],
  ['1', '2', '3'],
  [',', '0', null],
];

interface KeypadPersenProps {
  entry: PersenEntry;
  onChange: (entry: PersenEntry) => void;
  onDone?: () => void;
  /** Label tombol penutup keypad (lihat KeypadPanel `closeLabel`); MDR QRIS memakai "✓ Selesai" karena tombol itu menyimpan. */
  closeLabel?: DoneAction;
}

/** Keypad persen (Persentase MDR QRIS, spesifikasi C.3 pengecualian): angka + koma, maks. 2 desimal, 0–100. */
export function KeypadPersen({ entry, onChange, onDone, closeLabel }: KeypadPersenProps) {
  const latest = useRef<PersenEntry | null>(null);
  useEffect(() => {
    latest.current = null;
  }, [entry]);

  return (
    <KeypadPanel<Exclude<PersenKey, 'hapus' | 'kosongkan'>>
      layout={LAYOUT}
      keyLabel={(key) => (key === ',' ? 'koma' : key)}
      onDone={onDone}
      closeLabel={closeLabel}
      onKey={(key) => {
        const current = latest.current ?? entry;
        const result = applyPersenKey(current, key);
        if (result.rejected) return persenRejectMessage(result.rejected);
        latest.current = result.entry;
        onChange(result.entry);
        return null;
      }}
    />
  );
}
