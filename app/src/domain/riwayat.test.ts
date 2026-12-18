import { dateTimeShort, dayTitle, filterRange, groupByDay, matchesFilter, matchesQuery, periodRange, rowLabel, showFilter, summaryText, type HistoryRow } from './riwayat';

// Minggu, 8 November 2026 pukul 17.00
const now = new Date(2026, 10, 8, 17, 0);
const row = (id: string, at: Date, extra: Partial<HistoryRow> = {}): HistoryRow => ({
  id,
  number: `TRX-${id}`,
  createdAt: at,
  customerName: null,
  total: 10000,
  status: 'VALID',
  paymentMethod: 'TUNAI',
  paymentStatus: 'LUNAS',
  ...extra,
});

describe('Periode (jam HP)', () => {
  it('hari ini, kemarin, 7 hari, minggu ini (mulai Senin), bulan ini', () => {
    expect(periodRange('hari-ini', now)).toEqual({ from: new Date(2026, 10, 8), to: new Date(2026, 10, 9) });
    expect(periodRange('kemarin', now)).toEqual({ from: new Date(2026, 10, 7), to: new Date(2026, 10, 8) });
    expect(periodRange('7-hari', now)).toEqual({ from: new Date(2026, 10, 2), to: new Date(2026, 10, 9) });
    expect(periodRange('minggu-ini', now)).toEqual({ from: new Date(2026, 10, 2), to: new Date(2026, 10, 9) });
    expect(periodRange('minggu-ini', new Date(2026, 10, 9, 8))).toEqual({ from: new Date(2026, 10, 9), to: new Date(2026, 10, 10) });
    expect(periodRange('bulan-ini', now)).toEqual({ from: new Date(2026, 10, 1), to: new Date(2026, 10, 9) });
  });
  it('awal bulan: kemarin = hari terakhir bulan lalu', () => {
    expect(periodRange('kemarin', new Date(2026, 11, 1, 9))).toEqual({ from: new Date(2026, 10, 30), to: new Date(2026, 11, 1) });
  });
});

describe('Pilih periode di Riwayat (Log Q-197 g)', () => {
  const now = new Date(2026, 10, 10, 15);
  it('awal Tanggal Mulai sampai akhir Tanggal Akhir; tanpa tanggal → Hari ini', () => {
    expect(filterRange({ period: 'pilih', custom: { start: '2026-10-28', end: '2026-11-02' } }, now)).toEqual({ from: new Date(2026, 9, 28), to: new Date(2026, 10, 3) });
    expect(filterRange({ period: 'pilih', custom: null }, now)).toEqual(periodRange('hari-ini', now));
    expect(filterRange({ period: 'bulan-ini' }, now)).toEqual(periodRange('bulan-ini', now));
    // Periode aktif Loyalitas (Log Q-279): rentang periodenya, sampai akhir Tanggal Selesai; tanpa rentang = Hari ini
    expect(filterRange({ period: 'periode-aktif', custom: { start: '2026-11-01', end: '2027-01-31' } }, now)).toEqual({ from: new Date(2026, 10, 1), to: new Date(2027, 1, 1) });
    expect(filterRange({ period: 'periode-aktif', custom: null }, now)).toEqual(periodRange('hari-ini', now));
  });

  it('baris di luar rentang pilihan tidak cocok', () => {
    const row = { id: 'a', number: 'TRX-261103-0001', createdAt: new Date(2026, 10, 3, 9), customerName: null, total: 1000, status: 'VALID' as const, paymentMethod: 'TUNAI' as const, paymentStatus: 'LUNAS' as const };
    expect(matchesFilter(row, { period: 'pilih', custom: { start: '2026-11-01', end: '2026-11-03' }, query: '' }, now)).toBe(true);
    expect(matchesFilter(row, { period: 'pilih', custom: { start: '2026-11-01', end: '2026-11-02' }, query: '' }, now)).toBe(false);
  });
});

