import { useEffect, type RefObject } from 'react';

import { IS_MEASURING } from './ukur';

/**
 * Bagian dalam FlatList yang dibaca pencatat (bukan API resmi; hanya untuk build pengukur). `_listRef` = VirtualizedList,
 * `state.cellsAroundViewport` = rentang baris yang sedang digambar, `_scrollMetrics` = posisi & kecepatan gulir.
 */
interface ListInternals {
  _listRef?: {
    state?: { cellsAroundViewport?: { first: number; last: number } };
    _scrollMetrics?: { offset: number; velocity: number; visibleLength: number };
  };
}

/**
 * Pencatat rentang baris FlatList (Log Q-445: Catat Transaksi Klasik membuat ±120 kartu sekaligus saat digulir sangat cepat,
 * padahal aturan FlatList hanya membuat baris yang terlihat + beberapa). Aktif hanya di build pengukur (`EXPO_PUBLIC_UKUR=1`):
 * setiap 100 ms, bila rentang baris yang digambar berubah, ditulis ke log HP `[ukur] daftar …` (baris pertama–terakhir,
 * banyaknya, posisi gulir, kecepatan, tinggi layar daftar). Lonjakan banyak baris + posisi gulir saat itu menunjukkan aturan
 * mana yang memicunya. Build biasa: tidak memasang apa pun.
 */
export function useListWatch(listRef: RefObject<unknown>): void {
  useEffect(() => {
    if (!IS_MEASURING) return;
    let last = '';
    const timer = setInterval(() => {
      const inner = (listRef.current as ListInternals | null)?._listRef;
      const cells = inner?.state?.cellsAroundViewport;
      const scroll = inner?._scrollMetrics;
      if (!cells || !scroll) return;
      const key = `${cells.first}-${cells.last}`;
      if (key === last) return;
      last = key;
      console.log(`[ukur] daftar ${key} (${cells.last - cells.first + 1}) gulir ${Math.round(scroll.offset)} kecepatan ${scroll.velocity.toFixed(2)} layar ${Math.round(scroll.visibleLength)}`);
    }, 100);
    return () => clearInterval(timer);
  }, [listRef]);
}
