import { fontScaleFactor, lineRatio, modeTokens, scaleText } from './tokens';

/**
 * Tinggi asli satu baris huruf (ascender + descender, tabel `hhea` di file font) dibagi ukuran huruf. Diukur dari file
 * font di node_modules/@expo-google-fonts (31/10/2026): Atkinson Hyperlegible Next 1,30 (semua ketebalan), Plus Jakarta
 * Sans 1,26. Hanya dipakai tes ini (dipindah dari tokens.ts, audit 28/11/2026, Log Q-395).
 */
const fontLineRatio = { display: 1.26, body: 1.3 } as const;

/**
 * Aturan jarak baris (bug HP pemilik 31/10/2026): teks yang bisa terbungkus wajib berjarak baris lebih besar dari tinggi
 * asli fontnya, supaya bagian bawah huruf di baris terakhir tidak dipotong Android. Diperiksa di kedua mode dan semua
 * pilihan Ukuran huruf, setelah pembulatan (jarak baris di AppText dibulatkan ke angka bulat).
 */
const WRAPPING = [
  ['title', 'display'],
  ['section', 'display'],
  ['body', 'body'],
  ['caption', 'body'],
  ['button', 'body'],
  // Label tile menu memakai ukuran body dengan jarak baris tile
  ['tile', 'body'],
] as const;

// Sisa ruang minimum di atas tinggi asli font (dp), supaya pembulatan ukuran di HP tidak membuatnya pas-pasan lagi
const MARGIN = 0.5;

describe('jarak baris teks (lineRatio)', () => {
  for (const mode of ['klasik', 'modern'] as const) {
    for (const [scaleName, factor] of Object.entries(fontScaleFactor)) {
      const text = scaleText(modeTokens[mode].text, factor);
      for (const [variant, font] of WRAPPING) {
        it(`${mode}, huruf ${scaleName}: ${variant} lebih tinggi dari tinggi asli font`, () => {
          const size = text[variant === 'tile' ? 'body' : variant];
          expect(Math.round(size * lineRatio[variant])).toBeGreaterThanOrEqual(size * fontLineRatio[font] + MARGIN);
        });
      }
    }
  }
});
