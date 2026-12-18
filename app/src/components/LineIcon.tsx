import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useAppTheme } from '@/theme/ThemeContext';
import { lineRatio } from '@/theme/tokens';
import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';

/** Varian teks yang bisa didampingi LineIcon (semuanya font isi Atkinson Hyperlegible Next). */
type LineIconVariant = 'caption' | 'body' | 'bodyStrong';

// Ukuran tegak font Atkinson Hyperlegible Next (semua ketebalan sama, dibaca dari file font; satuan = ukuran huruf):
// tinggi atas (ascender) 0,984, bawah (descender) 0,316, tinggi huruf kapital 0,668. Android dan browser menaruh kotak
// font (0,984 + 0,316) di tengah tinggi baris (lineHeight), jadi letak garis atas huruf kapital bisa dihitung pasti.
const FONT_ASCENT = 0.984;
const FONT_DESCENT = 0.316;
const FONT_CAP = 0.668;
// Tinggi huruf kecil (x-height) font yang sama, dari file font (OS/2 sxHeight)
const FONT_XHEIGHT = 0.496;
// Lingkaran ikon ⓘ (information-outline) mengisi 20 dari kotak 24: ada jarak 2/24 di atas lingkaran
const ICON_CIRCLE = 20 / 24;
const ICON_TOP_GAP = 2 / 24;

/**
 * Ikon di depan teks keterangan (ⓘ, ⚠, ✓, …).
 *
 * Ikon ⓘ, dua aturan (pemilik 20–21/11/2026, Log Q-341, Q-348):
 * - teks SATU baris → ikon sejajar tengah tegak dengan baris itu;
 * - teks BEBERAPA baris → ujung atas lingkaran ikon tepat di garis atas huruf baris pertama (tidak lebih tinggi dari teks).
 * Besar lingkaran ⓘ = ukuran huruf (1 em), jadi ikut ukuran huruf aplikasi dan ukuran huruf sistem Android.
 *
 * Ikon lain (⚠, ✓, ⇄, printer, …) tidak bermasalah dengan teks sebelahnya, jadi tetap seperti sebelumnya (pemilik
 * 21/11/2026): ukuran tetap `size` dan di tengah tegak baris pertama.
 *
 * Jumlah baris teks baru diketahui setelah tampil (bergantung lebar layar dan ukuran huruf), jadi ikon mengukur dua hal
 * miliknya sendiri lewat onLayout: tinggi satu baris (teks tak terlihat bervarian sama) dan tinggi barisnya (kotak ikon
 * merentang setinggi baris tata letak, `alignSelf: 'stretch'`). Lebih tinggi dari 1,5 baris = teks beberapa baris.
 * Dipakai di dalam baris `flexDirection: 'row'` + `alignItems: 'flex-start'` yang hanya berisi ikon ini dan teksnya.
 */
export function LineIcon({
  name,
  color,
  variant = 'caption',
  size = 20,
  isStatusIcon = false,
  isLowercaseCentered = false,
}: {
  name: IconName;
  color: string;
  variant?: LineIconVariant;
  /** Ukuran tetap untuk ikon selain ⓘ (ⓘ mengikuti ukuran huruf). */
  size?: number;
  /**
   * Ikon daftar status (✓, ⓘ, ⚠; pemilik 01/12/2026, kotak "Izin yang dibutuhkan" di Backup & Restore): semuanya berukuran `size` (ⓘ tidak dikecilkan,
   * supaya tidak tampak lebih kecil dari ✓ di atas / bawahnya), dan semuanya memakai aturan letak ⓘ: teks satu baris → di
   * tengah tegak; beberapa baris → ujung atas lingkaran di garis atas huruf baris pertama (pemilik: "konsep ini sama seperti
   * yang diterapkan icon 'ⓘ' ketika teksnya memiliki 2 baris").
   */
  isStatusIcon?: boolean;
  /**
   * Di tengah huruf KECIL baris pertama, bukan di tengah tinggi baris (tengah baris = tengah huruf kapital): ±1,4 dp lebih
   * turun, untuk teks yang kebanyakan huruf kecil (pemilik 01/12/2026: ✓ di samping "Backup terakhir: …" tampak terlalu
   * tinggi bila di tengah baris, terlalu rendah bila memakai aturan ⓘ).
   */
  isLowercaseCentered?: boolean;
}) {
  const { t } = useAppTheme();
  const textKey = variant === 'bodyStrong' ? 'body' : variant;
  const tokenSize = t.text[textKey];
  // Tinggi baris menurut token (rumus sama dengan AppText); dipakai sebelum terukur
  const tokenLine = Math.round(tokenSize * lineRatio[textKey]);
  const [line, setLine] = useState(tokenLine);
  const [rowHeight, setRowHeight] = useState(tokenLine);
  const isInfo = name === 'information-outline' && !isStatusIcon;
  const isMultiline = rowHeight > line * 1.5;
  // Ukuran huruf sebenarnya: ukuran token × pembesaran huruf sistem (terbaca dari tinggi baris yang terukur)
  const fontSize = tokenSize * (line / tokenLine);
  const iconSize = isInfo ? Math.round(fontSize / ICON_CIRCLE) : size;
  // Garis atas huruf kapital dari atas baris: sisa tinggi baris dibagi rata atas-bawah, lalu jarak ascender ke kapital
  const capTop = (line - (FONT_ASCENT + FONT_DESCENT) * fontSize) / 2 + (FONT_ASCENT - FONT_CAP) * fontSize;
  // Aturan "ujung atas di garis atas huruf" untuk ⓘ, dan untuk semua ikon daftar status (ikon lingkaran ✓ juga berjarak
  // 2/24 di atas lingkarannya, sama dengan ⓘ)
  const isCapAligned = (isInfo || isStatusIcon) && isMultiline;
  // Tengah huruf kecil = tengah baris + setengah selisih tinggi kapital dan tinggi huruf kecil (garis dasar keduanya sama)
  const lowercaseShift = isLowercaseCentered ? ((FONT_CAP - FONT_XHEIGHT) / 2) * fontSize : 0;
  const iconTop = isCapAligned ? capTop - iconSize * ICON_TOP_GAP : (line - iconSize) / 2 + lowercaseShift;
  return (
    <View
      style={[styles.box, { width: iconSize }]}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      onLayout={(event) => {
        const measured = Math.round(event.nativeEvent.layout.height);
        if (measured > 0 && measured !== rowHeight) setRowHeight(measured);
      }}
    >
      {/* Teks kosong selebar 0 (spasi lebar-nol) setinggi satu baris: pengukur tinggi satu baris */}
      <AppText
        variant={variant}
        style={styles.ghost}
        onLayout={(event) => {
          const measured = Math.round(event.nativeEvent.layout.height);
          if (measured > 0 && measured !== line) setLine(measured);
        }}
      >
        {'​'}
      </AppText>
      <View style={[styles.icon, { top: Math.round(iconTop) }]}>
        <Icon name={name} size={iconSize} color={color} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignSelf: 'stretch' },
  ghost: { opacity: 0 },
  icon: { position: 'absolute', left: 0 },
});
