import { useEffect, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';

import { pickPhoto, pickProblem, pickRaw, type PhotoKind, type PhotoSource, type RawPhoto } from '@/db/foto';
import { backgroundRemovalAvailable, prepareBackgroundRemoval } from '@/photo/background-removal';
import { useAppTheme } from '@/theme/ThemeContext';
import { colors } from '@/theme/tokens';
import { AppButton } from './AppButton';
import { AppText } from './AppText';
import { PhotoCropper } from './PhotoCropper';
import { BottomSheet } from './Sheet';
import { useToast } from './Toast';

/**
 * Lembar pilih sumber foto (Log Q-218): [Ambil foto] (kamera) dan [Pilih dari galeri], berlabel di kedua mode supaya user
 * awam tahu bedanya. Hasil yang sudah dipotong + diperkecil dikirim lewat `onPicked`; gagal / izin ditolak dijelaskan
 * lewat toast, dibatalkan sendiri oleh user = diam (memang kemauan user).
 */
export function PhotoSourceSheet({
  kind,
  title,
  onPicked,
  onRaw,
  onClose,
}: {
  kind: PhotoKind;
  title: string;
  onPicked: (uri: string) => void;
  /** Foto produk: foto mentah untuk layar potong sendiri (Log Q-385); tanpa ini dipotong layar bawaan HP (foto QRIS). */
  onRaw?: (photo: RawPhoto) => void;
  onClose: () => void;
}) {
  const { t } = useAppTheme();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const pick = async (source: PhotoSource) => {
    setBusy(true);
    if (onRaw) {
      const raw = await pickRaw(source);
      setBusy(false);
      if (raw.ok) {
        onRaw({ uri: raw.uri, width: raw.width, height: raw.height });
        return;
      }
      const why = pickProblem(raw.reason);
      if (why) toast.show(why, 'error');
      return;
    }
    const result = await pickPhoto(kind, source);
    setBusy(false);
    if (result.ok) {
      onPicked(result.uri);
      return;
    }
    const why = pickProblem(result.reason);
    if (why) toast.show(why, 'error');
  };
  return (
    <BottomSheet visible title={title} onClose={onClose}>
      <View style={{ gap: t.space.md }}>
        <AppButton label="Ambil foto" icon="camera-outline" variant="secondary" disabled={busy} disabledReason="Sedang mengolah foto…" onPress={() => void pick('kamera')} />
        <AppButton label="Pilih dari galeri" icon="image-outline" variant="secondary" disabled={busy} disabledReason="Sedang mengolah foto…" onPress={() => void pick('galeri')} />
      </View>
    </BottomSheet>
  );
}

/**
 * Isian Foto produk di Tambah/Edit Produk (Log Q-104): belum ada → [Tambah Foto]; sudah ada → foto persegi + [Ganti foto]
 * dan [Hapus foto]. Foto yang dipilih diatur dulu di layar potong sendiri (Log Q-385; [Hapus latar] ada di sana). Perubahan
 * baru tersimpan saat form disimpan (pemanggil yang menyimpan dan membuang file lama).
 */
export function ProductPhotoField({ photo, onChange }: { photo: string | null; onChange: (uri: string | null) => void }) {
  const { t } = useAppTheme();
  const [choosing, setChoosing] = useState(false);
  // Foto yang baru dipilih, menunggu diatur di layar potong (Log Q-385)
  const [cropping, setCropping] = useState<RawPhoto | null>(null);
  // Model Hapus latar (ML Kit) diminta lebih awal saat isian foto tampil, supaya biasanya sudah siap di layar potong
  useEffect(() => {
    if (backgroundRemovalAvailable) void prepareBackgroundRemoval();
  }, []);
  return (
    <View style={{ gap: t.space.sm }}>
      {photo ? (
        <>
          <AppText variant="bodyStrong">Foto produk</AppText>
          {/* Foto utuh (contain), sama seperti kartu produk: pratinjau = yang tersimpan; dulu terpotong (cover) sehingga user
              mengira fotonya rusak lalu mengganti ulang (pemilik 28/11/2026, Log Q-388) */}
          <Image source={{ uri: photo }} style={[styles.photo, { borderRadius: t.radius.card }]} resizeMode="contain" accessibilityLabel="Foto produk" />
          <View style={[styles.row, { gap: t.space.sm }]}>
            <View style={styles.flex}>
              <AppButton label="Ganti foto" icon="camera-retake-outline" variant="secondary" onPress={() => setChoosing(true)} />
            </View>
            <View style={styles.flex}>
              <AppButton label="Hapus foto" icon="trash-can-outline" variant="dangerOutline" onPress={() => onChange(null)} />
            </View>
          </View>
        </>
      ) : (
        <AppButton label="Tambah Foto" variant="secondary" icon="camera-plus-outline" onPress={() => setChoosing(true)} />
      )}
      {choosing && (
        <PhotoSourceSheet
          kind="produk"
          title={photo ? 'Ganti foto produk' : 'Tambah foto produk'}
          onPicked={(uri) => {
            setChoosing(false);
            onChange(uri);
          }}
          onRaw={(raw) => {
            setChoosing(false);
            setCropping(raw);
          }}
          onClose={() => setChoosing(false)}
        />
      )}
      {cropping && (
        <PhotoCropper
          photo={cropping}
          onDone={(uri) => {
            setCropping(null);
            onChange(uri);
          }}
          onCancel={() => setCropping(null)}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  // Pratinjau persegi 160 dp di kiri (ukuran kartu produk), tidak memenuhi lebar supaya form tetap ringkas
  // Latar putih = latar foto di kartu produk (sisa kotak di samping foto tegak/mendatar tidak tampak sebagai bingkai abu-abu,
  // pemilik 28/11/2026, Log Q-388)
  photo: { width: 160, height: 160, backgroundColor: colors.surfaceContainerLowest },
  row: { flexDirection: 'row' },
  // Sebelum / Sesudah: persegi selebar setengah dialog
  // Hasil hapus latar sudah berlatar putih; latar kotak putih juga supaya tepinya tidak tampak abu-abu
  flex: { flex: 1 },
});
