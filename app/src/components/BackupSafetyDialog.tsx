import { useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { useAppTheme } from '@/theme/ThemeContext';
import { colors, size } from '@/theme/tokens';
import { AppText } from './AppText';
import { ConfirmDialog } from './ConfirmDialog';
import { useBackupWords } from './useBackupWords';

type Tone = 'data' | 'hp' | 'luar';

const TONE: Record<Tone, { bg: string; fg: string; border: string }> = {
  data: { bg: colors.surfaceContainerHigh, fg: colors.onSurface, border: colors.outline },
  hp: { bg: colors.warningContainer, fg: colors.onWarningContainer, border: colors.warning },
  luar: { bg: colors.successContainer, fg: colors.onSuccessContainer, border: colors.success },
};

/** Lebar kolom panah di antara dua kolom kotak. */
const ARROW_W = 28;
/** Panah buatan sendiri (pemilik 28/11/2026, Log Q-406): batang 2 dp + kepala segitiga, menyatu tanpa celah. */
const STEM = 2;
const HEAD_HALF = 6;
const HEAD_LEN = 9;
const ARROW_COLOR = colors.onSurfaceVariant;

/** Panah → : batang mendatar + kepala segitiga (segitiga dari garis tepi View: tanpa ikon / gambar). */
function ArrowRight() {
  return (
    <View style={styles.arrowRight}>
      <View style={[styles.stemH, { height: STEM }]} />
      <View style={styles.headRight} />
    </View>
  );
}

/**
 * Dialog "Cadangan mana yang aman?" (pemilik 28/11/2026, Log Q-403/Q-404/Q-405): gambar alur letak salinan data, sama dengan
 * gambar yang dibahas di chat. Dibuat dari kotak, teks, dan panah buatan sendiri (garis + segitiga dari View), bukan file gambar, supaya ukuran aplikasi tidak
 * bertambah dan teksnya tetap mengikuti Ukuran huruf. Lebar kotak = setengah lebar dialog (mengikuti lebar layar), tinggi =
 * isinya; teks panjang turun ke baris berikutnya. Kiri = di dalam HP, kanan = di luar HP, panah = arah salinan:
 * - Data toko → WhatsApp/Telegram/Drive (lewat [Buat Cadangan]); Data toko ↓ backup di HP;
 * - Backup otomatis → Google Drive toko (unggahan otomatis); Simpan di folder HP tidak keluar dari HP.
 * Data toko kotak abu-abu (asal yang dicadangkan, bukan tempat backup); kuning = ikut hilang bila HP hilang, hijau = aman.
 */
export function BackupSafetyDialog({ onClose }: { onClose: () => void }) {
  const { t } = useAppTheme();
  // Istilah cadangan per mode (Log Q-470)
  const words = useBackupWords();
  // Tinggi kotak Data toko: panah → digeser ke tengah kotak itu (bukan tengah baris, yang ikut kotak kanan yang lebih tinggi)
  const [dataHeight, setDataHeight] = useState(0);
  // Tinggi kotak Backup otomatis: panah → ke Google Drive toko di tengah kotak itu
  const [autoHeight, setAutoHeight] = useState(0);
  // Lebar kolom pasti = (lebar isi dialog − kolom panah) / 2, diukur sekali; semua kotak kiri sama lebar, begitu juga kanan.
  // Bukan `flex: 1`: di web padding kotak ikut menambah lebar sehingga kotak tidak sejajar (temuan pemilik 28/11/2026)
  const [areaWidth, setAreaWidth] = useState(0);
  const columnWidth = areaWidth ? (areaWidth - ARROW_W) / 2 : undefined;
  const cell = (content: ReactNode) => <View style={columnWidth ? { width: columnWidth } : styles.flex}>{content}</View>;
  const boxStyle = (tone: Tone) => [styles.box, { backgroundColor: TONE[tone].bg, borderColor: TONE[tone].border, borderRadius: t.radius.button, padding: t.space.sm }];
  const box = (tone: Tone, title: string, sub: string, onLayout?: (height: number) => void) => (
    <View style={boxStyle(tone)} onLayout={onLayout && ((event) => onLayout(event.nativeEvent.layout.height))}>
      <AppText variant="bodyStrong" style={{ color: TONE[tone].fg }}>
        {title}
      </AppText>
      <AppText variant="caption" style={{ color: TONE[tone].fg }}>
        {sub}
      </AppText>
    </View>
  );
  const legend = (tone: Tone, text: string) => (
    <View style={[styles.legendRow, { gap: t.space.sm }]}>
      <View style={[styles.swatch, { backgroundColor: TONE[tone].bg, borderColor: TONE[tone].border }]} />
      <AppText variant="caption" style={styles.flex}>
        {text}
      </AppText>
    </View>
  );
  return (
    <ConfirmDialog visible title={words('Cadangan mana yang aman?')} cancelLabel="Mengerti" onCancel={onClose}>
      <View style={{ gap: t.space.xs }} onLayout={(event) => setAreaWidth(event.nativeEvent.layout.width)}>
        <View style={styles.row}>
          <AppText variant="bodyStrong" style={styles.flex}>
            Di dalam HP
          </AppText>
          <View style={{ width: ARROW_W }} />
          <AppText variant="bodyStrong" style={styles.flex}>
            Di luar HP
          </AppText>
        </View>
        {/*
          Baris 1: kotak Data toko setinggi isinya; di bawahnya satu panah ↓ utuh (batang mengisi sisa tinggi baris bila kotak
          kanan lebih tinggi, kepala di ujung bawah), menunjuk kotak Backup otomatis. Panah → di tengah kotak Data toko.
        */}
        <View style={[styles.row, styles.stretch]}>
          <View style={columnWidth ? { width: columnWidth } : styles.flex}>
            {box('data', 'Data toko', 'Produk, transaksi, foto', setDataHeight)}
            {/* Batang + kepala di tengah kolom; kotaknya tetap selebar kolom seperti kotak di bawahnya */}
            <View style={[styles.stemV, { width: STEM, minHeight: t.space.md }]} />
            <View style={styles.headDown} />
          </View>
          <View style={{ width: ARROW_W, paddingTop: Math.max(0, dataHeight / 2 - HEAD_HALF) }}>
            <ArrowRight />
          </View>
          {cell(box('luar', 'WhatsApp, Telegram, Drive', words('Lewat Buat Cadangan')))}
        </View>
        {/*
          Baris 2: kolom kiri = Backup otomatis lalu Simpan di folder HP, rapat (jaraknya sama di layar lebar maupun sempit,
          tidak menunggu tinggi kotak Google Drive toko, temuan pemilik 28/11/2026); panah → di tengah kotak Backup otomatis.
        */}
        <View style={styles.row}>
          <View style={[columnWidth ? { width: columnWidth } : styles.flex, { gap: t.space.xs }]}>
            {box('hp', words('Cadangan otomatis'), 'Sehari sekali', setAutoHeight)}
            {box('hp', 'Simpan di folder HP', words('Lewat Buat Cadangan'))}
          </View>
          <View style={{ width: ARROW_W, paddingTop: Math.max(0, autoHeight / 2 - HEAD_HALF) }}>
            <ArrowRight />
          </View>
          {cell(box('luar', 'Google Drive toko', 'Diunggah otomatis'))}
        </View>
      </View>
      <View style={{ gap: t.space.xs }}>
        {legend('hp', 'Ikut hilang bila HP hilang atau rusak.')}
        {legend('luar', 'Tetap ada, bisa dipulihkan di HP baru.')}
      </View>
      <AppText>{words('“Cadangan terakhir” di Dashboard hanya menghitung yang hijau.')}</AppText>
    </ConfirmDialog>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'flex-start' },
  stretch: { alignItems: 'stretch' },
  box: { borderWidth: size.line, gap: 2 },
  // Batang panah ke bawah: mengisi sisa tinggi baris, lalu kepala segitiga menempel di ujungnya (keduanya di tengah kolom)
  stemV: { flexGrow: 1, alignSelf: 'center', backgroundColor: ARROW_COLOR },
  // Segitiga dari garis tepi: sisi kiri & kanan bening, sisi atas berwarna = segitiga menunjuk ke bawah
  headDown: {
    alignSelf: 'center',
    width: 0,
    height: 0,
    borderLeftWidth: HEAD_HALF,
    borderRightWidth: HEAD_HALF,
    borderTopWidth: HEAD_LEN,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderTopColor: ARROW_COLOR,
  },
  arrowRight: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 3 },
  stemH: { flex: 1, backgroundColor: ARROW_COLOR },
  // Sisi atas & bawah bening, sisi kiri berwarna = segitiga menunjuk ke kanan
  headRight: {
    width: 0,
    height: 0,
    borderTopWidth: HEAD_HALF,
    borderBottomWidth: HEAD_HALF,
    borderLeftWidth: HEAD_LEN,
    borderTopColor: 'transparent',
    borderBottomColor: 'transparent',
    borderLeftColor: ARROW_COLOR,
  },

  legendRow: { flexDirection: 'row', alignItems: 'center' },
  swatch: { width: 16, height: 16, borderRadius: 4, borderWidth: size.line },
});
