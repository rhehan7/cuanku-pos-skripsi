import type { CashEntry } from './catatan-kas';
import { cashFlow } from './catatan-kas';
import { cashBreakdown, combinedTotals, entryLabel, lineTotal } from './rincian-kas';

const d = (day: number, h = 10) => new Date(2026, 10, day, h);
const e = (extra: Partial<CashEntry>): CashEntry => ({ kind: 'PENGELUARAN', category: 'LISTRIK_AIR', account: 'TUNAI', amount: 100000, date: d(10, 0), status: 'VALID', ...extra });

const input = {
  transactions: [
    { id: 't', createdAt: d(10), status: 'VALID' as const, paymentMethod: 'TUNAI' as const, total: 50000, mdrFee: 0 },
    { id: 'q', createdAt: d(10), status: 'VALID' as const, paymentMethod: 'QRIS' as const, total: 30000, mdrFee: 210 },
    { id: 'h', createdAt: d(9), status: 'VALID' as const, paymentMethod: 'HUTANG' as const, total: 40000, mdrFee: 0 },
  ],
  payments: [{ transactionId: 'h', paidAt: d(10), amount: 15000, method: 'TUNAI' as const, mdrFee: 0, kind: 'CICILAN' as const, status: 'VALID' as const }],
  purchases: [{ productName: 'Gula', reason: 'BARANG_MASUK', source: 'MANUAL' as const, status: 'VALID' as const, totalCost: 20000, cashOutAt: d(10), account: 'TUNAI' as const }],
  entries: [
    e({}),
    e({ category: 'PRIBADI', amount: 25000 }),
    e({ kind: 'PEMASUKAN', category: 'MODAL_AWAL', amount: 300000 }),
    e({ kind: 'PINDAH', category: null, account: 'QRIS', toAccount: 'TUNAI', amount: 10000 }),
    e({ category: 'SEWA', amount: 999999, status: 'DIBATALKAN' }),
  ],
};
const FROM = d(10, 0);
const TO = d(11, 0);

describe('Rincian Uang Masuk / Keluar per akun (L-05, L-06)', () => {
  const b = cashBreakdown(input, FROM, TO);

  it('jumlah tiap akun sama persis dengan kartu Arus Kas Laporan', () => {
    const flow = cashFlow(input, FROM, TO).accounts;
    for (const a of ['TUNAI', 'QRIS'] as const) {
      expect(lineTotal(b[a].in)).toBe(flow[a].in);
      expect(lineTotal(b[a].out)).toBe(flow[a].out);
    }
  });

  it('Kas Tunai: penjualan, pembayaran hutang, pemasukan lain, pindah dari QRIS; keluar: pembelian, beban, pribadi', () => {
    expect(b.TUNAI.in.map((l) => [l.label, l.amount])).toEqual([
      ['Penjualan', 50000],
      ['Pembayaran hutang', 15000],
      ['Pemasukan lain', 300000],
      ['Pindah dari Saldo QRIS', 10000],
    ]);
    // Sewa dibatalkan: tidak dihitung, tetap tampil jejaknya di Beban operasional
    expect(b.TUNAI.out.map((l) => [l.label, l.amount])).toEqual([
      ['Pembelian barang', 20000],
      ['Beban operasional', 100000],
      ['Ambil untuk keperluan pribadi', 25000],
    ]);
    expect(b.TUNAI.out[1].entries?.length).toBe(2);
  });

  it('Saldo QRIS: baris Rp0 disembunyikan; Biaya QRIS dan pindah ke Kas Tunai', () => {
    expect(b.QRIS.in.map((l) => l.label)).toEqual(['Penjualan']);
    expect(b.QRIS.out.map((l) => [l.label, l.amount])).toEqual([
      ['Biaya QRIS (MDR)', 210],
      ['Pindah ke Kas Tunai', 10000],
    ]);
  });

  it('Log Q-228 A: uang muka hutang dipisah dari Penjualan, jumlah akun tetap sama dengan Arus Kas', () => {
    const withDp = { ...input, payments: [...input.payments, { transactionId: 'h2', paidAt: d(10), amount: 8000, method: 'QRIS' as const, mdrFee: 56, kind: 'DP' as const, status: 'VALID' as const }] };
    withDp.transactions = [...input.transactions, { id: 'h2', createdAt: d(10), status: 'VALID', paymentMethod: 'HUTANG', total: 20000, mdrFee: 0 }];
    const split = cashBreakdown(withDp, FROM, TO);
    expect(split.QRIS.in.map((l) => [l.label, l.amount])).toEqual([
      ['Penjualan', 30000],
      ['Uang muka hutang', 8000],
    ]);
    expect(lineTotal(split.QRIS.in)).toBe(cashFlow(withDp, FROM, TO).accounts.QRIS.in);
    // Kas Tunai tanpa uang muka: baris Rp0 tidak tampil
    expect(split.TUNAI.in.map((l) => l.label)).not.toContain('Uang muka hutang');
  });

  it('Log Q-234 A: kartu Semua uang masuk = kategori kedua akun, tanpa pindah uang antar akun', () => {
    const c = combinedTotals(b, 'in');
    expect(c.lines.map((l) => [l.label, l.amount])).toEqual([
      ['Penjualan', 80000],
      ['Pembayaran hutang', 15000],
      ['Pemasukan lain', 300000],
    ]);
    expect(c.lines[0].byAccount).toEqual({ TUNAI: 50000, QRIS: 30000 });
    expect(c.total).toBe(395000);
    // Total per akun (Rp365.000 + Rp30.000) termasuk pindah Rp10.000 dari QRIS; gabungannya tidak
    expect(lineTotal(b.TUNAI.in) + lineTotal(b.QRIS.in) - c.total).toBe(10000);
    expect(c.hasTransfers).toBe(true);
  });

  it('Log Q-266: kartu Semua uang keluar = kategori kedua akun, tanpa pindah uang antar akun', () => {
    const c = combinedTotals(b, 'out');
    // Semua pengeluaran contoh dari laci; pindah Rp10.000 keluar dari QRIS tidak dihitung, catatan batal tidak ikut
    expect(c.total).toBe(lineTotal(b.TUNAI.out) + lineTotal(b.QRIS.out) - 10000);
    expect(c.lines.some((l) => l.label.startsWith('Pindah'))).toBe(false);
    expect(c.lines.every((l) => l.byAccount.TUNAI + l.byAccount.QRIS === l.amount)).toBe(true);
    expect(c.hasTransfers).toBe(true);
  });

  it('nama catatan dari kategorinya', () => {
    expect(entryLabel({ kind: 'PENGELUARAN', category: 'TRANSPORT' })).toBe('Transport/Bensin');
    expect(entryLabel({ kind: 'PEMASUKAN', category: 'MODAL_AWAL' })).toBe('Modal / uang awal');
    expect(entryLabel({ kind: 'PINDAH', category: null })).toBe('Pindah uang');
  });
});
