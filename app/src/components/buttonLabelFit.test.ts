import { fitButtonLabel } from './buttonLabelFit';

describe('fitButtonLabel (tombol cepat & kolom samping keypad, Log Q-371)', () => {
  it('huruf Normal, tombol cukup lebar → ukuran bawaan', () => {
    // "50.000": 6 × 0,62 × 16 = 59,5 ≤ 70
    expect(fitButtonLabel('50.000', { width: 70, height: 52 }, 16, 1)).toEqual({ fontSize: 16, lineHeight: 19 });
  });

  it('nominal dikecilkan sampai muat satu baris saat huruf sistem Android diperbesar', () => {
    // Kasus HP pemilik: "100.000" di tombol ±68 dp, sistem 1,3×: 68 / (7 × 0,62 × 1,3) = 12,05 → 12 (tampil ±15,6 dp)
    expect(fitButtonLabel('100.000', { width: 68, height: 52 }, 16, 1.3).fontSize).toBe(12);
  });

  it('tulisan dua baris: jarak baris rapat 1,35 dan muat di tinggi tombol', () => {
    // Tinggi 52 dp, sistem 1,3×: 52 / (2 × 1,35 × 1,3) = 14,8 → 14; jarak baris 19 (bukan 25 seperti sebelumnya)
    expect(fitButtonLabel('Uang Pas', { width: 68, height: 52 }, 16, 1.3)).toEqual({ fontSize: 14, lineHeight: 19 });
  });

  it('tombol yang boleh meninggi (tinggi Infinity) hanya dibatasi lebar', () => {
    expect(fitButtonLabel('Uang Pas', { width: 68, height: Infinity }, 16, 1.3).fontSize).toBe(16);
  });

  it('tidak pernah di bawah 11', () => {
    expect(fitButtonLabel('1.000.000', { width: 30, height: 52 }, 16, 2).fontSize).toBe(11);
  });
});
