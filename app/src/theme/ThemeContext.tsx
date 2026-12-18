import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { useWindowDimensions } from 'react-native';

import { getPref, setPref } from '@/db/prefs';
import {
  compactSpace,
  fontScaleFactor,
  maxFontScaleFixed,
  maxFontScaleTotal,
  modeTokens,
  scaleText,
  SHORT_SCREEN_HEIGHT,
  type FontScale,
  type ModeTokens,
  type UiMode,
} from './tokens';

interface AppTheme {
  mode: UiMode;
  setMode: (mode: UiMode) => void;
  /** Token mode aktif (ukuran teks, jarak, sudut, garis, elevation). Ukuran teks sudah dikali `fontScale`. */
  t: ModeTokens;
  /** Ukuran huruf aplikasi (Q-18), disimpan di HP ini. */
  fontScale: FontScale;
  setFontScale: (scale: FontScale) => void;
  /**
   * Baca ulang mode tampilan & ukuran huruf dari penyimpanan TANPA menulis apa pun (sesudah restore cadangan mengganti
   * pengaturannya, Fitur 6; menulis di sini akan menambah pengaturan yang tidak ada di cadangan, Log Q-344).
   */
  /** Baca ulang mode & ukuran huruf dari penyimpanan (sesudah memulihkan cadangan); hasilnya = mode yang baru terbaca. */
  reloadFromStorage: () => UiMode;
  /**
   * Batas pembesaran dari ukuran huruf sistem Android (`maxFontSizeMultiplier`), sudah memperhitungkan
   * ukuran huruf aplikasi: total teks biasa maks. 2×, angka keypad & nominal maks. 1,3×.
   */
  fontLimit: { text: number; fixed: number };
  /** Pratinjau warna latar halaman (Log Q-269), dipilih di daftar Pratinjau; 'sekarang' = token bawaan mode. */
  previewBackground: PreviewBackground;
  setPreviewBackground: (choice: PreviewBackground) => void;
}

/**
 * Pilihan warna latar halaman yang sedang dibandingkan pemilik (17/11/2026, Log Q-269): latar sekarang terlalu dekat dengan
 * warna kartu (putih), jadi kartu kurang menonjol. Hanya pratinjau: setelah dipilih, nilainya pindah ke token
 * `screenBackground` (tokens.ts) dan pilihan ini dihapus. Warna dari palet Material Theme Builder aplikasi (tosca #006874).
 */
export const PREVIEW_BACKGROUNDS = {
  sekarang: null,
  // A: surfaceContainer, abu kehijauan sedikit lebih tua dari sekarang
  a: '#E9EFF0',
  // B: surfaceContainerHighest, abu kehijauan yang jelas berbeda dari kartu putih
  b: '#DEE3E5',
  // C: tosca sangat muda (rona warna utama aplikasi)
  c: '#DCEFF1',
} as const;
export type PreviewBackground = keyof typeof PREVIEW_BACKGROUNDS;
const PREVIEW_BG_KEY = 'pratinjau.latar';
const readPreviewBackground = (): PreviewBackground => {
  const stored = getPref(PREVIEW_BG_KEY);
  // 'd' (dipilih 19/11/2026) sudah menjadi latar bawaan, jadi pilihan lama itu dibaca sebagai 'sekarang'
  return stored === 'a' || stored === 'b' || stored === 'c' ? stored : 'sekarang';
};

const FONT_SCALE_KEY = 'setting.ukuran-huruf';

function readFontScale(): FontScale {
  const stored = getPref(FONT_SCALE_KEY);
  return stored === 'besar' || stored === 'sangat-besar' ? stored : 'normal';
}

const MODE_KEY = 'setting.tampilan';

const readMode = (): UiMode => (getPref(MODE_KEY) === 'modern' ? 'modern' : 'klasik');

const ThemeContext = createContext<AppTheme | null>(null);

export function AppThemeProvider({ children }: { children: ReactNode }) {
  // Klasik = default (spesifikasi B.4). Disimpan di HP: bila Menu Tampilan dimatikan lewat CMS, tampilan terakhir
  // tetap berlaku (Peta CMS)
  const [mode, setModeState] = useState<UiMode>(readMode);
  const [fontScale, setFontScaleState] = useState<FontScale>(readFontScale);
  const [previewBackground, setPreviewBackgroundState] = useState<PreviewBackground>(readPreviewBackground);
  // Layar pendek (mis. HP 360×640): jarak antarkomponen lebih rapat (Log Q-499). Hanya berubah saat melewati batas, jadi
  // tema tidak dibuat ulang setiap ukuran jendela berubah sedikit
  const isShortScreen = useWindowDimensions().height < SHORT_SCREEN_HEIGHT;
  const value = useMemo(() => {
    const factor = fontScaleFactor[fontScale];
    const base = modeTokens[mode];
    return {
      mode,
      setMode: (uiMode: UiMode) => {
        setPref(MODE_KEY, uiMode);
        setModeState(uiMode);
      },
      t: {
        ...base,
        text: scaleText(base.text, factor),
        space: isShortScreen ? compactSpace[mode] : base.space,
        // Halaman daftar berlatar A (`listBackground`) tidak ikut pratinjau: latar A sudah dipilih pemilik (18/11/2026, Log Q-270)
        screenBackground: PREVIEW_BACKGROUNDS[previewBackground] ?? base.screenBackground,
      },
      fontScale,
      setFontScale: (scale: FontScale) => {
        setPref(FONT_SCALE_KEY, scale);
        setFontScaleState(scale);
      },
      reloadFromStorage: () => {
        const storedMode = readMode();
        setModeState(storedMode);
        setFontScaleState(readFontScale());
        return storedMode;
      },
      // Minimal 1: ukuran huruf aplikasi tidak pernah diperkecil oleh batas ini
      fontLimit: { text: Math.max(1, maxFontScaleTotal / factor), fixed: Math.max(1, maxFontScaleFixed / factor) },
      previewBackground,
      setPreviewBackground: (choice: PreviewBackground) => {
        setPref(PREVIEW_BG_KEY, choice);
        setPreviewBackgroundState(choice);
      },
    };
  }, [mode, fontScale, previewBackground, isShortScreen]);

  // Satu-satunya pembungkus tema: semua komponen membaca mode, ukuran huruf, dan token lewat useAppTheme(). Warna
  // Material Design 3 ada di tokens.ts; pustaka react-native-paper dilepas 01/11/2026 (tidak ada komponennya yang
  // dipakai, Log Q-60) dan bisa dipasang lagi bila kelak dibutuhkan
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

/**
 * Bagian yang tulisannya tetap seukuran huruf Normal walau Ukuran huruf aplikasi atau ukuran huruf HP diperbesar: keypad
 * (usul pemilik 05/12/2026, Log Q-485: "keypad di ukuran normal sebenarnya juga sudah terlihat"). Tanpa ini label tombol
 * keypad ikut membesar ("Tu / tu / p"), keypad makin tinggi, dan kolom yang sedang diisi tertutup. Mode, warna, dan
 * pengaturan lain tetap dari tema luar.
 */
export function NormalTextTheme({ children }: { children: ReactNode }) {
  const outer = useAppTheme();
  const value = useMemo(
    () => ({ ...outer, t: { ...outer.t, text: modeTokens[outer.mode].text }, fontLimit: { text: 1, fixed: 1 } }),
    [outer],
  );
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useAppTheme(): AppTheme {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useAppTheme harus dipakai di dalam AppThemeProvider');
  return ctx;
}
