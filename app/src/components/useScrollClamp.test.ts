import { maxScrollOffset } from './useScrollClamp';

describe('maxScrollOffset (Log Q-402)', () => {
  it('isi lebih tinggi dari layar: selisihnya', () => {
    // Angka dari HP pemilik: isi Dashboard Modern 3012 px, layar 2262 px
    expect(maxScrollOffset(3012, 2262)).toBe(750);
  });
  it('isi lebih pendek dari layar: tidak bisa digulir (0, bukan negatif)', () => {
    expect(maxScrollOffset(1800, 2262)).toBe(0);
  });
});
