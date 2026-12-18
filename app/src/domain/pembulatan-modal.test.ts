import { averageCostRoundingNote, roundingExampleCost, roundingText, stockValueRounding } from './pembulatan-modal';

describe('Keterangan pembulatan Harga Modal (Q-87 no.2, Log Q-334)', () => {
  it('3 pcs senilai Rp10.000 → Harga Modal dibulatkan dari ±Rp3.333,33', () => {
    expect(averageCostRoundingNote({ unit: 'pcs', stock: 3, inventoryValue: 10_000_000 })).toBe('Harga Modal dibulatkan dari ±Rp3.333,33/pcs.');
  });
  it('pecahan pasti 2 angka → tanpa ±; produk berat per kg', () => {
    // 4 pcs senilai Rp10.002 → Rp2.500,50
    expect(averageCostRoundingNote({ unit: 'pcs', stock: 4, inventoryValue: 10_002_000 })).toBe('Harga Modal dibulatkan dari Rp2.500,50/pcs.');
    // 1,5 kg senilai Rp40.000 → Rp26.666,67/kg
    expect(averageCostRoundingNote({ unit: 'kg', stock: 1_500, inventoryValue: 40_000_000 })).toBe('Harga Modal dibulatkan dari ±Rp26.666,67/kg.');
  });
  it('bulat atau stok 0 → tanpa keterangan', () => {
    expect(averageCostRoundingNote({ unit: 'pcs', stock: 10, inventoryValue: 18_000_000 })).toBeNull();
    expect(averageCostRoundingNote({ unit: 'kg', stock: 0, inventoryValue: 0 })).toBeNull();
  });
});

describe('Total Biaya contoh pratinjau (Log Q-336)', () => {
  it('Kopi ABC Susu 25 pcs Rp42.500 + 50 pcs × Rp1.900 = Rp95.000 → sudah pecahan (Rp1.833,33)', () => {
    expect(roundingExampleCost({ unit: 'pcs', stock: 25, inventoryValue: 42_500_000 }, 50, 1_900)).toBe(95_000);
  });
  it('hasil bulat → dinaikkan Rp1 sampai pecahan; produk tanpa stok juga bisa', () => {
    // 10 pcs Rp20.000 + 10 × Rp2.000 = Rp40.000 / 20 = Rp2.000 (bulat) → Rp40.001 → Rp2.000,05
    expect(roundingExampleCost({ unit: 'pcs', stock: 10, inventoryValue: 20_000_000 }, 10, 2_000)).toBe(20_001);
    expect(roundingExampleCost({ unit: 'pcs', stock: 0, inventoryValue: 0 }, 50, 1_000)).toBe(50_001);
  });
});

describe('Selisih pembulatan di rincian nilai stok (L-09)', () => {
  it('3 × Rp3.333 = Rp9.999, nilai Rp10.000 → +Rp1 pembulatan', () => {
    const r = stockValueRounding({ unit: 'pcs', stock: 3, inventoryValue: 10_000_000, averageCost: 3_333, value: 10_000 });
    expect(r).toBe(1);
    expect(roundingText(r)).toBe('+ Rp1 pembulatan');
  });
  it('dibulatkan ke atas → selisih minus; pas → kosong', () => {
    // 3 pcs senilai Rp10.002 → Rp3.334 → 3 × Rp3.334 = Rp10.002 (pas)
    expect(stockValueRounding({ unit: 'pcs', stock: 3, inventoryValue: 10_002_000, averageCost: 3_334, value: 10_002 })).toBe(0);
    // 3 pcs senilai Rp10.001 → Rp3.333,67 → Rp3.334 → Rp10.002 → −Rp1
    const r = stockValueRounding({ unit: 'pcs', stock: 3, inventoryValue: 10_001_000, averageCost: 3_334, value: 10_001 });
    expect(roundingText(r)).toBe('− Rp1 pembulatan');
    expect(roundingText(0)).toBe('');
  });
  it('produk berat: 4 kg 200 gram × Rp23.800/kg = Rp99.960 (pas)', () => {
    expect(stockValueRounding({ unit: 'kg', stock: 4_200, inventoryValue: 99_960_000, averageCost: 23_800, value: 99_960 })).toBe(0);
  });
});
