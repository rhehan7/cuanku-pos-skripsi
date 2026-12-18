import { useEffect, useState } from 'react';
import { Animated, Easing, Modal, StyleSheet, View } from 'react-native';

import { useAppTheme } from '@/theme/ThemeContext';
import { colors } from '@/theme/tokens';
import { AppText } from './AppText';
import { SCRIM } from './ConfirmDialog';

/**
 * Dialog proses (spesifikasi §2.7 "Dialog Menghubungkan", aturan indikator Q-62): tulisan apa yang sedang dikerjakan +
 * garis proses yang terus bergerak (tanpa persen), supaya user tahu aplikasi sedang bekerja dan tidak menekan tombol
 * berulang kali. Tanpa tombol Batal: proses di belakangnya punya batas waktu sendiri (mis. printer 10 detik).
 */
export function ProgressDialog({ visible, text, hint }: { visible: boolean; text: string; /** Keterangan kecil di bawah judul (mis. perkiraan lama). */ hint?: string }) {
  const { mode, t } = useAppTheme();
  return (
    // Tombol Kembali HP diabaikan selama proses berjalan (dialog tertutup sendiri saat proses selesai/gagal)
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={() => undefined}>
      <View style={[styles.backdrop, { paddingHorizontal: t.space.lg }]}>
        <View
          accessibilityViewIsModal
          accessibilityLiveRegion="polite"
          style={[styles.dialog, { borderRadius: t.radius.dialog, padding: t.space.lg, gap: t.space.lg, borderWidth: mode === 'klasik' ? t.border.card : 0 }]}
        >
          <View style={{ gap: t.space.xs }}>
            <AppText variant="bodyStrong">{text}</AppText>
            {hint ? <AppText color="onSurfaceVariant">{hint}</AppText> : null}
          </View>
          {visible && <MovingBar />}
        </View>
      </View>
    </Modal>
  );
}

/** Garis proses tak-tentu: potongan sepertiga lebar bergerak dari kiri ke kanan berulang-ulang (Material "indeterminate"). */
function MovingBar() {
  const [width, setWidth] = useState(0);
  const [progress] = useState(() => new Animated.Value(0));
  useEffect(() => {
    // useNativeDriver: animasi berjalan di sisi Android, tetap mulus walau JS sedang sibuk (mis. menyusun nota)
    const loop = Animated.loop(Animated.timing(progress, { toValue: 1, duration: 1300, easing: Easing.inOut(Easing.ease), useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [progress]);
  const segment = width / 3;
  return (
    <View
      style={styles.track}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      accessibilityRole="progressbar"
      accessibilityLabel="Sedang diproses"
    >
      {width > 0 && <Animated.View style={[styles.bar, { width: segment, transform: [{ translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [-segment, width] }) }] }]} />}
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: SCRIM, justifyContent: 'center', alignItems: 'center' },
  dialog: { width: '100%', maxWidth: 480, backgroundColor: colors.surfaceContainerLowest, borderColor: colors.outline, elevation: 6 },
  track: { height: 6, borderRadius: 3, overflow: 'hidden', backgroundColor: colors.primaryContainer },
  bar: { height: 6, borderRadius: 3, backgroundColor: colors.primary },
});
