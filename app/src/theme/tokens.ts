/**
 * Token desain Cuanku PoS — sumber: docs/Log_Desain_Cuanku_PoS.md bagian 2.
 * Nama token sama dengan Log Desain (camelCase). Tema terang saja; tema gelap
 * menyusul (nilainya sudah ada di Log bagian 2.2).
 */
import { PixelRatio } from 'react-native';


export const colors = {
  // 2.2.1 Peran inti Material 3
  primary: '#006874',
  onPrimary: '#FFFFFF',
  primaryContainer: '#9EEFFD',
  onPrimaryContainer: '#004F58',
  secondary: '#4A6267',
  onSecondary: '#FFFFFF',
  secondaryContainer: '#CDE7EC',
  onSecondaryContainer: '#334B4F',
  tertiary: '#855317',
  onTertiary: '#FFFFFF',
  tertiaryContainer: '#FFDCBD',
  onTertiaryContainer: '#693C00',
  background: '#F5FAFB',
  onBackground: '#171D1E',
  surface: '#F5FAFB',
  surfaceContainerLowest: '#FFFFFF',
  surfaceContainerLow: '#EFF5F6',
  surfaceContainer: '#E9EFF0',
  surfaceContainerHigh: '#E3E9EA',
  surfaceContainerHighest: '#DEE3E5',
  onSurface: '#171D1E',
  onSurfaceVariant: '#3F484A',
  outline: '#6F797A',
  outlineVariant: '#BFC8CA',
  inverseSurface: '#2B3133',
  inverseOnSurface: '#ECF2F3',
  inversePrimary: '#82D3E0',
  scrim: '#000000',

  // 2.2.2 Error / bahaya (override)
  error: '#B3123D',
  onError: '#FFFFFF',
  errorContainer: '#FFD9DE',
  onErrorContainer: '#8A0A2E',

  // 2.2.3 Token khusus Cuanku
  success: '#146C2E',
  successContainer: '#D6F5DD',
  onSuccessContainer: '#0B4A1E',
  warning: '#6B4E00',
  warningContainer: '#FFEFC2',
  onWarningContainer: '#6B4E00',
  brandAccent: '#3EC1D3',
  surfaceAccent: '#F6F7D7',
  // Latar hijau sangat muda tombol aksi utama baris di Klasik, mis. [Ubah] Keranjang (pemilik 08/11/2026, Log Q-114 b);
  // tulisan `primary` di atasnya kontras ±6:1
  primarySoft: '#E3F4F6',
  // 2.2.4 Sisi bawah tombol timbul mode Klasik (claymorphism, 28/10/2026): warna "tebal" tombol
  depthNeutral: '#97A3A5',
  depthPrimary: '#004F58',
  depthDanger: '#7E0B2B',
  // Sisi bawah tombol timbul berlatar kuning peringatan (mis. [Lihat] stok menipis, Log Q-166): kuning tua, bukan abu-abu,
  // supaya menyatu dengan latar kuningnya
  depthWarning: '#C9A440',
} as const;

export type ColorToken = keyof typeof colors;

/** Nama keluarga font = nama konstanta dari @expo-google-fonts (lihat src/app/_layout.tsx). */
export const fonts = {
  displaySemiBold: 'PlusJakartaSans_600SemiBold',
  displayBold: 'PlusJakartaSans_700Bold',
  body: 'AtkinsonHyperlegibleNext_400Regular',
  bodySemiBold: 'AtkinsonHyperlegibleNext_600SemiBold',
  bodyBold: 'AtkinsonHyperlegibleNext_700Bold',
} as const;

