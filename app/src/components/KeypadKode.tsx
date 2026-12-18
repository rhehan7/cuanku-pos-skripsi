import { useEffect, useRef } from 'react';

import { applyKodeKey, kodeRejectMessage, type KodeEntry, type KodeKey } from '@/domain/kode';
import { KeypadPanel, type DoneAction } from './KeypadPanel';

type Slot = Exclude<KodeKey, 'hapus' | 'kosongkan'> | null;

// Sama dengan varian pcs Keypad Jumlah, supaya letak angka yang sudah dikenal user tidak berubah
const LAYOUT: Slot[][] = [
  ['7', '8', '9'],
  ['4', '5', '6'],
  ['1', '2', '3'],
  [null, '0', null],
];

interface KeypadKodeProps {
  entry: KodeEntry;
  onChange: (entry: KodeEntry) => void;
  onDone?: () => void;
  closeLabel?: DoneAction;
}

/** Keypad kode (kolom Barcode, Log Q-532): hanya angka, tanpa titik ribuan, 0 di depan tetap. */
export function KeypadKode({ entry, onChange, onDone, closeLabel }: KeypadKodeProps) {
  // Isian terakhir dari keypad, untuk ketukan cepat sebelum layar sempat diperbarui (seperti Keypad Jumlah)
  const latest = useRef<KodeEntry | null>(null);
  useEffect(() => {
    latest.current = null;
  }, [entry]);

  return (
    <KeypadPanel<Exclude<KodeKey, 'hapus' | 'kosongkan'>>
      layout={LAYOUT}
      onDone={onDone}
      closeLabel={closeLabel}
      onKey={(key) => {
        const current = latest.current ?? entry;
        const result = applyKodeKey(current, key);
        if (result.rejected) return kodeRejectMessage(result.rejected);
        latest.current = result.entry;
        onChange(result.entry);
        return null;
      }}
    />
  );
}
