import {
  aggregateSales,
  productsReconciliation,
  totalsHppPerProduct,
  totalsPerDay,
  totalsProducts,
  totalsSummary,
  type ReportTransaction,
} from './laporan';

// Aplikasi menghitung dari jumlah per hari/produk (agregasi SQL di HP, `aggregateSales` di web & di sini), lalu
// meringkasnya (Log Q-439); test memakai jalur yang sama dari daftar transaksi contoh spesifikasi E.2/E.4
const salesSummary = (txs: readonly ReportTransaction[]) => totalsSummary(aggregateSales(txs));
const salesPerDay = (txs: readonly ReportTransaction[]) => totalsPerDay(aggregateSales(txs));
const hppPerProduct = (txs: readonly ReportTransaction[]) => totalsHppPerProduct(aggregateSales(txs));
const productsSold = (txs: readonly ReportTransaction[]) => totalsProducts(aggregateSales(txs));

// Contoh lengkap E.4: Kopi (akhir 23.000, HPP 22.750) + Telur 600 g (19.000, HPP 15.900), Diskon tambahan 2.000
const contohE4: ReportTransaction = {
  status: 'VALID',
  date: '2026-11-04',
  sales: 40000,
  discount: 2500,
  items: [
    { productId: 'kopi', name: 'Kopi ABC Susu', unit: 'pcs', qty: 13, sales: 23000, hpp: 22750 },
    { productId: 'telur', name: 'Telur Ayam', unit: 'kg', qty: 600, sales: 19000, hpp: 15900 },
  ],
};

describe('Laporan (Fitur 3, E.4)', () => {
  it('contoh E.4: Penjualan 40.000, HPP 38.650, Laba Kotor 1.350', () => {
    expect(salesSummary([contohE4])).toEqual({ sales: 40000, count: 1, discount: 2500, hpp: 38650, grossProfit: 1350 });
  });

  it('transaksi Dibatalkan keluar dari semua angka', () => {
    const batal: ReportTransaction = { ...contohE4, status: 'DIBATALKAN' };
    expect(salesSummary([contohE4, batal])).toEqual(salesSummary([contohE4]));
    expect(hppPerProduct([batal]).size).toBe(0);
  });

  // Gula 3 pcs senilai Rp10.000 (Harga Modal 3.333,33) dijual satu per satu Rp4.000; HPP tersimpan 3.333 + 3.334 + 3.333
  const gula = (date: string, hpp: number): ReportTransaction => ({
    status: 'VALID',
    date,
    sales: 4000,
    discount: 0,
    items: [{ productId: 'gula', name: 'Gula Pasir', unit: 'pcs', qty: 1, sales: 4000, hpp }],
  });
  const tigaHari = [gula('2026-11-01', 3333), gula('2026-11-02', 3334), gula('2026-11-03', 3333)];

  it('total periode = jumlah baris harian, tanpa selisih (Log Q-87)', () => {
    const total = salesSummary(tigaHari);
    expect(total).toEqual({ sales: 12000, count: 3, discount: 0, hpp: 10000, grossProfit: 2000 });
    const days = salesPerDay(tigaHari);
    expect(days.map((d) => d.summary.grossProfit)).toEqual([667, 666, 667]);
    const sum = (k: 'sales' | 'hpp' | 'grossProfit') => days.reduce((s, d) => s + d.summary[k], 0);
    expect([sum('sales'), sum('hpp'), sum('grossProfit')]).toEqual([total.sales, total.hpp, total.grossProfit]);
  });

  it('Penjualan per Hari: tanggal terbaru di atas, beberapa transaksi sehari digabung', () => {
    const days = salesPerDay([...tigaHari, gula('2026-11-03', 3333)]);
    expect(days.map((d) => d.date)).toEqual(['2026-11-03', '2026-11-02', '2026-11-01']);
    expect(days[0].summary).toMatchObject({ sales: 8000, count: 2, hpp: 6666 });
  });

  it('Rincian HPP per produk menjumlah jumlah terjual dan HPP tersimpan', () => {
    const rows = hppPerProduct([...tigaHari, contohE4]);
    expect(rows.get('gula')).toEqual({ qty: 3, hpp: 10000 });
    expect(rows.get('telur')).toEqual({ qty: 600, hpp: 15900 });
  });

  it('Produk Terjual: urut nilai penjualan terbesar (pcs dan kg tidak dibandingkan jumlahnya), dibatalkan tidak dihitung', () => {
    const batal: ReportTransaction = { ...contohE4, status: 'DIBATALKAN' };
    expect(productsSold([...tigaHari, contohE4, batal])).toEqual([
      { productId: 'kopi', name: 'Kopi ABC Susu', unit: 'pcs', qty: 13, sales: 23000 },
      { productId: 'telur', name: 'Telur Ayam', unit: 'kg', qty: 600, sales: 19000 },
      { productId: 'gula', name: 'Gula Pasir', unit: 'pcs', qty: 3, sales: 12000 },
    ]);
  });

  it('Produk Terjual: nilai sama → urut nama; nama mengikuti penjualan terakhir', () => {
    const renamed: ReportTransaction = { ...gula('2026-11-05', 3333), items: [{ productId: 'gula', name: 'Gula Pasir Lokal', unit: 'pcs', qty: 1, sales: 4000, hpp: 3333 }] };
    const teh: ReportTransaction = { ...gula('2026-11-05', 2000), items: [{ productId: 'teh', name: 'Teh Celup', unit: 'pcs', qty: 2, sales: 8000, hpp: 2000 }] };
    const rows = productsSold([gula('2026-11-04', 3333), renamed, teh]);
    expect(rows.map((r) => r.name)).toEqual(['Gula Pasir Lokal', 'Teh Celup']);
  });

  it('Laba Kotor bisa minus bila dijual rugi', () => {
    expect(salesSummary([gula('2026-11-04', 5000)]).grossProfit).toBe(-1000);
  });
});

describe('Pencocokan Produk Terjual dengan Total Penjualan (Log Q-200)', () => {
  const prod = (sales: number) => ({ productId: String(sales), name: 'x', unit: 'pcs' as const, qty: 1, sales });
  it('selisih = diskon tambahan transaksi; nilai produk − selisih = Total Penjualan', () => {
    expect(productsReconciliation([prod(10_000), prod(5_000)], 14_000)).toEqual({ itemsTotal: 15_000, difference: 1_000 });
  });
  it('tanpa diskon tambahan → selisih 0; pembulatan Per total ke atas → selisih minus', () => {
    expect(productsReconciliation([prod(10_000)], 10_000).difference).toBe(0);
    expect(productsReconciliation([prod(9_800)], 10_000).difference).toBe(-200);
  });
});
