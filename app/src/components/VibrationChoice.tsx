import { useState } from 'react';
import { useAppTheme } from '@/theme/ThemeContext';
import { pressFeedback, setVibrationLevel, vibrationLevel, type VibrationLevel } from './feedback';
import { PickerField } from './PickerField';

const OPTIONS: { value: VibrationLevel; label: string; description: string }[] = [
  { value: 'mati', label: 'Mati', description: 'HP tidak bergetar saat tombol ditekan.' },
  { value: 'lemah', label: 'Lemah', description: 'Getar halus.' },
  { value: 'sedang', label: 'Sedang', description: 'Terasa jelas di jari.' },
  { value: 'kuat', label: 'Kuat', description: 'Paling terasa.' },
];

/** Nama tingkat getar untuk pesan, mis. "Kuat". */
export const vibrationLabel = (level: VibrationLevel): string => OPTIONS.find((option) => option.value === level)?.label ?? level;

/**
 * Pengaturan Toko → Tampilan di HP ini → Getar saat menekan (pemilik 18/11/2026, Log Q-290). HP bergetar setiap kali jari
 * menyentuh bagian yang menjalankan aksi, supaya user awam tahu sentuhannya kena ("belum getar = belum kena"). Memilih
 * tingkat langsung mencobakan getarnya.
 */
export function VibrationChoice({ onChanged }: { onChanged?: (label: string) => void }) {
  const { mode } = useAppTheme();
  const [level, setLevel] = useState<VibrationLevel>(() => vibrationLevel(mode));
  // Kolom pilihan ▼ (Pengaturan Toko ringkas, Log Q-307). Tombol navigasi HP (◁ ○ □) milik Android, bukan aplikasi:
  // getarnya diatur di pengaturan HP (pemilik 19/11/2026, Log Q-292)
  return (
    <PickerField<VibrationLevel>
      label="Getar saat menekan"
      placeholder="Pilih tingkat getar"
      sheetTitle="Getar saat menekan"
      value={level}
      options={OPTIONS}
      message={'Tombol navigasi HP (◁\u00A0○\u00A0□) bergetar bila "Getaran sentuh" dinyalakan di Pengaturan HP → Suara & getaran.'}
      onChange={(picked) => {
        setVibrationLevel(picked);
        setLevel(picked);
        // Contoh getar tingkat yang baru dipilih (Mati: tanpa getar)
        pressFeedback(mode, picked);
        onChanged?.(vibrationLabel(picked));
      }}
    />
  );
}
