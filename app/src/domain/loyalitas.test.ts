import { ANONYMOUS, customerHistory, customerMetrics, groupByMonth, isProfitReceived, profitPlacement, sortCustomers, type LoyaltyTx } from './loyalitas';

const d = (y: number, m: number, day: number) => new Date(y, m - 1, day, 10);
const tx = (o: Partial<LoyaltyTx> & { id: string }): LoyaltyTx => ({
  number: o.id,
  customerId: 'budi',
  createdAt: d(2026, 4, 1),
  status: 'VALID',
  paymentMethod: 'TUNAI',
  paymentStatus: 'LUNAS',
  paidOffAt: null,
  total: 10_000,
  profit: 2_000,
  ...o,
});
// Periode contoh spesifikasi §5.3: 21 Mar 2026 – 20 Mar 2027
const p = { start: '2026-03-21', end: '2027-03-20' };

describe('Keuntungan diterima (Log Q-232)', () => {
  it('bukan hutang / hutang lunas = diterima; hutang belum lunas = menunggu lunas', () => {
    expect(isProfitReceived(tx({ id: 'a' }))).toBe(true);
    expect(isProfitReceived(tx({ id: 'b', paymentMethod: 'HUTANG', paidOffAt: d(2026, 5, 2) }))).toBe(true);
    expect(isProfitReceived(tx({ id: 'c', paymentMethod: 'HUTANG', paymentStatus: 'BELUM_LUNAS' }))).toBe(false);
  });
});

