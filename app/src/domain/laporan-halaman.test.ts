import type { CashEntry } from './catatan-kas';
import { aggregateSales } from './laporan';
import { buildReport, periodCaption, periodLine, salesSeries, dayKey, parseDayKey, rangeText, reportRange, type ReportSource } from './laporan-halaman';

const d = (m: number, day: number, h = 0) => new Date(2026, m, day, h);

describe('Satu baris periode halaman rincian (Log Q-267 d)', () => {
  it('nama pilihan + rentang; periode pilihan hanya rentang', () => {
    expect(periodLine('hari-ini', d(10, 17), d(10, 18))).toBe('Hari ini · 17 November 2026');
    expect(periodLine('bulan-ini', d(10, 1), d(10, 18))).toBe('Bulan ini · 1–17 November 2026');
    expect(periodLine('minggu-ini', d(9, 28), d(10, 4))).toBe('Minggu ini · 28 Oktober – 3 November 2026');
    expect(periodLine('periode-aktif', d(10, 1), d(10, 18))).toBe('Periode aktif · 1–17 November 2026');
    expect(periodLine('pilih', d(10, 3), d(10, 11))).toBe('3–10 November 2026');
  });
});

describe('Keterangan periode (Log Q-202)', () => {
  it('satu hari, satu bulan, lintas bulan, lintas tahun', () => {
    expect(periodCaption(d(10, 11), d(10, 12))).toBe('Pada tanggal 11 November 2026');
    expect(periodCaption(d(10, 1), d(10, 12))).toBe('Dari tanggal 1 sampai 11 November 2026');
    expect(periodCaption(d(9, 28), d(10, 11))).toBe('Dari tanggal 28 Oktober sampai 10 November 2026');
    expect(periodCaption(d(11, 30), new Date(2027, 0, 3))).toBe('Dari tanggal 30 Desember 2026 sampai 2 Januari 2027');
  });
});

describe('Periode Laporan', () => {
  const now = d(10, 10, 15); // Selasa 10 November 2026

  it('Hari ini / Minggu ini (mulai Senin) / Bulan ini', () => {
    expect(reportRange('hari-ini', now)).toEqual({ from: d(10, 10), to: d(10, 11) });
    expect(reportRange('minggu-ini', now)).toEqual({ from: d(10, 9), to: d(10, 11) });
    expect(reportRange('bulan-ini', now)).toEqual({ from: d(10, 1), to: d(10, 11) });
  });

  it('Pilih periode: Tanggal Mulai sampai akhir Tanggal Akhir; tanpa tanggal → Hari ini', () => {
    expect(reportRange('pilih', now, { start: d(9, 28), end: d(10, 2) })).toEqual({ from: d(9, 28), to: d(10, 3) });
    expect(reportRange('pilih', now, null)).toEqual({ from: d(10, 10), to: d(10, 11) });
    // Periode Loyalitas aktif (Log Q-236): seluruh rentangnya; tanpa periode aktif → Hari ini
    expect(reportRange('periode-aktif', now, null, { start: d(9, 21), end: d(10, 30) })).toEqual({ from: d(9, 21), to: d(10, 31) });
    expect(reportRange('periode-aktif', now, null, null)).toEqual({ from: d(10, 10), to: d(10, 11) });
  });

  it('keterangan rentang ringkas', () => {
    expect(rangeText(d(10, 10), d(10, 11))).toBe('10 November 2026');
    expect(rangeText(d(10, 9), d(10, 11))).toBe('9–10 November 2026');
    expect(rangeText(d(9, 28), d(10, 11))).toBe('28 Oktober – 10 November 2026');
    expect(rangeText(d(11, 30), new Date(2027, 0, 3))).toBe('30 Desember 2026 – 2 Januari 2027');
  });

  it('tanggal di alamat halaman: YYYY-MM-DD bolak-balik; tanggal tidak ada → null', () => {
    expect(dayKey(d(10, 9))).toBe('2026-11-09');
    expect(parseDayKey('2026-11-09')).toEqual(d(10, 9));
    expect(parseDayKey('2026-02-30')).toBeNull();
    expect(parseDayKey(undefined)).toBeNull();
  });
});

