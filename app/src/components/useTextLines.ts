import { useState } from 'react';
import type { LayoutChangeEvent, TextLayoutEvent } from 'react-native';

import { sameLines, type TextLines } from './useTextLines.shared';

export type { TextLines } from './useTextLines.shared';

/**
 * Ukur baris teks yang sudah tampil (Android/iOS: `onTextLayout`). Dipakai untuk menaruh tanda tepat setelah baris
 * terpanjang: kotak teks yang turun 2 baris selalu selebar ruangnya, bukan selebar barisnya (Log Q-372). Versi web di
 * useTextLines.web.ts (web tidak punya onTextLayout). Pasang `textProps` di AppText; `onLayout` dari pemanggil diteruskan.
 */
export function useTextLines(onLayout?: (event: LayoutChangeEvent) => void) {
  const [lines, setLines] = useState<TextLines | null>(null);
  const textProps = {
    onLayout,
    onTextLayout: (event: TextLayoutEvent) => {
      const measured = event.nativeEvent.lines;
      if (!measured.length) return;
      const next = {
        count: measured.length,
        right: Math.ceil(Math.max(...measured.map((line) => line.x + line.width))),
        firstLineHeight: Math.round(measured[0].height),
      };
      // Tidak menggambar ulang bila hasil ukurnya sama
      setLines((prev) => (sameLines(prev, next) ? prev : next));
    },
  };
  return { lines, textProps };
}