/**
 * Jarak baris tiap gaya teks (× ukuran huruf), Log 2.3. Aturan (bug HP pemilik 31/10/2026): teks yang bisa turun ke
 * 2 baris atau lebih wajib berjarak baris **lebih besar** dari tinggi asli fontnya. Di Android, bagian bawah huruf di
 * baris terakhir yang melewati kotak barisnya dipotong ("g" di "Simpan Kategori" terpotong saat tombol 1,3 = Atkinson
 * 1,3); browser tidak memotongnya, jadi tidak terlihat di pratinjau web. Dijaga oleh tokens.test.ts.
 * `amount` dan `keypad` dikecualikan: isinya angka/nominal satu kata yang tidak pernah terbungkus. `tile`: label tile menu
 * Dashboard (lebih rapat dari `body`, bisa 2 baris).
 */
export const lineRatio = { title: 1.35, section: 1.35, body: 1.4, caption: 1.4, amount: 1.2, keypad: 1.2, button: 1.4, tile: 1.35 } as const;

/** State layer (efek ditekan / nonaktif). */
export const state = {
  pressed: 0.12,
  pressedKlasik: 0.2,
  disabledContent: 0.38,
  disabledContainer: 0.12,
  /** Lapisan gelap di belakang dialog/sheet: `scrim` 50% (K-05, brief §8). */
  scrim: 0.5,
  /** Tautan teks Modern saat ditekan: ikon + tulisan memudar, tanpa latar (pemilik 03/11/2026, Log Q-83). */
  linkPressed: 0.5,
} as const;

/** Ukuran yang sama di kedua mode (Log 2.4). */
export const size = {
  touchMin: 48,
  buttonPrimary: 56,
  field: 56,
  keypadKey: 56,
  listItemMin: 72,
  screenGutter: 16,
  /** Lebar maksimum isi halaman di tablet (Log 2.4, Log 5 "Responsif"). */
  contentMax: 600,
  /**
   * Tebal garis pemisah & garis tepi tipis: 1 dp dibulatkan ke piksel utuh layar (Log Q-441). Di HP 440 dpi (Redmi 9T)
   * 1 dp = 2,75 piksel; tebal pecahan digambar berbeda-beda menurut letaknya (terukur 2, 3, dan 4 piksel di daftar yang
   * sama), jadi garis tampak ada yang tebal dan tipis. Dibulatkan = di HP itu selalu tepat 3 piksel.
   */
  line: PixelRatio.roundToNearestPixel(1),
} as const;

export type UiMode = 'klasik' | 'modern';

/** Token yang berbeda antarmode (Log 2.3–2.4). */
export interface ModeTokens {
  screenBackground: string;
  /**
   * Latar halaman daftar berpita tanggal / berkartu putih (Riwayat Transaksi, Daftar Pembayaran, rincian Laporan, Pesanan,
   * Hutang Pelanggan, Laporan, nota): latar A kedua mode supaya kartu putih menonjol (pemilik 18/11/2026, Log Q-273 e).
   */
  listBackground: string;
  /**
   * Kelompok daftar (pita tanggal + baris di bawahnya, Modern): sudut lebih tumpul dan isian kiri-kanan lebih kecil dari
   * kartu biasa supaya teks tidak terlalu menjorok di HP kecil (pemilik 19/11/2026, Log Q-296).
   */
  group: { radius: number; pad: number };
  text: {
    title: number;
    section: number;
    body: number;
    caption: number;
    amount: number;
    keypad: number;
    button: number;
  };
  space: { xs: number; sm: number; md: number; lg: number; xl: number };
  /**
   * Isian atas & bawah panel tombol yang menempel di bawah halaman berdaftar (Rencana, Sedang Belanja, Riwayat Belanja,
   * Mulai Belanja, Stok Menipis): 12 dp kedua mode (pemilik 18/11/2026, Log Q-267 e; sebelumnya Modern 16 dp).
   */
  panelPad: number;
  radius: { button: number; field: number; card: number; tile: number; dialog: number; badge: number };
  border: { button: number; field: number; fieldFocus: number; card: number };
  /** Android elevation; 0 = memakai garis tepi (Klasik). */
  elevation: { card: number; button: number; tile: number };
  tileMin: number;
  pressedOpacity: number;
}

