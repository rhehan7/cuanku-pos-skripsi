import { useEffect, useRef } from 'react';

import { rupiahRejectMessage } from '@/domain/rupiah-pesan';
import { applyRupiahKey, type RupiahEntry, type RupiahKey } from '@/domain/rupiah';
import { KeypadPanel, type DoneAction, type SideKey } from './KeypadPanel';

type Slot = Exclude<RupiahKey, 'hapus' | 'kosongkan'> | null;

// Tata letak C.3: 3 kolom seperti varian pcs, [000] di kiri bawah (posisi koma di varian berat)
const LAYOUT: Slot[][] = [
  ['7', '8', '9'],
  ['4', '5', '6'],
  ['1', '2', '3'],
  ['000', '0', null],
];

interface KeypadRupiahProps {
  /** Isi kolom uang yang sedang diisi (angka tanpa titik ribuan). */
  entry: RupiahEntry;
  onChange: (entry: RupiahEntry) => void;
  /** Ada → versi form dengan [Tutup] (Log Q-321). Tidak ada → versi dialog (mis. Uang Diterima, keypad selalu tampil). */
  onDone?: () => void;
  /** Tombol bawah sebagai tombol utama sheet, mis. [Simpan Diskon] (lihat KeypadPanel). */
  done?: DoneAction;
  /** Label tombol penutup keypad (lihat KeypadPanel `closeLabel`). */
  closeLabel?: DoneAction;
  /** Kolom tombol samping (lihat KeypadPanel `side`). */
  side?: SideKey[];
  /** Susunan ringkas di semua tinggi layar (lihat KeypadPanel `compact`). */
  compact?: boolean;
}

/** Keypad Rupiah K-04 (spesifikasi C.3): semua field uang. Tanpa koma dan pecahan; [000] untuk ribuan. */
export function KeypadRupiah({ entry, onChange, onDone, done, closeLabel, side, compact }: KeypadRupiahProps) {
  // Isian terakhir dari keypad, untuk ketukan cepat sebelum layar sempat diperbarui
  const latest = useRef<RupiahEntry | null>(null);
  useEffect(() => {
    latest.current = null;
  }, [entry]);

  return (
    <KeypadPanel<Exclude<RupiahKey, 'hapus' | 'kosongkan'>>
      layout={LAYOUT}
      keyLabel={(key) => (key === '000' ? 'tiga nol' : key)}
      onDone={onDone}
      done={done}
      closeLabel={closeLabel}
      side={side}
      compact={compact}
      onKey={(key) => {
        const current = latest.current ?? entry;
        const result = applyRupiahKey(current, key);
        if (result.rejected) return rupiahRejectMessage(result.rejected, current, key);
        latest.current = result.entry;
        onChange(result.entry);
        return null;
      }}
    />
  );
}
