import { hasBrokenWord } from './textLines';

const lines = (...texts: string[]) => texts.map((text) => ({ text }));

describe('hasBrokenWord', () => {
  it('satu baris tidak pernah terpatah', () => {
    expect(hasBrokenWord(lines('Keranjang'), 'Keranjang')).toBe(false);
  });
  it('pindah baris antarkata, dengan atau tanpa spasi di ujung baris (Android tidak selalu menyertakannya)', () => {
    expect(hasBrokenWord(lines('Simpan ', 'Pesanan'), 'Simpan Pesanan')).toBe(false);
    expect(hasBrokenWord(lines('Catat', 'Transaksi'), 'Catat Transaksi')).toBe(false);
    expect(hasBrokenWord(lines('Kelola Produk', '& Stok'), 'Kelola Produk & Stok')).toBe(false);
  });
  it('pindah baris paksa (\n, judul "Ubah Item / · nama produk", Log Q-507) tidak dianggap terpatah', () => {
    expect(hasBrokenWord(lines('Ubah Item\n', '· Indomie Goreng'), 'Ubah Item\n· Indomie Goreng')).toBe(false);
    expect(hasBrokenWord(lines('Ubah Item', '· Indomie Goreng'), 'Ubah Item\n· Indomie Goreng')).toBe(false);
  });
  it('baris yang berakhir di tanda hubung tidak dianggap terpatah', () => {
    expect(hasBrokenWord(lines('Harga Modal (Rata-', 'rata)'), 'Harga Modal (Rata-rata)')).toBe(false);
  });
  it('kata dipatah di tengah ("Keranjan / g", "Tu / tu / p", "Air M / ineral")', () => {
    expect(hasBrokenWord(lines('Keranjan', 'g'), 'Keranjang')).toBe(true);
    expect(hasBrokenWord(lines('Tu', 'tu', 'p'), 'Tutup')).toBe(true);
    expect(hasBrokenWord(lines('Air M', 'ineral 600 ml'), 'Air Mineral 600 ml')).toBe(true);
  });
  it('baris yang tidak cocok dengan tulisannya dianggap tidak terpatah', () => {
    expect(hasBrokenWord(lines('lain', 'sekali'), 'Tutup')).toBe(false);
  });
});
