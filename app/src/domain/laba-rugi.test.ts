import {
  adjustmentRupiah,
  inventoryAdjustment,
  isAdjustment,
  lossReason,
  profitLoss,
  profitLossRows,
  type AdjustmentRow,
} from './laba-rugi';
import { takeOut } from './nilai-persediaan';

// Nilai dalam mili-rupiah seperti di database
const row = (reason: AdjustmentRow['reason'], valueBefore: number, valueAfter: number, status: AdjustmentRow['status'] = 'VALID'): AdjustmentRow => ({
  reason,
  status,
  valueBefore,
  valueAfter,
});

describe('Penyesuaian Persediaan (§3.4)', () => {
  it('barang rusak/hilang/koreksi kurang mengurangi laba sebesar turunnya nilai (dibulatkan per aturan Q-92)', () => {
    // 3 pcs senilai Rp10.000, 1 rusak → turun 3.333 (sama dengan HPP bila dijual, takeOut)
    const out = takeOut(10_000_000, 3, 1);
    expect(adjustmentRupiah(row('BARANG_RUSAK', 10_000_000, out.valueAfter))).toBe(out.rupiah);
    expect(out.rupiah).toBe(3333);
  });

  it('koreksi/lainnya tambah dan pemberian sampel menambah laba (angka negatif)', () => {
    expect(adjustmentRupiah(row('KOREKSI_STOK', 5_000_000, 7_500_000))).toBe(-2500);
    expect(adjustmentRupiah(row('PEMBERIAN_SAMPEL', 0, 3_000_000))).toBe(-3000);
  });

  it('Stok Awal, Barang Masuk, dan penyesuaian dibatalkan tidak dihitung', () => {
    expect(isAdjustment(row('STOK_AWAL', 0, 10_000_000))).toBe(false);
    expect(isAdjustment(row('BARANG_MASUK', 0, 10_000_000))).toBe(false);
    expect(isAdjustment(row('BARANG_HILANG', 10_000_000, 5_000_000, 'DIBATALKAN'))).toBe(false);
    expect(isAdjustment(row('LAINNYA', 10_000_000, 5_000_000))).toBe(true);
  });

  it('bersih = Σ baris: rugi dikurangi untung (contoh spesifikasi Rp100.000)', () => {
    const rows = [
      row('BARANG_RUSAK', 200_000_000, 80_000_000), // −120.000
      row('BARANG_HILANG', 50_000_000, 40_000_000), // −10.000
      row('KOREKSI_STOK', 10_000_000, 30_000_000), // +20.000
      row('PEMBERIAN_SAMPEL', 0, 10_000_000), // +10.000
      row('BARANG_MASUK', 0, 999_000_000),
      row('BARANG_RUSAK', 100_000_000, 0, 'DIBATALKAN'),
    ];
    expect(inventoryAdjustment(rows)).toBe(100_000);
  });

  it('total bersambung tanpa selisih Rp1: Σ angka baris = nilai awal − nilai akhir dibulatkan', () => {
    // 7 pcs senilai Rp10.000,5 keluar satu per satu (rusak); tiap baris dibulatkan sendiri, totalnya tetap tepat
    let value = 10_000_500;
    let stock = 7;
    const rows: AdjustmentRow[] = [];
    while (stock > 0) {
      const out = takeOut(value, stock, 1);
      rows.push(row('BARANG_RUSAK', value, out.valueAfter));
      value = out.valueAfter;
      stock -= 1;
    }
    expect(inventoryAdjustment(rows)).toBe(10_001);
  });
});

describe('Laba Rugi (§3.4)', () => {
  it('contoh spesifikasi: Penjualan 5 jt, HPP 3 jt, Beban 500 rb, Penyesuaian 100 rb → Laba Bersih 1,4 jt', () => {
    const adjustments = [row('BARANG_RUSAK', 100_000_000, 0)];
    expect(profitLoss({ sales: 5_000_000, hpp: 3_000_000, operatingExpense: 500_000, adjustments })).toEqual({
      sales: 5_000_000,
      hpp: 3_000_000,
      grossProfit: 2_000_000,
      operatingExpense: 500_000,
      inventoryAdjustment: 100_000,
      netProfit: 1_400_000,
    });
  });

  it('penyesuaian yang menambah laba menaikkan Laba Bersih; rugi bisa minus', () => {
    expect(profitLoss({ sales: 100_000, hpp: 80_000, operatingExpense: 0, adjustments: [row('PEMBERIAN_SAMPEL', 0, 5_000_000)] }).netProfit).toBe(25_000);
    expect(profitLoss({ sales: 50_000, hpp: 60_000, operatingExpense: 20_000, adjustments: [] }).netProfit).toBe(-30_000);
  });
});

