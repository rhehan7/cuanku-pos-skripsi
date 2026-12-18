import { stockValueRows } from './nilai-stok';

describe('Nilai stok barang per produk (Laporan, Log Q-333)', () => {
  const products = [
    { id: 'a', name: 'Kopi', unit: 'pcs' as const, stock: 10, inventoryValue: 18_000_000 },
    // 4,2 kg × Rp26.500,33/kg → Rp111.301,386 → Rp111.301
    { id: 'b', name: 'Telur', unit: 'kg' as const, stock: 4_200, inventoryValue: 111_301_386 },
    { id: 'c', name: 'Gula', unit: 'kg' as const, stock: 0, inventoryValue: 0 },
    { id: 'd', name: 'Air', unit: 'pcs' as const, stock: 6, inventoryValue: 18_000_000 },
  ];

  it('hanya produk berstok, urut nilai terbesar lalu nama, dengan Harga Modal per satuan', () => {
    const { rows } = stockValueRows(products);
    expect(rows.map((r) => r.name)).toEqual(['Telur', 'Air', 'Kopi']);
    expect(rows[0]).toMatchObject({ value: 111_301, averageCost: 26_500 });
    expect(rows[1]).toMatchObject({ value: 18_000, averageCost: 3_000 });
  });

  it('total = jumlah angka baris yang tampil (dibulatkan per baris dulu)', () => {
    // 0,6 + 0,6 rupiah: per baris dibulatkan ke Rp1 + Rp1 = Rp2 (bukan Rp1 dari 1,2 dibulatkan sekali)
    const tiny = [
      { id: 'x', name: 'X', unit: 'pcs' as const, stock: 1, inventoryValue: 600 },
      { id: 'y', name: 'Y', unit: 'pcs' as const, stock: 1, inventoryValue: 600 },
    ];
    expect(stockValueRows(tiny).total).toBe(2);
    expect(stockValueRows(products).total).toBe(111_301 + 18_000 + 18_000);
  });

  it('tidak ada stok → daftar kosong, total Rp0', () => {
    expect(stockValueRows([products[2]])).toEqual({ rows: [], total: 0 });
  });
});
