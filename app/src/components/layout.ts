import { Platform, useWindowDimensions, type TextStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppTheme } from '@/theme/ThemeContext';
import { colors, size, SHORT_SCREEN_HEIGHT, type ModeTokens, type UiMode } from '@/theme/tokens';

/**
 * Batas layar pendek (dp, tinggi jendela): mis. HP 360×640. Di bawahnya keypad, header, kolom cari, dan tombol Scan dibuat
 * lebih ringkas supaya isi halaman tetap terlihat (pemilik 04–05/12/2026, Log Q-480/Q-481).
 */
export const SHORT_SCREEN = SHORT_SCREEN_HEIGHT;

/** Layar pendek (lihat `SHORT_SCREEN`); ikut berubah bila ukuran jendela berubah. */
export function useIsShortScreen(): boolean {
  return useWindowDimensions().height < SHORT_SCREEN;
}

/**
 * Jarak di atas baris kolom cari dan di bawahnya (sampai isi berikutnya: tab, daftar), semua halaman sama: 16 dp seperti
 * Catat Transaksi (= jarak samping, Q-352/Q-354) di layar biasa; di layar pendek jarak `md` yang rapat (Klasik 8, Modern
 * 12). Pemilik 06/12/2026 (Log Q-499, Q-500): "jarak di atas dan jarak di bawah yang ada di semua kolom cari, di hp layar
 * normal, itu perlu disamakan … seperti kolom cari di 'catat transaksi'". Keterangan jumlah yang menempel di bawah kolom
 * cari (Kelola Kategori, Kelola Pelanggan) tetap 4 dp (Q-495).
 */
export function useSearchRowSpace(): number {
  const compact = useAppTheme().t.space.md;
  return useIsShortScreen() ? compact : size.screenGutter;
}

/**
 * Jarak kolom cari (dan baris saringan / keterangan periode di bawahnya) ke daftarnya: setengah jarak di atasnya, supaya kolom
 * cari terbaca satu kelompok dengan daftar yang dicarinya (pemilik 07/12/2026, Log Q-522). Untuk daftar baris: Riwayat
 * Transaksi, Hutang, Loyalitas. Catat Transaksi dan Kelola Produk tetap sama atas-bawah (permintaan pemilik, Q-354, Q-499):
 * isinya kartu produk yang berjarak lega.
 */
export function useSearchListSpace(): number {
  return useSearchRowSpace() / 2;
}

/**
 * Batas tinggi efektif (dp ÷ pembesaran huruf) di bawahnya isi halaman ber-keypad tidak muat bersama bilah tombol bawah:
 * mis. 360×640 dengan huruf HP 1,15 atau 1,3 (pemilik 05/12/2026, Log Q-483). Tinggi 640 dengan huruf normal (640) dan
 * Redmi 9T 851 dp dengan huruf 1,3 (±654) tidak termasuk.
 */
const CRAMPED_HEIGHT = 600;

/**
 * Layar sesak: tinggi layar dibagi pembesaran huruf (huruf HP × Ukuran huruf aplikasi) di bawah `CRAMPED_HEIGHT`. Aturan
 * pasti dari ukuran, bukan pengukuran isi.
 */
export function useIsCrampedScreen(appFontFactor: number): boolean {
  const { height, fontScale } = useWindowDimensions();
  return height / (fontScale * appFontFactor) < CRAMPED_HEIGHT;
}

/**
 * Isi halaman yang bisa digulir: selebar layar di HP, di tablet dibatasi `size.contentMax`
 * dan berada di tengah (kolom isian, tombol, dan keypad tidak melebar penuh).
 */
export const contentStyle = { width: '100%', maxWidth: size.contentMax, alignSelf: 'center' } as const;

/**
 * Kolom teks di pratinjau web: tanpa garis fokus bawaan browser (kotak yang menempel di teks). Fokus sudah ditandai
 * garis kolom yang menebal. Di Android tidak ada garis ini, jadi gaya kosong.
 */
/**
 * Jarak isi tab di bawah bilah tab Rencana Belanja (Rencana, Sedang Belanja, Riwayat). Klasik: bilah sudah punya ruang
 * setengah lingkaran centang di bawahnya (9 dp), jadi cukup 4 dp (Log Q-261). Modern tanpa centang (Log Q-269): 12 dp.
 */
export const underTabBar = (mode: UiMode, space: ModeTokens['space']) => (mode === 'klasik' ? space.xs : space.md - space.xs);

/**
 * Tautan teks Modern yang dirapatkan ke isi di atas & bawahnya (Log Q-316, Q-425): tinggi sentuhnya tetap 48 dp, hanya jarak
 * tampaknya yang dikurangi `top` / `bottom` dp. Klasik = tombol berbingkai setinggi tombol, tidak dirapatkan (null). Dipasang
 * di View pembungkus tautan.
 */
export const tightLinkStyle = (mode: UiMode, top: number, bottom = top) => (mode === 'klasik' ? null : { marginTop: -top, marginBottom: -bottom });

export const noFocusRing = (Platform.OS === 'web' ? { outlineStyle: 'none' } : {}) as TextStyle;

/**
 * Kotak informasi (hanya dibaca: data produk di Rencana, angka pelanggan, kartu "tidak didapat"), pemilik 12/11/2026:
 * latar abu-abu paling muda + garis tepi tipis. Latar `surfaceContainer` sebelumnya terlalu pekat di latar putih Klasik;
 * garis tepi menjaga batas kotak tetap jelas walau latarnya hampir sama dengan latar halaman (Modern).
 */
export const infoBoxStyle = { backgroundColor: colors.surfaceContainerLow, borderWidth: size.line, borderColor: colors.outlineVariant } as const;

/**
 * Jarak bawah isi yang digulir sampai dasar layar: tinggi bilah navigasi HP + jarak lega `extra` (bawaan 48). Aplikasi build
 * digambar sampai di bawah bilah navigasi (edge-to-edge), jadi jarak tetap 48 saja berakhir tepat di garis bilah tiga-tombol
 * (±48 dp): isi terakhir mepet / tertimbun (temuan pemilik 27/11/2026 di build, Log Q-383; Expo Go tidak menunjukkannya karena
 * bilahnya terpisah). Halaman dengan bilah bawah tetap (tombol menempel) tidak memakai ini: bilah itu sendiri yang memberi jarak.
 */
export function useScrollEndSpace(extra = 48) {
  return useSafeAreaInsets().bottom + extra;
}

/** Lebar isi halaman (maksimum `size.contentMax`), dasar hitungan kolom grid. */
export function useContentWidth() {
  return Math.min(useWindowDimensions().width, size.contentMax);
}

/**
 * Jarak tepi untuk panel yang latarnya selebar layar (keypad, baris tombol bawah):
 * 16 di HP; di tablet bertambah supaya isinya sejajar dengan isi halaman.
 */
export function useGutter() {
  const { width } = useWindowDimensions();
  return Math.max(size.screenGutter, (width - size.contentMax) / 2 + size.screenGutter);
}
