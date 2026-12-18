import { cashIn, receivableAt, type CashPayment, type CashTransaction } from './arus-kas';

const d = (day: number, h = 10) => new Date(2026, 9, day, h);
const tx = (id: string, day: number, method: CashTransaction['paymentMethod'], total: number, extra: Partial<CashTransaction> = {}): CashTransaction => ({
  id,
  createdAt: d(day),
  status: 'VALID',
  paymentMethod: method,
  total,
  mdrFee: 0,
  ...extra,
});
const pay = (transactionId: string, day: number, amount: number, extra: Partial<CashPayment> = {}): CashPayment => ({
  transactionId,
  paidAt: d(day, 12),
  amount,
  method: 'TUNAI',
  mdrFee: 0,
  kind: 'CICILAN',
  status: 'VALID',
  ...extra,
});

// 09/10: Tunai 57.500, QRIS 40.000 (MDR 120), Hutang Budi 57.500 DP 20.000 Tunai; 15/10: Budi bayar 37.500 QRIS (MDR 113)
const txs = [tx('a', 9, 'TUNAI', 57500), tx('b', 9, 'QRIS', 40000, { mdrFee: 120 }), tx('c', 9, 'HUTANG', 57500), tx('x', 9, 'TUNAI', 10000, { status: 'DIBATALKAN' })];
const pays = [pay('c', 9, 20000, { kind: 'DP' }), pay('c', 15, 37500, { method: 'QRIS', mdrFee: 113 })];

describe('Uang Masuk per akun (§3.5)', () => {
  it('hari transaksi: Penjualan Kas Tunai = Tunai + DP, Saldo QRIS = QRIS; dibatalkan tidak dihitung', () => {
    const c = cashIn(txs, pays, d(9, 0), d(10, 0));
    expect(c.sales).toEqual({ TUNAI: 77500, QRIS: 40000 });
    // DP tetap bagian dari Penjualan; jumlahnya juga tersedia terpisah (Rincian Uang Masuk pilihan A, Log Q-228)
    expect(c.downPayments).toEqual({ TUNAI: 20000, QRIS: 0 });
    expect(c.debtPayments).toEqual({ TUNAI: 0, QRIS: 0 });
    expect(c.mdr).toBe(120);
  });
  it('hari pelunasan: kategori Pembayaran hutang (bukan penjualan baru), MDR dari nominal bayar', () => {
    const c = cashIn(txs, pays, d(15, 0), d(16, 0));
    expect(c.sales).toEqual({ TUNAI: 0, QRIS: 0 });
    expect(c.debtPayments).toEqual({ TUNAI: 0, QRIS: 37500 });
    expect(c.mdr).toBe(113);
  });
  it('transaksi hutang dibatalkan: pembayarannya ikut keluar', () => {
    const cancelled = txs.map((t) => (t.id === 'c' ? { ...t, status: 'DIBATALKAN' as const } : t));
    const c = cashIn(cancelled, pays, d(1, 0), d(31, 0));
    expect(c.sales.TUNAI).toBe(57500);
    expect(c.debtPayments.QRIS).toBe(0);
  });
});

describe('Piutang per akhir periode (§3.5)', () => {
  it('sesudah DP: 37.500; sesudah lunas: 0; sebelum transaksi: 0', () => {
    expect(receivableAt(txs, pays, d(10, 0))).toBe(37500);
    expect(receivableAt(txs, pays, d(16, 0))).toBe(0);
    expect(receivableAt(txs, pays, d(8, 0))).toBe(0);
  });
  it('pembayaran dibatalkan tidak mengurangi piutang; transaksi dibatalkan tidak dihitung', () => {
    expect(receivableAt(txs, [pay('c', 9, 20000, { kind: 'DP', status: 'DIBATALKAN' })], d(10, 0))).toBe(57500);
    expect(receivableAt([tx('c', 9, 'HUTANG', 57500, { status: 'DIBATALKAN' })], [], d(10, 0))).toBe(0);
  });
});
