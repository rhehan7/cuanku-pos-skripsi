import { ChoiceList } from './ChoiceList';
import { useHintFrequency, type HintFrequency } from './useOnceHint';

/**
 * Pilihan "Petunjuk penggunaan" (Q-17, spesifikasi D): seberapa sering tooltip seperti "Sekarang mengisi dalam
 * satuan kg…" muncul di mode Klasik. Disimpan di HP ini. Dipakai di U-02 Pengaturan Toko dan pratinjau K-03.
 */
export function HintFrequencyChoice({ onChange }: { onChange?: (chosenFrequency: HintFrequency) => void }) {
  const [frequency, setFrequency] = useHintFrequency();
  return (
    <ChoiceList<HintFrequency>
      accessibilityLabel="Petunjuk penggunaan"
      value={frequency}
      onChange={(chosenFrequency) => {
        setFrequency(chosenFrequency);
        onChange?.(chosenFrequency);
      }}
      options={[
        { value: 'setiap', label: 'Setiap kali kolom dibuka', description: 'Cocok untuk minggu-minggu awal.' },
        { value: 'halaman', label: 'Sekali per halaman', description: 'Setelah ditutup, tidak muncul lagi sampai halaman dibuka lagi.' },
        { value: 'mati', label: 'Mati', description: 'Petunjuk tidak muncul. Kasir sudah mahir.' },
      ]}
    />
  );
}