describe('Baris Laba Rugi bertanda (pemilik 10–11/11/2026, Log Q-194 g, Q-199)', () => {
  const M = '−';
  const pl = profitLoss({ sales: 5_000_000, hpp: 3_000_000, operatingExpense: 500_000, adjustments: [row('BARANG_RUSAK', 100_000_000, 0)] });

  it('Modern: istilah resmi; HPP & Beban bertanda − dan keterangan di bawah angka (sekali tampil, kedua mode)', () => {
    expect(profitLossRows(pl, false)).toEqual([
      { label: 'Penjualan', amount: 'Rp5.000.000' },
      { label: 'HPP (modal)', amount: `${M}Rp3.000.000`, detail: 'hpp' },
      { label: 'Laba Kotor', amount: 'Rp2.000.000', strong: true, tone: 'success', note: '(untung)' },
      { label: 'Beban Operasional', amount: `${M}Rp500.000`, detail: 'beban' },
      { label: 'Penyesuaian Persediaan', amount: `${M}Rp100.000`, detail: 'penyesuaian', note: '(mengurangi laba)' },
      { label: 'Laba Bersih', amount: 'Rp1.400.000', strong: true, tone: 'success', note: '(untung)' },
    ]);
  });

  it('Klasik: istilah sehari-hari + istilah resmi dalam kurung di baris bawah; angka & keterangan sama', () => {
    expect(profitLossRows(pl, true).map((r) => [r.label, r.official])).toEqual([
      ['Penjualan', undefined],
      ['Modal barang terjual', '(hpp)'],
      ['Untung / rugi kotor', '(laba kotor)'],
      ['Biaya yang dikeluarkan toko', '(beban operasional)'],
      ['Barang rusak, hilang, koreksi, dll.', '(penyesuaian persediaan)'],
      ['Untung / rugi bersih', '(laba bersih)'],
    ]);
    expect(profitLossRows(pl, false).some((r) => r.official)).toBe(false);
    expect(profitLossRows(pl, true).map((r) => r.amount)).toEqual(profitLossRows(pl, false).map((r) => r.amount));
  });

  it('penyesuaian yang menambah laba bertanda +; angka 0 tanpa tanda dan tanpa keterangan', () => {
    const plus = profitLoss({ sales: 0, hpp: 0, operatingExpense: 0, adjustments: [row('KOREKSI_STOK', 0, 4_000_000)] });
    expect(profitLossRows(plus, false)[4]).toMatchObject({ amount: '+Rp4.000', note: '(menambah laba)' });
    const rows = profitLossRows(profitLoss({ sales: 0, hpp: 0, operatingExpense: 0, adjustments: [] }), true);
    expect(rows.map((r) => r.amount)).toEqual(['Rp0', 'Rp0', 'Rp0', 'Rp0', 'Rp0', 'Rp0']);
    expect(rows.some((r) => r.note)).toBe(false);
  });

  it('hasil minus: nama tetap, angka −Rp merah + "(rugi)" (Log Q-202)', () => {
    const minus = profitLoss({ sales: 50_000, hpp: 60_000, operatingExpense: 20_000, adjustments: [] });
    const rows = profitLossRows(minus, false);
    expect(rows[2]).toEqual({ label: 'Laba Kotor', amount: `${M}Rp10.000`, strong: true, tone: 'error', note: '(rugi)' });
    expect(rows[5]).toEqual({ label: 'Laba Bersih', amount: `${M}Rp30.000`, strong: true, tone: 'error', note: '(rugi)' });
    expect(profitLossRows(minus, true)[5]).toMatchObject({ label: 'Untung / rugi bersih', official: '(laba bersih)', amount: `${M}Rp30.000`, note: '(rugi)' });
  });
});

describe('Alasan rugi di Ringkasan (Log Q-201)', () => {
  it('untung atau impas → tanpa alasan', () => {
    expect(lossReason(profitLoss({ sales: 10_000, hpp: 8_000, operatingExpense: 0, adjustments: [] }))).toBeNull();
    expect(lossReason(profitLoss({ sales: 10_000, hpp: 8_000, operatingExpense: 2_000, adjustments: [] }))).toBeNull();
  });
  it('biaya toko (dan barang rusak/hilang) lebih besar dari untung penjualan', () => {
    expect(lossReason(profitLoss({ sales: 133_000, hpp: 112_625, operatingExpense: 1_260_000, adjustments: [] }))).toBe(
      'Rugi karena biaya pengeluaran toko (Rp1.260.000) lebih besar dari untung penjualan (Rp20.375).',
    );
    expect(lossReason(profitLoss({ sales: 10_000, hpp: 8_000, operatingExpense: 1_500, adjustments: [row('BARANG_RUSAK', 1_000_000, 0)] }))).toBe(
      'Rugi karena biaya pengeluaran toko (Rp1.500) dan barang rusak/hilang (Rp1.000) lebih besar dari untung penjualan (Rp2.000).',
    );
  });
  it('dijual di bawah modal', () => {
    expect(lossReason(profitLoss({ sales: 50_000, hpp: 60_000, operatingExpense: 0, adjustments: [] }))).toBe(
      'Rugi karena barang dijual lebih murah dari modalnya: penjualan Rp50.000, modal Rp60.000.',
    );
  });
});