describe('Data Pelanggan per periode (§5.1, §5.5, Log Q-232)', () => {
  const customers = [
    { id: 'budi', name: 'Budi Santoso' },
    { id: 'siti', name: 'Siti Rahma' },
    { id: 'andi', name: 'Andi' },
    { id: 'ani', name: 'Ani' },
    // Hutang lama dari sebelum periode: tanpa transaksi periode ini, tetapi masih berhutang
    { id: 'dewi', name: 'Dewi' },
  ];
  const txs = [
    tx({ id: '1', total: 75_000, profit: 15_000 }),
    // Hutang periode ini yang lunas SESUDAH periode berakhir: Pembelian di sini, keuntungannya milik periode lunasnya (Q-247 B)
    tx({ id: '2', createdAt: d(2026, 4, 5), paymentMethod: 'HUTANG', paidOffAt: d(2027, 4, 2), total: 100_000, profit: 20_000 }),
    // Hutang belum lunas: Pembelian & Transaksi dihitung, keuntungannya menunggu lunas
    tx({ id: '3', paymentMethod: 'HUTANG', paymentStatus: 'BELUM_LUNAS', total: 52_500, profit: 9_000 }),
    // Hutang dari sebelum periode ini yang lunas di periode ini: hanya keuntungannya yang masuk ke sini (Q-247 B)
    tx({ id: '4', createdAt: d(2026, 3, 10), paymentMethod: 'HUTANG', paidOffAt: d(2026, 4, 2) }),
    // Dibatalkan
    tx({ id: '5', status: 'DIBATALKAN' }),
    tx({ id: '6', customerId: null, total: 5_000, profit: 1_000 }),
    // Andi hanya berhutang (belum lunas); Ani belum bertransaksi
    tx({ id: '7', customerId: 'andi', paymentMethod: 'HUTANG', paymentStatus: 'BELUM_LUNAS', total: 30_000, profit: 4_000 }),
    // Dewi: hutang dari sebelum periode ini yang belum lunas (Log Q-374): keuntungannya tetap menunggu lunas di periode ini
    tx({ id: '8', customerId: 'dewi', createdAt: d(2026, 3, 7), paymentMethod: 'HUTANG', paymentStatus: 'BELUM_LUNAS', total: 42_000, profit: 5_000 }),
  ];
  const rows = customerMetrics(txs, p, customers, new Map([['budi', 52_500], ['andi', 30_000], ['dewi', 42_000]]));

  it('Budi (Q-247 B): Pembelian & Transaksi menurut tanggal transaksi; keuntungan menurut tanggal uangnya diterima', () => {
    expect(rows.find((r) => r.customerId === 'budi')).toEqual({
      customerId: 'budi',
      name: 'Budi Santoso',
      purchases: 227_500,
      count: 3,
      profit: 17_000,
      pendingProfit: 9_000,
      profitFromEarlier: 2_000,
      profitPaidLater: 20_000,
      debt: 52_500,
    });
  });
  it('pelanggan tanpa transaksi tetap tampil Rp0; Pembeli Tanpa Nama = kelompok transaksi tanpa pelanggan', () => {
    expect(rows.find((r) => r.customerId === 'ani')).toMatchObject({ purchases: 0, count: 0, profit: 0, pendingProfit: 0 });
    expect(rows.find((r) => r.customerId === null)).toMatchObject({ name: ANONYMOUS, purchases: 5_000, count: 1 });
  });
  it('hutang lama yang belum lunas (Log Q-374): menunggu lunas terbawa ke periode ini, Pembelian & Transaksi tidak', () => {
    expect(rows.find((r) => r.customerId === 'dewi')).toMatchObject({ purchases: 0, count: 0, profit: 0, pendingProfit: 5_000, debt: 42_000 });
    expect(rows.find((r) => r.customerId === 'andi')).toMatchObject({ purchases: 30_000, count: 1, profit: 0, pendingProfit: 4_000 });
  });
  it('Keuntungan terbesar: diterima → menunggu lunas → nama (Log Q-374)', () => {
    expect(sortCustomers(rows, 'nama').map((r) => r.name)).toEqual(['Andi', 'Ani', 'Budi Santoso', 'Dewi', 'Siti Rahma', ANONYMOUS]);
    // Dewi (menunggu Rp5.000) sebelum Andi (menunggu Rp4.000); keduanya sebelum Ani & Siti yang tidak berhutang
    expect(sortCustomers(rows, 'keuntungan').map((r) => r.name)).toEqual(['Budi Santoso', 'Dewi', 'Andi', 'Ani', 'Siti Rahma', ANONYMOUS]);
    expect(sortCustomers([...rows].reverse(), 'transaksi').at(-1)?.customerId).toBeNull();
  });
  it('riwayat Detail Pelanggan: transaksi periode ini + hutang lama yang lunas di periode ini (urut tanggal transaksi, Log Q-526)', () => {
    const h = customerHistory(txs, 'budi', p);
    expect(h.map((x) => [x.id, x.place])).toEqual([
      ['2', 'paidLater'],
      ['1', 'received'],
      ['3', 'pending'],
      ['4', 'fromEarlier'],
    ]);
    expect(h[0].paidOffAt).toEqual(d(2027, 4, 2));
    expect(h[2].open).toBe(true);
    // Pita per bulan transaksi: hutang 10 Mar yang lunas 2 Apr tetap di Maret (Log Q-526)
    expect(groupByMonth(h).map((item) => (item.kind === 'month' ? item.title : item.line.id))).toEqual(['April 2026', '2', '1', '3', 'Maret 2026', '4']);
    // Hutang lama yang belum lunas ikut tampil supaya angka menunggu lunas bisa ditelusuri (Log Q-374)
    expect(customerHistory(txs, 'dewi', p).map((x) => [x.id, x.place, x.open])).toEqual([['8', 'pendingOutside', true]]);
  });
  it('letak keuntungan (Q-247 B, Q-374): kasus Dewi, hutang 7 Nov lunas 20 Nov', () => {
    const dewi = tx({ id: 'dw', createdAt: new Date(2026, 10, 7), paymentMethod: 'HUTANG', paidOffAt: new Date(2026, 10, 20) });
    const lama = { start: '2026-11-01', end: '2026-11-15' };
    const baru = { start: '2026-11-16', end: '2026-11-30' };
    expect(profitPlacement(dewi, lama)).toBe('paidLater');
    expect(profitPlacement(dewi, baru)).toBe('fromEarlier');
    expect(profitPlacement({ ...dewi, paymentStatus: 'BELUM_LUNAS', paidOffAt: null }, lama)).toBe('pending');
    // Belum lunas di periode sesudahnya: tetap menunggu lunas (keadaan hari ini, Log Q-374)
    expect(profitPlacement({ ...dewi, paymentStatus: 'BELUM_LUNAS', paidOffAt: null }, baru)).toBe('pendingOutside');
    // Hutang yang dibuat sesudah periode lama, belum lunas: juga keadaan hari ini di periode lama
    expect(profitPlacement({ ...dewi, createdAt: new Date(2026, 10, 20), paymentStatus: 'BELUM_LUNAS', paidOffAt: null }, lama)).toBe('pendingOutside');
    // Sudah lunas di periode sesudah periode lama: periode lama tidak menyentuhnya lagi
    expect(profitPlacement({ ...dewi, createdAt: new Date(2026, 10, 20) }, lama)).toBeNull();
    expect(profitPlacement({ ...dewi, status: 'DIBATALKAN' }, baru)).toBeNull();
  });
});