export const modeTokens: Record<UiMode, ModeTokens> = {
  klasik: {
    // Latar D (surfaceContainerLow), kedua mode: kartu putih lebih menonjol (pemilik 19/11/2026, Log Q-270; sebelumnya putih)
    screenBackground: colors.surfaceContainerLow,
    listBackground: colors.surfaceContainer,
    group: { radius: 8, pad: 12 },
    text: { title: 24, section: 20, body: 18, caption: 16, amount: 32, keypad: 28, button: 18 },
    space: { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 },
    panelPad: 12,
    radius: { button: 8, field: 8, card: 8, tile: 8, dialog: 12, badge: 4 },
    border: { button: 2, field: 2, fieldFocus: 3, card: 1 },
    elevation: { card: 0, button: 0, tile: 0 },
    tileMin: 120,
    pressedOpacity: state.pressedKlasik,
  },
  modern: {
    // Latar D (surfaceContainerLow), kedua mode (pemilik 19/11/2026, Log Q-270; sebelumnya background #F5FAFB)
    screenBackground: colors.surfaceContainerLow,
    listBackground: colors.surfaceContainer,
    group: { radius: 12, pad: 12 },
    text: { title: 22, section: 18, body: 16, caption: 14, amount: 28, keypad: 26, button: 16 },
    space: { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 },
    panelPad: 12,
    radius: { button: 16, field: 12, card: 20, tile: 20, dialog: 28, badge: 999 },
    border: { button: 1.5, field: 1, fieldFocus: 2, card: 0 },
    elevation: { card: 1, button: 1, tile: 1 },
    tileMin: 112,
    pressedOpacity: state.pressed,
  },
};

/**
 * Batas layar pendek (tinggi jendela, dp), mis. HP 360×640: di bawahnya jarak antarkomponen lebih rapat (`compactSpace`),
 * keypad diringkas, header 48 dp. Redmi 9T (851 dp) tidak termasuk.
 */
export const SHORT_SCREEN_HEIGHT = 720;

/**
 * Jarak antarkomponen di layar pendek (pemilik 06/12/2026, Log Q-499: "untuk hp layar kecil sepertinya jarak antar komponen
 * itu perlu dibuat lebih 'compact'/'rapat' … supaya komponen-komponen penting dapat terlihat di layar"): md, lg, xl turun
 * satu tingkat; xs dan sm tetap (jarak terkecil, mis. antara label dan kolomnya). Bantalan samping halaman tetap 16 dp.
 */
export const compactSpace: Record<UiMode, ModeTokens['space']> = {
  klasik: { xs: 4, sm: 8, md: 8, lg: 12, xl: 16 },
  modern: { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 },
};

/** Angka uang & jumlah selalu sama lebar (font.numeric = body + tabular-nums). */
export const numeric = { fontVariant: ['tabular-nums'] as const };

/** Batas pembesaran font sistem untuk angka keypad & total di panel fixed (brief 1.4). */
export const maxFontScaleFixed = 1.3;

/** Batas pembesaran total teks biasa: ukuran huruf aplikasi × ukuran huruf sistem Android (Q-18). */
export const maxFontScaleTotal = 2;

/** Pengaturan Toko → Tampilan → Ukuran huruf (Q-18, spesifikasi D): pengali ukuran teks, per HP. */
export type FontScale = 'normal' | 'besar' | 'sangat-besar';
export const fontScaleFactor: Record<FontScale, number> = { normal: 1, besar: 1.15, 'sangat-besar': 1.3 };

/** Token teks setelah dikali ukuran huruf aplikasi (dibulatkan ke dp utuh). */
export function scaleText(text: ModeTokens['text'], factor: number): ModeTokens['text'] {
  const out = { ...text };
  for (const key of Object.keys(out) as (keyof ModeTokens['text'])[]) out[key] = Math.round(text[key] * factor);
  return out;
}