describe('Cari dan saring (§2.8)', () => {
  it('cari nama pelanggan atau nomor, tanpa membedakan huruf besar/kecil', () => {
    expect(matchesQuery({ customerName: 'Budi Santoso', number: 'TRX-261108-0001' }, 'budi')).toBe(true);
    expect(matchesQuery({ customerName: null, number: 'TRX-261108-0001' }, '0001')).toBe(true);
    expect(matchesQuery({ customerName: 'Siti', number: 'TRX-261108-0001' }, 'budi')).toBe(false);
    expect(matchesQuery({ customerName: 'Siti', number: 'X' }, '  ')).toBe(true);
    // Nomor: huruf kecil, tanpa "-", atau pakai spasi tetap cocok (Log Q-156)
    const n = { customerName: null, number: 'TRX-261108-0001' };
    expect(['trx', 'TRX-261108', 'trx2611080001', 'TRX 261108 0001', '2611080001', '8-0001'].every((q) => matchesQuery(n, q))).toBe(true);
    expect(matchesQuery(n, 'trx-261108-0002')).toBe(false);
    // Tanda baca saja tidak mencocokkan semua nomor
    expect(matchesQuery(n, '--')).toBe(false);
  });
  it('periode + status + cara bayar + status pembayaran', () => {
    const today = row('a', new Date(2026, 10, 8, 9));
    const yesterday = row('b', new Date(2026, 10, 7, 20));
    const debt = row('c', new Date(2026, 10, 8, 10), { paymentMethod: 'HUTANG', paymentStatus: 'BELUM_LUNAS' });
    const cancelled = row('d', new Date(2026, 10, 8, 11), { status: 'DIBATALKAN' });
    const base = { period: 'hari-ini' as const, query: '' };
    expect([today, yesterday, debt, cancelled].filter((r) => matchesFilter(r, base, now)).map((r) => r.id)).toEqual(['a', 'c', 'd']);
    expect([today, debt, cancelled].filter((r) => matchesFilter(r, { ...base, ...showFilter('belum-lunas') }, now)).map((r) => r.id)).toEqual(['c']);
    expect([today, debt, cancelled].filter((r) => matchesFilter(r, { ...base, ...showFilter('dibatalkan') }, now)).map((r) => r.id)).toEqual(['d']);
    expect([today, debt, cancelled].filter((r) => matchesFilter(r, { ...base, method: 'TUNAI' }, now)).map((r) => r.id)).toEqual(['a', 'd']);
  });
});

describe('Tampilan baris', () => {
  it('label: Tunai tanpa label, QRIS, Hutang · Belum lunas / Lunas, Dibatalkan menggantikan label cara bayar', () => {
    expect(rowLabel({ status: 'VALID', paymentMethod: 'TUNAI', paymentStatus: 'LUNAS' })).toBeNull();
    expect(rowLabel({ status: 'VALID', paymentMethod: 'QRIS', paymentStatus: 'LUNAS' })).toBe('QRIS');
    expect(rowLabel({ status: 'VALID', paymentMethod: 'HUTANG', paymentStatus: 'BELUM_LUNAS' })).toBe('Hutang · Belum lunas');
    expect(rowLabel({ status: 'VALID', paymentMethod: 'HUTANG', paymentStatus: 'LUNAS' })).toBe('Hutang · Lunas');
    expect(rowLabel({ status: 'DIBATALKAN', paymentMethod: 'HUTANG', paymentStatus: 'BELUM_LUNAS' })).toBe('Dibatalkan');
  });
  it('judul hari: Hari ini / Kemarin / tanggal panjang; tanggal singkat versi spesifikasi', () => {
    expect(dayTitle(new Date(2026, 10, 8, 9), now)).toBe('Hari ini · Minggu, 8 November 2026');
    expect(dayTitle(new Date(2026, 10, 7, 9), now)).toBe('Kemarin · Sabtu, 7 November 2026');
    expect(dayTitle(new Date(2026, 10, 2, 9), now)).toBe('Senin, 2 November 2026');
    expect(dateTimeShort(new Date(2026, 9, 9, 17, 42))).toBe('09 Okt · 17:42');
  });
  it('dikelompokkan per hari, urutan baris tetap', () => {
    const items = groupByDay([row('a', new Date(2026, 10, 8, 12)), row('b', new Date(2026, 10, 8, 9)), row('c', new Date(2026, 10, 7, 20))], now);
    expect(items.map((i) => (i.kind === 'day' ? i.title.split(' · ')[0] : i.row.id))).toEqual(['Hari ini', 'a', 'b', 'Kemarin', 'c']);
  });
  it('halaman berikutnya: hari yang sama dengan baris terakhir sebelumnya tanpa judul lagi', () => {
    const last = row('b', new Date(2026, 10, 8, 9));
    const next = groupByDay([row('c', new Date(2026, 10, 8, 8)), row('d', new Date(2026, 10, 7, 20))], now, last);
    expect(next.map((i) => (i.kind === 'day' ? i.title.split(' · ')[0] : i.row.id))).toEqual(['c', 'Kemarin', 'd']);
  });
  it('ringkasan: jumlah + total sah; hanya dibatalkan → jumlahnya saja', () => {
    expect(summaryText(12, 540000, false)).toBe('12 transaksi · Rp540.000');
    expect(summaryText(3, 0, true)).toBe('3 transaksi dibatalkan');
  });
});
