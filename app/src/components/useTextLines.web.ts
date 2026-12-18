import { useRef, useState } from 'react';
import type { LayoutChangeEvent } from 'react-native';

import { sameLines, type TextLines } from './useTextLines.shared';

export type { TextLines } from './useTextLines.shared';

/**
 * Versi web (pratinjau browser) dari useTextLines.ts: react-native-web tidak punya `onTextLayout`, jadi baris teks diukur
 * dari elemen teksnya sendiri (Range.getClientRects: satu kotak per potongan baris) setiap kali tata letaknya berubah.
 */
export function useTextLines(onLayout?: (event: LayoutChangeEvent) => void) {
  const [lines, setLines] = useState<TextLines | null>(null);
  // Di web, Text menjadi elemen HTML biasa
  const ref = useRef<HTMLElement | null>(null);
  const textProps = {
    ref: ref as never,
    onLayout: (event: LayoutChangeEvent) => {
      onLayout?.(event);
      const element = ref.current;
      if (!element) return;
      const range = document.createRange();
      range.selectNodeContents(element);
      const rects = [...range.getClientRects()].filter((rect) => rect.width > 0);
      if (!rects.length) return;
      const box = element.getBoundingClientRect();
      const next = {
        count: new Set(rects.map((rect) => Math.round(rect.top))).size,
        right: Math.ceil(Math.max(...rects.map((rect) => rect.right)) - box.left),
        // Tinggi satu baris = jarak baris teks (lineHeight); cadangan: tinggi potongan baris pertama
        firstLineHeight: Math.round(parseFloat(getComputedStyle(element).lineHeight) || rects[0].height),
      };
      setLines((prev) => (sameLines(prev, next) ? prev : next));
    },
  };
  return { lines, textProps };
}
