import { useAppTheme } from '@/theme/ThemeContext';
import { fontScaleFactor, modeTokens, type FontScale } from '@/theme/tokens';
import { PickerField } from './PickerField';

const OPTIONS: { value: FontScale; label: string; description: string }[] = [
  { value: 'normal', label: 'Normal', description: 'Ukuran biasa.' },
  { value: 'besar', label: 'Besar', description: 'Sedikit lebih besar dari biasa.' },
  { value: 'sangat-besar', label: 'Sangat besar', description: 'Paling besar, untuk penglihatan kurang tajam.' },
];

/**
 * Pengaturan Toko → Tampilan → Ukuran huruf (Q-18, spesifikasi D). Kolom pilihan ▼ (Pengaturan Toko ringkas, pemilik
 * 19/11/2026, Log Q-307; sebelumnya daftar 3 pilihan + kotak contoh): di lembar pilihan setiap ukuran ditulis dalam
 * ukurannya sendiri, jadi perbedaannya tetap terlihat sebelum dipilih, dan seluruh halaman langsung berubah setelahnya.
 */
export function FontSizeChoice() {
  const { mode, fontScale, setFontScale } = useAppTheme();
  // Setiap pilihan ditulis dalam ukurannya sendiri: dihitung dari ukuran dasar mode, bukan ukuran yang sedang dipakai
  const base = modeTokens[mode].text;
  const sized = (size: number, factor: number) => {
    const fontSize = Math.round(size * factor);
    return { fontSize, lineHeight: Math.round(fontSize * 1.4) };
  };
  return (
    <PickerField<FontScale>
      label="Ukuran huruf"
      placeholder="Pilih ukuran huruf"
      sheetTitle="Pilih ukuran huruf"
      value={fontScale}
      onChange={setFontScale}
      message="Berlaku untuk semua halaman. Bila huruf di pengaturan HP sudah diperbesar, huruf di aplikasi ikut lebih besar lagi."
      options={OPTIONS.map((option) => ({
        ...option,
        labelStyle: sized(base.body, fontScaleFactor[option.value]),
        descriptionStyle: sized(base.caption, fontScaleFactor[option.value]),
      }))}
    />
  );
}
