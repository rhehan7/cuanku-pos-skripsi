import { useState } from 'react';
import { Platform, type TextLayoutEvent } from 'react-native';

import { useAppTheme } from '@/theme/ThemeContext';
import { lineRatio, modeTokens } from '@/theme/tokens';
import { AppText, type AppTextProps } from './AppText';
import { hasBrokenWord } from './textLines';

/**
 * Tulisan tombol yang kembali ke ukuran huruf Normal bila, dengan Ukuran huruf aplikasi / huruf HP yang diperbesar,
 * tulisannya terpatah di tengah kata atau lebih dari 2 baris (pemilik 05/12/2026, Log Q-486: "terapkan ukuran normal juga
 * termasuk untuk tombol-tombol yang terpotong"). Tombol yang muat tetap ikut membesar. Langkahnya: digambar dengan ukuran
 * biasa → onTextLayout membaca baris-barisnya → bila terpatah, digambar ulang sekali dengan ukuran Normal. Hanya
 * Android/iOS: web tidak punya onTextLayout (di web ukuran huruf HP juga tidak berlaku).
 */
export function ButtonLabel({ children, style, variant = 'button', fallback, ...rest }: AppTextProps & {
  children: string;
  variant?: 'button' | 'caption';
  /**
   * Label pendek bila label utama tetap terpatah / lebih dari 2 baris di ukuran Normal (mis. "Simpan" untuk "Simpan
   * Pembayaran" di tengah baris keypad yang sempit, pemilik 06/12/2026, Log Q-503: dua baris boleh, kalau tidak muat
   * biarkan pendek).
   */
  fallback?: string;
}) {
  const { mode } = useAppTheme();
  // Disimpan bersama tulisannya: bila label berganti (mis. "Simpan" → "Menyimpan…"), ukurannya dinilai ulang
  const [normalLabel, setNormalLabel] = useState<string | null>(null);
  const [fallbackFor, setFallbackFor] = useState<string | null>(null);
  const isNormal = normalLabel === children;
  const isFallback = fallback !== undefined && fallbackFor === children;
  const normalSize = modeTokens[mode].text[variant];
  /*
   * Lebar tulisan 2 baris dipaskan ke baris terlebarnya (pemilik 06/12/2026, Log Q-512: ikon ✓ "terlalu jauh" dari
   * "Simpan / Pembayaran"). Android memberi tulisan yang terbungkus selebar seluruh ruang yang ada, jadi tulisan di tengah
   * kotak lebar dan ikon di sebelahnya tampak jauh. Lebar disimpan bersama tulisan + ukurannya, supaya dihitung ulang bila
   * salah satunya berganti; +1 dp cadangan pembulatan supaya tidak terbungkus ulang menjadi 3 baris
   */
  const shownLabel = isFallback ? fallback : children;
  const fitKey = `${shownLabel}|${isNormal}`;
  const [fitWidth, setFitWidth] = useState<{ key: string; width: number } | null>(null);
  const onTextLayout = (event: TextLayoutEvent) => {
    const lines = event.nativeEvent.lines;
    if (!isFallback && (lines.length > 2 || hasBrokenWord(lines, children))) {
      // Urutannya: dulu ukuran Normal; bila di ukuran Normal masih tidak muat, baru label pendek
      if (!isNormal) setNormalLabel(children);
      else if (fallback !== undefined) setFallbackFor(children);
      return;
    }
    if (lines.length >= 2 && fitWidth?.key !== fitKey) {
      setFitWidth({ key: fitKey, width: Math.ceil(Math.max(...lines.map((line) => line.width))) + 1 });
    }
  };
  return (
    <AppText
      variant={variant}
      {...rest}
      // Ukuran Normal: ukuran token tanpa Ukuran huruf aplikasi, dan tidak diperbesar huruf HP
      {...(isNormal && { maxFontSizeMultiplier: 1 })}
      style={[
        style,
        isNormal && { fontSize: normalSize, lineHeight: Math.round(normalSize * lineRatio[variant]) },
        fitWidth?.key === fitKey && { width: fitWidth.width },
      ]}
      onTextLayout={Platform.OS === 'web' ? undefined : onTextLayout}
    >
      {shownLabel}
    </AppText>
  );
}
