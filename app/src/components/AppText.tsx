import { Children, type ReactNode } from 'react';
import { Platform, StyleSheet, Text, type TextProps, type TextStyle } from 'react-native';

import { useAppTheme } from '@/theme/ThemeContext';
import { colors, fonts, lineRatio, numeric, type ColorToken } from '@/theme/tokens';

export type TextVariant = 'title' | 'section' | 'body' | 'bodyStrong' | 'caption' | 'amount' | 'keypad' | 'button';

export interface AppTextProps extends TextProps {
  variant?: TextVariant;
  color?: ColorToken;
  /** Angka uang/jumlah: sama lebar (tabular-nums). */
  num?: boolean;
  /** Batas pembesaran seperti angka keypad/nominal (maks. 1,3×), mis. angka di kolom jumlah. Default: amount & keypad. */
  capped?: boolean;
  /**
   * Nominal uang yang berdiri sendiri (harga di kartu, jumlah di baris daftar): "Rp" lebih kecil dari angkanya dan berjarak
   * tipis (lihat `RupiahSmall`). Default: variant `amount`. Jangan untuk kalimat ("Keuntungannya Rp5.000 masuk …").
   */
  rupiah?: boolean;
}

// "Rp" yang langsung diikuti angka atau ± (mis. "Rp57.500", "-Rp2.000", "±Rp1.250"); tanda minus tetap seukuran angka
const THIN_SPACE = String.fromCharCode(0x2009);
const RUPIAH_PREFIX = /(Rp)(?=[\d±])/;

/**
 * "Rp" di nominal dibuat lebih kecil dari angkanya (±70%, tidak lebih kecil dari teks keterangan) dan diberi jarak tipis,
 * supaya angkanya lebih cepat terbaca (pemilik 28/11/2026, Log Q-389). Teksnya tetap "Rp57.500" tanpa spasi (tulisan baku
 * KBBI/EYD, sama dengan nota, pesan WhatsApp, dan pembaca layar); jaraknya hanya tampilan:
 * - Android: teks di dalam teks (nested Text) tidak bisa diberi margin, jadi jaraknya spasi tipis (U+2009) di dalam "Rp" kecil;
 * - web: margin, supaya teks halaman tetap "Rp57.500" (skrip uji membaca teks halaman).
 */
function withSmallRupiah(children: ReactNode, rpSize: number): ReactNode {
  return Children.map(children, (child) => {
    if (typeof child !== 'string' || !RUPIAH_PREFIX.test(child)) return child;
    return child.split(RUPIAH_PREFIX).map((part, i) =>
      part === 'Rp' ? (
        <Text key={i} style={{ fontSize: rpSize, ...(Platform.OS === 'web' ? { marginRight: Math.round(rpSize * 0.15) } : null) }}>
          {Platform.OS === 'web' ? 'Rp' : 'Rp' + THIN_SPACE}
        </Text>
      ) : (
        part
      ),
    );
  });
}

/** Huruf, ukuran (token `text`), dan jarak baris (`lineRatio`) tiap gaya teks, Log 2.3; angka uang/keypad sama lebar. */
const VARIANTS: Record<TextVariant, { family: keyof typeof fonts; size: 'title' | 'section' | 'body' | 'caption' | 'amount' | 'keypad' | 'button'; ratio: keyof typeof lineRatio; isNumeric?: boolean }> = {
  title: { family: 'displayBold', size: 'title', ratio: 'title' },
  section: { family: 'displayBold', size: 'section', ratio: 'section' },
  body: { family: 'body', size: 'body', ratio: 'body' },
  bodyStrong: { family: 'bodyBold', size: 'body', ratio: 'body' },
  caption: { family: 'body', size: 'caption', ratio: 'caption' },
  amount: { family: 'bodyBold', size: 'amount', ratio: 'amount', isNumeric: true },
  keypad: { family: 'body', size: 'keypad', ratio: 'keypad', isNumeric: true },
  button: { family: 'bodySemiBold', size: 'button', ratio: 'button' },
};

/** Teks dengan token tipografi Log 2.3. Ukuran mengikuti mode Klasik/Modern dan Ukuran huruf (Q-18). */
export function AppText({ variant = 'body', color, num, capped, rupiah, style, children, maxFontSizeMultiplier, ...rest }: AppTextProps) {
  const { t, fontLimit } = useAppTheme();

  // Hanya gaya variant yang dipakai yang dibuat (audit 28/11/2026, Log Q-395: dulu 8 gaya dibuat setiap teks digambar)
  const { family, size, ratio, isNumeric } = VARIANTS[variant];
  const fontSize = t.text[size];
  // Jarak baris dari token (lineRatio): untuk teks yang bisa terbungkus selalu di atas tinggi asli font, supaya baris
  // terakhir tidak terpotong di Android
  const variantStyle: TextStyle = { fontFamily: fonts[family], fontSize, lineHeight: Math.round(fontSize * lineRatio[ratio]), ...(isNumeric ? numeric : null) };

  const defaultColor: ColorToken = variant === 'caption' ? 'onSurfaceVariant' : 'onSurface';
  const fixedScale = capped ?? (variant === 'amount' || variant === 'keypad');
  const scaleLimit = maxFontSizeMultiplier ?? (fixedScale ? fontLimit.fixed : fontLimit.text);

  const isRupiah = rupiah ?? variant === 'amount';
  // Ukuran "Rp": ±70% ukuran angka (ukuran dari `style` bila diganti), paling kecil seukuran teks keterangan
  const rpSize = isRupiah ? Math.max(t.text.caption, Math.round(((StyleSheet.flatten(style)?.fontSize as number | undefined) ?? fontSize) * 0.7)) : 0;

  return (
    <Text
      maxFontSizeMultiplier={scaleLimit}
      // Teks ukuran Normal (keypad, header, tombol yang dikecilkan): skala huruf HP dimatikan, bukan hanya dibatasi 1. React
      // Native Android menerapkan batas itu pada fontSize saja; lineHeight tetap dikali skala huruf HP, sehingga tulisan 2
      // baris renggang di huruf 1,3 (TextAttributeProps.kt; temuan uji 07/12/2026, Log Q-514)
      allowFontScaling={scaleLimit !== 1}
      style={[variantStyle, { color: colors[color ?? defaultColor] }, num && numeric, style]}
      {...rest}
    >
      {isRupiah ? withSmallRupiah(children, rpSize) : children}
    </Text>
  );
}
