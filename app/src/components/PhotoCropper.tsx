import { useState } from 'react';
import { Image, Modal, StyleSheet, useWindowDimensions, View, type GestureResponderEvent } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { cropRaw, rotateRaw, storeCroppedPhoto, type RawPhoto } from '@/db/foto';
import { centeredView, clampView, cropRect, displayedSize, MAX_ZOOM, minZoom, ZOOM_STEP, zoomAtCenter, type CropView } from '@/domain/potong-foto';
import { backgroundRemovalAvailable, removeBackground } from '@/photo/background-removal';
import { useAppTheme } from '@/theme/ThemeContext';
import { colors, size } from '@/theme/tokens';
import { ActionButton } from './ActionButton';
import { AppButton } from './AppButton';
import { AppHeader } from './AppHeader';
import { AppText } from './AppText';
import { ProgressDialog } from './ProgressDialog';
import { useToast } from './Toast';

/** Jarak dua jari (untuk perbesaran dengan cubit). */
const pinchDistance = (event: GestureResponderEvent) => {
  const [a, b] = event.nativeEvent.touches;
  return Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY);
};

/**
 * Layar potong foto produk sendiri (pemilik 27/11/2026, Log Q-385), menggantikan layar potong bawaan HP yang tidak bisa diubah
 * ("CROP" lalu kembali sendiri, tanpa tombol Selesai). Satu halaman: foto di bawah kotak persegi tetap; yang terlihat di
 * kotak = yang disimpan. Geser dengan satu jari, perbesar dengan dua jari (cubit) atau tombol [Perbesar]/[Perkecil] (untuk
 * user yang belum biasa mencubit layar), [Putar], [Hapus latar] (build native, Log Q-274), lalu [Batal] / [Selesai].
 * `onDone` menerima alamat foto produk yang sudah disimpan (512 px WebP), sama dengan foto dari kamera/galeri sebelumnya.
 */
