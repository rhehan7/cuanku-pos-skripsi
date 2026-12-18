import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppButton } from '@/components/AppButton';
import { AppHeader } from '@/components/AppHeader';
import { AppText } from '@/components/AppText';
import { HintFrequencyChoice } from '@/components/HintFrequencyChoice';
import { JumlahField, UNIT_HINT_KEY } from '@/components/JumlahField';
import { KeypadFormScroll, useKeypadForm, type Amount } from '@/components/KeypadForm';
import { useGutter } from '@/components/layout';
import { ModeSwitch } from '@/components/ModeSwitch';
import { noBreak } from '@/components/noBreak';
import { PreviewSection } from '@/components/PreviewSection';
import { useResetPageHints } from '@/components/PageHints';
import { resetOnceHint, useHintFrequency, useOnceHint } from '@/components/useOnceHint';
import { useAppTheme } from '@/theme/ThemeContext';
import { colors } from '@/theme/tokens';

type FieldId = 'mulaiKg' | 'mulaiGram' | 'hpBaru';

const INITIAL: Record<FieldId, Amount> = {
  mulaiKg: { entry: { text: '4½', replace: false }, unit: 'kg' },
  mulaiGram: { entry: { text: '600', replace: false }, unit: 'gram' },
  hpBaru: { entry: { text: '', replace: false }, unit: 'kg' },
};

/**
 * K-03 Tombol segmen [● kg | gram] + tooltip pertama kali (spesifikasi C.2).
 * Semua contoh bisa diisi lewat keypad dan diganti satuannya (K-03 v2: tidak ada contoh "mati").
 */
export default function UnitSegmentScreen() {
  const { t } = useAppTheme();
  const [keypadOpen, setKeypadOpen] = useState(false);
  const form = useKeypadForm(INITIAL, setKeypadOpen);
  const gutter = useGutter();

  const field = (id: FieldId, label: string, required?: boolean) => (
    <View ref={form.fieldRef(id)}>
      <JumlahField label={label} required={required} {...form.fieldProps(id)} />
    </View>
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.screenBackground }} edges={['left', 'right']}>
      <AppHeader title={`Satuan kg/gram (${noBreak('K-03')})`} onBack={() => router.back()} />
      {!keypadOpen && (
        <View style={{ paddingHorizontal: gutter, paddingTop: t.space.sm }}>
          <ModeSwitch />
        </View>
      )}
      <KeypadFormScroll form={form}>
        <PreviewSection
          title="Keadaan"
          note="Tombol satuan di samping setiap kolom jumlah berat; default kg. Coba isi kolom dan ganti satuannya."
        >
          {field('mulaiKg', 'Mulai dari kg')}
          {field('mulaiGram', 'Mulai dari gram')}
        </PreviewSection>

        <PreviewSection
          title="Tooltip satuan"
          note="Muncul saat kolom berat dibuka; hilang lewat [Mengerti] atau saat pilihan satuan ditekan."
        >
          <HintSettingPreview />
          {field('hpBaru', 'Stok Minimum', true)}
          <ResetHintButton onBefore={form.close} />
        </PreviewSection>
      </KeypadFormScroll>
    </SafeAreaView>
  );
}

/**
 * Contoh pengaturan "Petunjuk penggunaan" (nanti di Pengaturan Toko → Tampilan, U-02).
 * Pengaturan ini hanya berlaku di mode Klasik; di mode Modern hal itu dijelaskan, bukan didiamkan.
 */
function HintSettingPreview() {
  const { mode, setMode, t } = useAppTheme();
  const resetPage = useResetPageHints();
  const hint = useOnceHint(UNIT_HINT_KEY);

  if (mode === 'modern') {
    return (
      <View style={[styles.infoBox, { gap: t.space.sm, padding: t.space.md, borderRadius: t.radius.card }]}>
        <AppText variant="bodyStrong">Mode tampilan sekarang: Modern</AppText>
        <AppText variant="caption" color="onSurface">
          Di mode Modern, tooltip satuan muncul sekali saja di HP ini{hint.seen ? ' (sudah pernah dilihat, jadi tidak muncul lagi)' : ''}.
          Pengaturan &quot;Petunjuk penggunaan&quot; (Setiap kali / Per halaman / Mati) hanya berlaku di mode Klasik.
        </AppText>
        <AppButton label="Ganti ke mode Klasik" variant="secondary" onPress={() => setMode('klasik')} />
      </View>
    );
  }

  return (
    <View style={{ gap: t.space.sm }}>
      <AppText variant="bodyStrong">Petunjuk penggunaan</AppText>
      <AppText variant="caption">
        Pengaturan yang sama dengan Pengaturan Toko → Tampilan di HP ini (U-02). Berlaku di mode Klasik. Coba ganti,
        lalu buka kolom di bawah.
      </AppText>
      <HintFrequencyChoice
        // Pratinjau: mulai hitungan baru supaya pilihan baru langsung terlihat efeknya
        onChange={() => resetPage()}
      />
    </View>
  );
}

/** Tampilkan tooltip lagi, seperti halaman baru dibuka di HP baru (khusus pratinjau). */
function ResetHintButton({ onBefore }: { onBefore: () => void }) {
  const { mode } = useAppTheme();
  const [frequency] = useHintFrequency();
  const resetPage = useResetPageHints();
  const [message, setMessage] = useState<string | null>(null);
  return (
    <>
      <AppButton
        label="Tampilkan tooltip lagi"
        variant="text"
        onPress={() => {
          onBefore();
          resetPage();
          resetOnceHint(UNIT_HINT_KEY);
          // Jangan diam: bila petunjuk sedang Mati, jelaskan kenapa tidak muncul
          setMessage(
            mode === 'klasik' && frequency === 'mati'
              ? 'Petunjuk sedang Mati, jadi tooltip tidak akan muncul. Pilih "Setiap kali" atau "Per halaman" untuk melihatnya.'
              : 'Siap. Tekan kolom Stok Minimum untuk melihat tooltip.',
          );
        }}
      />
      {message && <AppText variant="caption" color="onSurface">{message}</AppText>}
    </>
  );
}

const styles = StyleSheet.create({
  infoBox: { backgroundColor: colors.secondaryContainer },
});
