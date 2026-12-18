import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useAppTheme } from '@/theme/ThemeContext';
import { colors, size, state } from '@/theme/tokens';
import { AppText } from './AppText';
import { pressFeedback } from './feedback';
import { Icon, type IconName } from './Icon';
import { useTextLines } from './useTextLines';

interface DropdownLineProps {
  icon: IconName;
  text: string;
  accessibilityLabel: string;
  accessibilityHint?: string;
  /**
   * `dropdown` (bawaan) = ▼ membuka pilihan; `link` = › membuka halaman lain (mis. "Pembeli tanpa nama ›" di Data Pelanggan,
   * Log Q-327), bentuk baris sama supaya tetap polos dan tidak menonjol.
   */
  kind?: 'dropdown' | 'link';
  onPress: () => void;
}

/**
 * Baris pilihan polos "📅 Minggu ini · 16–19 November 2026 ▼" tanpa bingkai/kartu, kedua mode (pemilik 19/11/2026, Log Q-298,
 * Q-299). Untuk pilihan yang bukan isi terpenting halaman (periode di halaman rincian Laporan, Daftar Pembayaran, Loyalitas):
 * yang menonjol (kartu/tombol) hanya isi utamanya. Seluruh baris bisa ditekan, memudar saat ditekan.
 * Warna: pilihan (▼) bertulisan gelap (tenang, mudah dibaca), ikon dan ▼ tosca sebagai tanda bisa ditekan (Log Q-300). Tautan
 * (›) bertulisan tosca seperti tautan lain di aplikasi, mis. "Cadangan mana yang aman?" (pemilik 09/12/2026, Log Q-528).
 */
export function DropdownLine({ icon, text, accessibilityLabel, accessibilityHint, kind = 'dropdown', onPress }: DropdownLineProps) {
  const { mode, t } = useAppTheme();
  // Letak kotak teks di dalam baris (kiri: setelah ikon depan; atas: teks di tengah tegak baris), untuk menaruh ▼
  const [textAt, setTextAt] = useState({ x: 0, y: 0 });
  const { lines, textProps } = useTextLines((event) => {
    const { x, y } = event.nativeEvent.layout;
    setTextAt((prev) => (prev.x === x && prev.y === y ? prev : { x, y }));
  });
  const isMultiline = !!lines && lines.count > 1;
  const markName = kind === 'link' ? 'chevron-right' : 'triangle-down';
  const markSize = kind === 'link' ? 22 : t.text.caption - 2;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      onPressIn={() => pressFeedback(mode)}
      onPress={onPress}
      // Tinggi tampak 40 dp supaya hemat tempat (pemilik 19/11/2026, Log Q-300) + area sentuh tambahan 4 dp di atas & bawah
      // = 48 dp, batas nyaman jari. Catatan: di Android area tambahan hanya bekerja di dalam batas induknya
      hitSlop={TOUCH_EXTRA}
      // Efek tekan: seluruh baris memudar, bukan latar tombol (baris ini bukan tombol berbingkai; pemilik 19/11/2026)
      style={({ pressed }) => [styles.line, { gap: t.space.xs }, isMultiline && { paddingRight: markSize + t.space.xs }, pressed && { opacity: state.linkPressed }]}
    >
      {/* Ikon depan juga di tengah baris pertama bila teks 2 baris, segaris dengan ▼ (aturan ikon: 2+ baris = baris pertama).
          Ditengahkan di kotak setinggi baris pertama, bukan dihitung dari ukuran ikon: di HP ikon ikut diperbesar Ukuran font
          Android sehingga kotaknya lebih besar dari `size` (▼ sempat tampak lebih rendah dari baris pertama, Log Q-372) */}
      {isMultiline && lines ? (
        <View style={[styles.firstLine, { marginTop: textAt.y, height: lines.firstLineHeight }]}>
          <Icon name={icon} size={22} color={colors.primary} />
        </View>
      ) : (
        <Icon name={icon} size={22} color={colors.primary} />
      )}
      <AppText variant="bodyStrong" color={kind === 'link' ? 'primary' : undefined} style={styles.shrink} {...textProps}>
        {text}
      </AppText>
      {/*
       * ▼ / › = tanda terpisah tepat setelah teks (Log Q-301). Teks yang turun 2 baris (HP sempit, huruf besar) kotaknya
       * selebar ruang, sehingga ▼ dulu terdorong ke ujung kanan layar, jauh dari teksnya (pemilik 23/11/2026, Log Q-372).
       * Sekarang ▼ ditaruh tepat setelah baris terpanjang (diukur dari baris teks) dan di tengah tegak baris PERTAMA
       * (pemilik: "dibuat sejajar dengan baris pertama"); ruangnya tetap disisakan di kanan supaya teks terbungkus di tempat
       * yang sama. Teks satu baris: ▼ di tengah tegak seperti biasa.
       */}
      {isMultiline && lines ? (
        <View style={[styles.mark, { left: textAt.x + lines.right + t.space.xs, top: textAt.y, height: lines.firstLineHeight }]}>
          <Icon name={markName} size={markSize} color={colors.primary} />
        </View>
      ) : (
        <Icon name={markName} size={markSize} color={colors.primary} />
      )}
    </Pressable>
  );
}

const LINE_HEIGHT = 40;
const TOUCH_EXTRA = { top: (size.touchMin - LINE_HEIGHT) / 2, bottom: (size.touchMin - LINE_HEIGHT) / 2 };

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', minHeight: LINE_HEIGHT },
  // Kotak setinggi baris pertama teks; ikon di dalamnya di tengah tegak (berapa pun besar ikon setelah diperbesar sistem)
  firstLine: { alignSelf: 'flex-start', justifyContent: 'center' },
  // ▼ setelah baris terpanjang, di kotak setinggi baris pertama
  mark: { position: 'absolute', justifyContent: 'center' },
  shrink: { flexShrink: 1 },
});