export function PhotoCropper({ photo, onDone, onCancel }: { photo: RawPhoto; onDone: (uri: string) => void; onCancel: () => void }) {
  const { t } = useAppTheme();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  // Kotak persegi selebar isi halaman, tetapi tidak lebih tinggi dari ±55% layar (HP pendek / tablet mendatar)
  const box = Math.round(Math.min(window.width - 2 * size.screenGutter, size.contentMax - 2 * size.screenGutter, window.height * 0.55));
  const [current, setCurrent] = useState(photo);
  const [view, setView] = useState<CropView>(() => centeredView(photo, box));
  // Hasil Hapus latar menggantikan foto di kotak; `original` = keadaan sebelumnya untuk [Pakai foto asli lagi]
  const [original, setOriginal] = useState<{ photo: RawPhoto; view: CropView } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  /*
   * Gerakan jari lewat responder sentuh View (bukan PanResponder + ref): penangan dibuat ulang setiap gambar dan selalu membaca
   * keadaan terbaru. `gestureStart` = keadaan saat jari menyentuh (atau saat jari kedua ikut menyentuh / kembali satu jari).
   */
  const [gestureStart, setGestureStart] = useState<{ view: CropView; pageX: number; pageY: number; distance: number } | null>(null);
  const beginGesture = (event: GestureResponderEvent) => {
    const touches = event.nativeEvent.touches;
    setGestureStart({ view, pageX: event.nativeEvent.pageX, pageY: event.nativeEvent.pageY, distance: touches.length > 1 ? pinchDistance(event) : 0 });
  };
  const moveGesture = (event: GestureResponderEvent) => {
    if (!gestureStart) return;
    const twoFingers = event.nativeEvent.touches.length > 1;
    // Jumlah jari berubah (jari kedua menyentuh / diangkat): titik awal diambil ulang dari keadaan sekarang
    if (twoFingers !== gestureStart.distance > 0) {
      beginGesture(event);
      return;
    }
    if (twoFingers) {
      setView(zoomAtCenter(gestureStart.view, gestureStart.view.zoom * (pinchDistance(event) / gestureStart.distance), current, box));
      return;
    }
    const start = gestureStart.view;
    setView(clampView({ ...start, x: start.x + event.nativeEvent.pageX - gestureStart.pageX, y: start.y + event.nativeEvent.pageY - gestureStart.pageY }, current, box));
  };

  const zoomBy = (factor: number) => setView((prev) => zoomAtCenter(prev, prev.zoom * factor, current, box));

  const rotate = async () => {
    setBusy('Memutar foto…');
    try {
      const rotated = await rotateRaw(current);
      setCurrent(rotated);
      setView(centeredView(rotated, box));
    } catch {
      toast.show('Foto gagal diputar. Coba lagi.', 'error');
    } finally {
      setBusy(null);
    }
  };

  // Latar dihapus dari bagian yang terlihat di kotak (lebih cepat dari seluruh foto); hasilnya menggantikan foto di kotak
  const removeLatar = async () => {
    setBusy('Menghapus latar foto…');
    try {
      const cropped = await cropRaw(current, cropRect(view, current, box));
      const removed = await removeBackground(cropped.uri);
      if (!removed.ok) {
        toast.show(removed.message, 'error');
        return;
      }
      const result = { uri: removed.uri, width: cropped.width, height: cropped.height };
      setOriginal({ photo: current, view });
      setCurrent(result);
      setView(centeredView(result, box));
    } catch {
      toast.show('Latar foto gagal dihapus. Foto asli tetap dipakai. Coba lagi.', 'error');
    } finally {
      setBusy(null);
    }
  };

  const restoreOriginal = () => {
    if (!original) return;
    setCurrent(original.photo);
    setView(original.view);
    setOriginal(null);
  };

  const finish = async () => {
    setBusy('Menyimpan foto…');
    try {
      onDone(await storeCroppedPhoto(current.uri, cropRect(view, current, box)));
    } catch {
      toast.show('Foto gagal disimpan. Coba lagi.', 'error');
    } finally {
      setBusy(null);
    }
  };

  const shown = displayedSize(current, box, view.zoom);
  return (
    // Tombol Kembali HP = Batal (foto tidak dipakai)
    <Modal visible animationType="slide" statusBarTranslucent onRequestClose={onCancel}>
      <SafeAreaView style={[styles.flex, { backgroundColor: t.screenBackground }]} edges={['left', 'right']}>
        <AppHeader title="Atur foto produk" onBack={onCancel} />
        <View style={[styles.flex, styles.center, { paddingHorizontal: size.screenGutter, gap: t.space.md }]}>
          <AppText color="onSurfaceVariant" style={styles.textCenter}>
            Geser dan perbesar foto supaya produk pas di dalam kotak. Yang terlihat di kotak itulah fotonya.
          </AppText>
          <View
            onStartShouldSetResponder={() => true}
            onMoveShouldSetResponder={() => true}
            // Geseran tidak diambil alih komponen lain (mis. modal) selama jari masih di kotak
            onResponderTerminationRequest={() => false}
            onResponderGrant={beginGesture}
            onResponderMove={moveGesture}
            onResponderRelease={() => setGestureStart(null)}
            accessibilityLabel="Kotak foto produk. Geser dengan satu jari, perbesar dengan dua jari."
            style={[styles.box, { width: box, height: box, borderRadius: t.radius.card }]}
          >
            <Image source={{ uri: current.uri }} style={{ position: 'absolute', left: view.x, top: view.y, width: shown.width, height: shown.height }} />
            {/* Bingkai di atas foto (bukan garis tepi kotak): garis tepi menyempitkan bagian yang terlihat 2 dp di tiap sisi, sehingga
                yang terlihat tidak sama dengan yang dipotong */}
            <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.frame, { borderRadius: t.radius.card }]} />
          </View>
          <View style={[styles.row, { gap: t.space.md }]}>
            <ActionButton icon="magnify-minus-outline" label="Perkecil" labeled inactive={view.zoom <= minZoom(current)} onPress={() => (view.zoom <= minZoom(current) ? toast.show('Foto sudah terlihat utuh, tidak bisa diperkecil lagi.', 'info') : zoomBy(1 / ZOOM_STEP))} />
            <ActionButton icon="magnify-plus-outline" label="Perbesar" labeled inactive={view.zoom >= MAX_ZOOM} onPress={() => (view.zoom >= MAX_ZOOM ? toast.show('Foto sudah sebesar mungkin.', 'info') : zoomBy(ZOOM_STEP))} />
            <ActionButton icon="rotate-right" label="Putar" labeled onPress={() => void rotate()} />
          </View>
          {backgroundRemovalAvailable &&
            (original ? (
              <View style={{ gap: t.space.xs, alignItems: 'center' }}>
                <AppText color="success">Latar sudah dihapus.</AppText>
                <AppButton label="Pakai foto asli lagi" variant="text" onPress={restoreOriginal} />
              </View>
            ) : (
              <AppButton label="Hapus latar" icon="image-edit-outline" variant="secondary" onPress={() => void removeLatar()} />
            ))}
        </View>
        <View style={[styles.row, { paddingHorizontal: size.screenGutter, paddingTop: t.space.sm, paddingBottom: t.space.lg + insets.bottom, gap: t.space.md }]}>
          <View style={styles.flex}>
            <AppButton label="Batal" variant="secondary" onPress={onCancel} />
          </View>
          <View style={styles.flex}>
            <AppButton label="Selesai" icon="check" onPress={() => void finish()} />
          </View>
        </View>
        <ProgressDialog visible={busy !== null} text={busy ?? ''} />
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  textCenter: { textAlign: 'center' },
  row: { flexDirection: 'row', alignItems: 'center' },
  // Kotak foto: isi di luar kotak tidak terlihat; latar putih (warna kartu produk) di balik foto
  box: { overflow: 'hidden', backgroundColor: colors.surfaceContainerLowest },
  frame: { borderWidth: 2, borderColor: colors.primary },
});
