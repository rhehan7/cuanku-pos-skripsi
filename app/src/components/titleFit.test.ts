import { fitTitleSize } from './titleFit';

describe('fitTitleSize (judul header, Log Q-370)', () => {
  it('belum diukur → ukuran bawaan', () => {
    expect(fitTitleSize('Keranjang', 0, 24, 1)).toBe(24);
  });

  it('kata terpanjang muat → ukuran bawaan, walau judul turun ke baris kedua', () => {
    // "Pelanggan" 9 huruf × 0,66 × 24 = 142,6 dp ≤ 200
    expect(fitTitleSize('Kelola Pelanggan', 200, 24, 1)).toBe(24);
  });

  it('kata tidak muat (HP 320, Klasik) → dikecilkan secukupnya', () => {
    // Ruang 104 dp: 104 / (9 × 0,66) = 17,5 → 17
    expect(fitTitleSize('Keranjang', 104, 24, 1)).toBe(17);
  });

  it('pembesaran huruf sistem Android ikut dihitung', () => {
    // Ruang 150 dp, sistem 1,3×: 150 / (9 × 0,66 × 1,3) = 19,4 → 19 (tampil ±25 dp)
    expect(fitTitleSize('Transaksi', 150, 24, 1.3)).toBe(19);
  });

  it('tidak pernah di bawah 16 (lebih kecil dari itu bukan lagi judul)', () => {
    expect(fitTitleSize('Pembayaran', 60, 24, 1)).toBe(16);
  });
});