describe('Laporan satu periode (L-01)', () => {
  const day = (h: number) => d(10, 10, h);
  const entry = (extra: Partial<CashEntry>): CashEntry => ({
    kind: 'PENGELUARAN',
    category: 'LISTRIK_AIR',
    account: 'TUNAI',
    amount: 100000,
    date: d(10, 10),
    status: 'VALID',
    ...extra,
  });
  const src: ReportSource = {
    sales: aggregateSales([
      {
        status: 'VALID',
        date: '2026-11-10',
        sales: 40000,
        discount: 2500,
        items: [
          { productId: 'kopi', name: 'Kopi', unit: 'pcs', qty: 13, sales: 23000, hpp: 22750 },
          { productId: 'telur', name: 'Telur', unit: 'kg', qty: 600, sales: 19000, hpp: 15900 },
        ],
      },
    ]),
    transactions: [
      { id: 't', createdAt: day(9), status: 'VALID', paymentMethod: 'TUNAI', total: 40000, mdrFee: 0 },
      { id: 'q', createdAt: day(10), status: 'VALID', paymentMethod: 'QRIS', total: 20000, mdrFee: 140 },
    ],
    payments: [],
    purchases: [],
    entries: [entry({}), entry({ category: 'PRIBADI', amount: 50000 })],
    adjustments: [],
  };

  it('Beban Operasional = pengeluaran beban + Biaya QRIS; keperluan pribadi tidak; Laba Bersih ikut', () => {
    const r = buildReport(src, d(10, 10), d(10, 11));
    expect(r.expenses).toEqual({ entries: 100000, qrisFee: 140 });
    expect(r.profit).toMatchObject({ sales: 40000, hpp: 38650, grossProfit: 1350, operatingExpense: 100140, netProfit: 1350 - 100140 });
  });

  it('Arus Kas: Kas Tunai = penjualan tunai − pengeluaran; Saldo QRIS = QRIS − MDR', () => {
    const r = buildReport(src, d(10, 10), d(10, 11));
    expect(r.cash.accounts.TUNAI).toEqual({ opening: 0, in: 40000, out: 150000, closing: -110000 });
    expect(r.cash.accounts.QRIS).toEqual({ opening: 0, in: 20000, out: 140, closing: 19860 });
  });

  it('Produk Terjual urut nilai penjualan', () => {
    expect(buildReport(src, d(10, 10), d(10, 11)).products.map((p) => p.name)).toEqual(['Kopi', 'Telur']);
  });
});

describe('Grafik penjualan per hari', () => {
  const sum = (sales: number) => ({ sales, count: 1, discount: 0, hpp: 0, grossProfit: sales });
  it('sampai 31 hari: per hari, setiap tanggal di rentang, hari tanpa penjualan = 0', () => {
    expect(salesSeries([{ date: '2026-11-10', summary: sum(5000) }], d(10, 8), d(10, 11))).toEqual({
      unit: 'hari',
      bars: [
        { key: '2026-11-08', sales: 0, short: '8', title: 'Minggu, 8 November 2026' },
        { key: '2026-11-09', sales: 0, short: '9', title: 'Senin, 9 November 2026' },
        { key: '2026-11-10', sales: 5000, short: '10', title: 'Selasa, 10 November 2026' },
      ],
    });
    expect(salesSeries([], d(9, 1), d(10, 1))?.bars.length).toBe(31);
  });
  it('sehari saja → tanpa grafik', () => {
    expect(salesSeries([], d(10, 10), d(10, 11))).toBeNull();
  });
  it('32 hari – 13 minggu: per minggu Senin–Minggu, minggu pertama/terakhir dipotong ke periode (Log Q-200)', () => {
    // 1 Okt (Kamis) – 10 Nov (Selasa) 2026 = 41 hari
    const s = salesSeries(
      [
        { date: '2026-10-02', summary: sum(1000) },
        { date: '2026-10-04', summary: sum(2000) },
        { date: '2026-11-10', summary: sum(7000) },
      ],
      d(9, 1),
      d(10, 11),
    );
    expect(s?.unit).toBe('minggu');
    expect(s?.bars[0]).toEqual({ key: '2026-10-01', sales: 3000, short: '1 Okt', title: 'Minggu 1–4 Okt' });
    expect(s?.bars[1]).toMatchObject({ key: '2026-10-05', title: 'Minggu 5–11 Okt', sales: 0 });
    expect(s?.bars.at(-1)).toEqual({ key: '2026-11-09', sales: 7000, short: '9 Nov', title: 'Minggu 9–10 Nov' });
    expect(s?.bars.reduce((a, b) => a + b.sales, 0)).toBe(10_000);
  });
  it('per bulan melewati pergantian tahun: label bulan diberi tahun', () => {
    const s = salesSeries([], new Date(2025, 9, 1), d(1, 1));
    expect(s?.bars.map((b) => b.short)).toEqual(['Okt 2025', 'Nov 2025', 'Des 2025', 'Jan 2026']);
  });
  it('lebih dari 13 minggu – 2 tahun: per bulan; bulan terpotong ditulis rentangnya', () => {
    // 15 Juli – 10 November 2026 = 119 hari
    const s = salesSeries(
      [
        { date: '2026-07-31', summary: sum(4000) },
        { date: '2026-11-03', summary: sum(6000) },
      ],
      d(6, 15),
      d(10, 11),
    );
    expect(s?.unit).toBe('bulan');
    expect(s?.bars.map((b) => [b.short, b.title, b.sales])).toEqual([
      ['Jul', '15–31 Juli 2026', 4000],
      ['Agu', 'Agustus 2026', 0],
      ['Sep', 'September 2026', 0],
      ['Okt', 'Oktober 2026', 0],
      ['Nov', '1–10 November 2026', 6000],
    ]);
  });
  it('lebih dari 2 tahun: per tahun', () => {
    const s = salesSeries([{ date: '2024-05-01', summary: sum(9000) }], new Date(2024, 0, 1), d(10, 11));
    expect(s?.unit).toBe('tahun');
    expect(s?.bars.map((b) => [b.short, b.title, b.sales])).toEqual([
      ['2024', 'Tahun 2024', 9000],
      ['2025', 'Tahun 2025', 0],
      ['2026', '1 Januari – 10 November 2026', 0],
    ]);
  });
});
