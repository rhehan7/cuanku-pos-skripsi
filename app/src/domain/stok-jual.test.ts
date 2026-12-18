import { stockShortage } from './stok-jual';

const kopi = { id: 'kopi', name: 'Kopi ABC', unit: 'pcs' as const, stock: 5 };
const telur = { id: 'telur', name: 'Telur Ayam', unit: 'kg' as const, stock: 4500 };
const okt5 = new Date(2026, 9, 5, 9, 0).toISOString();

describe('stockShortage (§2.2 Dialog Stok Tidak Cukup)', () => {
  it('jumlah masih cukup → tidak ada dialog', () => {
    expect(stockShortage(kopi, 5)).toBeNull();
  });

  it('melebihi stok → kalimat mockup + [Pakai 5 pcs]', () => {
    expect(stockShortage(kopi, 6)).toEqual({
      max: 5,
      message: 'Stok Kopi ABC tersisa 5 pcs. Jumlah maksimal yang bisa dijual adalah 5 pcs.',
      hint: 'Ada barang masuk yang belum dicatat, atau stok fisik lebih banyak? Perbarui lewat Sesuaikan Stok.',
      useRestLabel: 'Pakai 5 pcs',
    });
  });

  it('produk berat memakai format berat', () => {
    expect(stockShortage(telur, 5000)?.useRestLabel).toBe('Pakai 4½ kg');
  });

  it('ada belanja yang belum disesuaikan → kalimat spesifik', () => {
    expect(stockShortage(kopi, 6, [{ id: 'b1', date: okt5, qty: 10, totalCost: 19000 }])?.hint).toBe('Ada 10 pcs dari belanja 05 Okt yang belum dimasukkan ke stok.');
    expect(
      stockShortage(kopi, 6, [
        { id: 'b1', date: okt5, qty: 10, totalCost: 19000 },
        { id: 'b2', date: okt5, qty: 5, totalCost: 9500 },
      ])?.hint,
    ).toBe('Ada 15 pcs dari 2 belanja yang belum dimasukkan ke stok.');
  });

  it('stok 0 → tanpa [Pakai …]', () => {
    expect(stockShortage({ ...kopi, stock: 0 }, 1)).toMatchObject({ max: 0, message: 'Kopi ABC habis, jadi belum bisa dijual.', useRestLabel: null });
  });
});
