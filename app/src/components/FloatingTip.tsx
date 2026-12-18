import { useRef, useState, type ComponentRef } from 'react';
import { StyleSheet, View } from 'react-native';

import { HintBubble } from './HintBubble';
import type { KeypadTip } from './KeypadTip';
import { useGutter } from './layout';

/** Posisi wadah tooltip mengambang di layar (koordinat jendela). */
export interface FloatArea {
  x: number;
  y: number;
  width: number;
}

/**
 * Wadah tooltip mengambang: area yang berisi isi halaman + keypad. Posisinya diukur di layar supaya titik yang ditunjuk
 * kolom (koordinat jendela) bisa diubah menjadi posisi di dalam wadah ini.
 */
export function useFloatArea() {
  const ref = useRef<ComponentRef<typeof View>>(null);
  const [area, setArea] = useState<FloatArea | null>(null);
  const onLayout = () =>
    ref.current?.measureInWindow((x, y, width) => setArea((a) => (a && a.x === x && a.y === y && a.width === width ? a : { x, y, width })));
  return { area, areaProps: { ref, collapsable: false, onLayout } };
}

/**
 * Tooltip satuan kg/gram yang mengambang tepat di bawah tombol satuan, panah ke atas (usul pemilik 04/11/2026): menimpa isi
 * di bawahnya dan keypad tanpa menggeser kolom. Dipakai Isi Jumlah (semua ukuran layar) dan form ber-keypad di layar kecil.
 * Diletakkan sebagai anak terakhir wadah `useFloatArea` (wadah memotong bagian yang tergulir ke luar).
 */
export function FloatingTip({ tip, area }: { tip: KeypadTip | null; area: FloatArea | null }) {
  const gutter = useGutter();
  if (!tip?.anchor || !area) return null;
  return (
    <View pointerEvents="box-none" style={[styles.tip, { top: tip.anchor.y - area.y, left: gutter, right: gutter }]}>
      <HintBubble arrowSide="top" arrowRight={area.x + area.width - gutter - tip.anchor.x} onDismiss={tip.onDismiss}>
        {tip.content}
      </HintBubble>
    </View>
  );
}

const styles = StyleSheet.create({
  tip: { position: 'absolute' },
});
