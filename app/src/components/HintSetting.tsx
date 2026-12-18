import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppButton } from './AppButton';
import { AppText } from './AppText';
import { ExpandChevron } from './ExpandToggle';
import { pressFeedback } from './feedback';
import { HintBubble } from './HintBubble';
import { PickerField } from './PickerField';
import { UnitSegment } from './UnitSegment';
import { useHintFrequency, type HintFrequency } from './useOnceHint';
import { useAppTheme } from '@/theme/ThemeContext';
import { colors, fonts, size } from '@/theme/tokens';

const HINT_OPTIONS: { value: HintFrequency; label: string; description: string }[] = [
  { value: 'setiap', label: 'Setiap kali kolom dibuka', description: 'Cocok untuk minggu-minggu awal.' },
  { value: 'halaman', label: 'Sekali per halaman', description: 'Setelah ditutup, tidak muncul lagi sampai halaman dibuka lagi.' },
  { value: 'mati', label: 'Mati', description: 'Petunjuk tidak muncul. Kasir sudah mahir.' },
];

/**
 * Petunjuk penggunaan hanya untuk Klasik (kolom pilihan ▼, Log Q-307); di Modern dijelaskan singkat tanpa kotak, tidak
 * tampil seolah aktif (keputusan U-02): apa itu petunjuk + cara mengaturnya (pemilik 02/11/2026, Log Q-71/Q-72).
 */
export function HintSetting({ onChanged }: { onChanged: (label: string) => void }) {
  const { mode, t } = useAppTheme();
  const [frequency, setFrequency] = useHintFrequency();
  const [isExampleOpen, setExampleOpen] = useState(false);
  if (mode === 'modern') {
    return (
      <View style={{ gap: t.space.sm }}>
        {/* Seluruh baris = tombol buka/tutup contoh (˅ di kanan), supaya keterangan tetap ringkas (pemilik 28/11/2026, Log Q-398) */}
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: isExampleOpen }}
          accessibilityLabel={`Petunjuk penggunaan. ${isExampleOpen ? 'Sembunyikan' : 'Lihat'} contoh`}
          onPressIn={() => pressFeedback(mode)}
          onPress={() => setExampleOpen((open) => !open)}
          style={{ gap: 2, minHeight: size.touchMin }}
        >
          {/* ˅ menempel di kanan judul (pemilik 28/11/2026): jelas milik "Petunjuk penggunaan", tidak jauh di tepi layar */}
          <View style={[styles.row, { gap: t.space.xs }]}>
            <AppText variant="bodyStrong">Petunjuk penggunaan</AppText>
            <ExpandChevron isOpen={isExampleOpen} color={colors.onSurfaceVariant} />
          </View>
          <AppText variant="caption">
            Pesan bantuan saat mengisi kolom, misalnya &quot;Ketuk gram kalau ingin mengisi dalam satuan gram.&quot; Di Modern muncul sekali; seberapa sering diatur di
            Tampilan Klasik.
          </AppText>
        </Pressable>
        {isExampleOpen && <HintExample onDismiss={() => setExampleOpen(false)} />}
      </View>
    );
  }
  return (
    <View style={{ gap: t.space.sm }}>
      <PickerField<HintFrequency>
        label="Petunjuk penggunaan"
        placeholder="Pilih seberapa sering"
        sheetTitle="Petunjuk penggunaan"
        value={frequency}
        options={HINT_OPTIONS}
        message={HINT_OPTIONS.find((option) => option.value === frequency)?.description}
        onChange={(pickedFrequency) => {
          setFrequency(pickedFrequency);
          onChanged(pickedFrequency === 'setiap' ? 'setiap kali kolom dibuka' : pickedFrequency === 'halaman' ? 'sekali per halaman' : 'mati');
        }}
      />
      {/*
        Klasik (pemilik 28/11/2026, Log Q-398 b): contoh dibuka lewat tombol teks berlabel di bawah kolom, bukan ˅ kedua di
        samping ▼ kolom pilihan (dua panah bersebelahan membingungkan user awam). Label berganti Lihat/Tutup.
      */}
      <View style={styles.exampleToggle}>
        <AppButton
          label={isExampleOpen ? 'Tutup contoh' : 'Lihat contoh petunjuk'}
          variant="text"
          compact
          icon={isExampleOpen ? 'chevron-up' : 'chevron-down'}
          onPress={() => setExampleOpen((open) => !open)}
        />
      </View>
      {isExampleOpen && <HintExample onDismiss={() => setExampleOpen(false)} />}
    </View>
  );
}

/**
 * Contoh petunjuk (Log Q-398): gelembung petunjuk yang sama dengan di kolom berat, menunjuk tombol [kg | gram]. Keduanya
 * berfungsi (tidak ada contoh "mati"): satuan bisa diganti dan teks petunjuk ikut berganti, [Mengerti] menutup contohnya.
 */
function HintExample({ onDismiss }: { onDismiss: () => void }) {
  const { t } = useAppTheme();
  const [unit, setUnit] = useState<'kg' | 'gram'>('kg');
  const [segmentWidth, setSegmentWidth] = useState(0);
  const [items, setItems] = useState<Partial<Record<'kg' | 'gram', { x: number; width: number }>>>({});
  const otherUnit = unit === 'kg' ? 'gram' : 'kg';
  const target = items[otherUnit];
  // Panah menunjuk tengah tombol satuan yang lain. Segmen menempel di tepi kanan, jadi jarak dari kanan = lebar segmen −
  // tengah tombol; sebelum ukuran terbaca dipakai perkiraan yang sama dengan kolom berat ([gram] ±40 dp, [kg] ±118 dp)
  const arrowRight = target && segmentWidth ? segmentWidth - (target.x + target.width / 2) : otherUnit === 'gram' ? 40 : 118;
  return (
    <View style={{ gap: t.space.xs }}>
      <AppText variant="caption">Contoh:</AppText>
      <HintBubble onDismiss={onDismiss} arrowRight={arrowRight}>
        Ketuk{' '}
        <AppText variant="caption" style={styles.hintStrong}>
          {otherUnit}
        </AppText>{' '}
        kalau ingin mengisi dalam satuan {otherUnit}.
      </HintBubble>
      <View style={styles.exampleSegment} onLayout={(event) => setSegmentWidth(event.nativeEvent.layout.width)}>
        <UnitSegment
          value={unit}
          onChange={setUnit}
          fieldLabel="contoh petunjuk"
          onItemLayout={(itemUnit, layout) => setItems((prev) => ({ ...prev, [itemUnit]: layout }))}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  exampleSegment: { alignSelf: 'flex-end' },
  exampleToggle: { alignSelf: 'flex-start' },
  hintStrong: { fontFamily: fonts.bodyBold, color: colors.inversePrimary },
});
