import { useAppTheme } from '@/theme/ThemeContext';
import { fontScaleFactor, size } from '@/theme/tokens';
import { useContentWidth } from './layout';

interface GridOptions {
  /** Lebar minimum tiap item (dp, ukuran huruf Normal). */
  minItemWidth?: number;
  /**
   * Jumlah item tetap (mis. tile Dashboard): kolom boleh dikurangi satu supaya baris terakhir
   * tidak berisi satu item sendirian (4 tile: 2 × 2, bukan 3 + 1).
   */
  count?: number;
  /**
   * Lebar minimum ikut Ukuran huruf (Q-18): item berisi harga/nama panjang (kartu produk) jadi lebih
   * sedikit kolom saat huruf diperbesar, supaya harga tidak dipatah di tengah.
   */
  scaleWithText?: boolean;
}

/**
 * Kolom grid dihitung dari lebar isi halaman (tanpa lebar tetap): 2 kolom di 360 dp,
 * bertambah di layar lebar (maksimum `size.contentMax`, jadi 3 kolom di tablet). Mengembalikan lebar tiap item.
 */
export function useGrid(gap: number, { minItemWidth = 150, count, scaleWithText }: GridOptions = {}) {
  const { fontScale } = useAppTheme();
  const inner = useContentWidth() - size.screenGutter * 2;
  const min = scaleWithText ? minItemWidth * fontScaleFactor[fontScale] : minItemWidth;
  const fit = Math.max(1, Math.floor((inner + gap) / (min + gap)));
  const columns = count && fit > 2 && count > fit && emptySlots(count, fit) > emptySlots(count, fit - 1) ? fit - 1 : fit;
  const itemWidth = Math.floor((inner - gap * (columns - 1)) / columns);
  return { columns, itemWidth };
}

const emptySlots = (count: number, columns: number) => (columns - (count % columns)) % columns;
