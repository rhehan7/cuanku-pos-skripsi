import { allocatePayment, customerDebts, debtQuickAmounts, debtInfo, debtPaymentAllowed, debtReminderMessage, debtState, payOffAll, paymentLabel, refundCuts, totalDebt, type DebtTransaction } from './hutang';

const tx = (id: string, customerId: string | null, day: number, total: number, extra: Partial<DebtTransaction> = {}): DebtTransaction => ({
  id,
  number: `TRX-2610${String(day).padStart(2, '0')}-0001`,
  customerId,
  createdAt: new Date(2026, 9, day, 10),
  total,
  status: 'VALID',
  paymentMethod: 'HUTANG',
  ...extra,
});

// Contoh spesifikasi §2.12: Budi 02/10 Rp15.000 (belum dibayar) + 09/10 Rp57.500 dengan DP 20.000 → sisa 52.500
const transactions = [
  tx('t1', 'budi', 2, 15000),
  tx('t2', 'budi', 9, 57500),
  tx('t3', 'siti', 5, 18000),
  tx('t4', 'siti', 6, 10000),
  tx('t5', 'andi', 7, 30000, { status: 'DIBATALKAN' }),
  tx('t6', 'andi', 7, 25000, { paymentMethod: 'TUNAI' }),
];
const payments = [
  { transactionId: 't2', amount: 20000, status: 'VALID' as const },
  { transactionId: 't4', amount: 10000, status: 'VALID' as const },
  { transactionId: 't3', amount: 5000, status: 'DIBATALKAN' as const },
];

describe('Uang hutang yang dikembalikan saat Edit (§2.10, audit A5)', () => {
  const paid = [
    { id: 'dp', amount: 20000 },
    { id: 'cicil1', amount: 30000 },
    { id: 'cicil2', amount: 10000 },
  ];
  it('kelebihan dipotong dari pembayaran terbaru, sisanya tepat sama dengan Total baru', () => {
    expect(refundCuts(paid, 40000)).toEqual([
      { id: 'cicil2', kept: 0 },
      { id: 'cicil1', kept: 20000 },
    ]);
    expect(refundCuts(paid, 50000)).toEqual([{ id: 'cicil2', kept: 0 }]);
    expect(refundCuts(paid, 5000).at(-1)).toEqual({ id: 'dp', kept: 5000 });
  });
  it('pembayaran belum melebihi Total: tidak ada yang berubah', () => {
    expect(refundCuts(paid, 60000)).toEqual([]);
    expect(refundCuts(paid, 90000)).toEqual([]);
    expect(refundCuts([], 5000)).toEqual([]);
  });
});

describe('Sisa hutang satu transaksi (§2.12, Edit §2.10)', () => {
  it('Total − pembayaran sah; pembayaran dibatalkan tidak dihitung', () => {
    expect(debtState(57500, [{ amount: 20000, status: 'VALID' }, { amount: 5000, status: 'DIBATALKAN' }])).toEqual({ paid: 20000, remaining: 37500, overpaid: 0, status: 'BELUM_LUNAS' });
  });
  it('sisa 0 → Lunas', () => {
    expect(debtState(15000, [{ amount: 15000, status: 'VALID' }]).status).toBe('LUNAS');
  });
  it('Total dikecilkan lewat Edit di bawah yang sudah dibayar → Lunas, kelebihan dikembalikan', () => {
    expect(debtState(40000, [{ amount: 50000, status: 'VALID' }])).toEqual({ paid: 50000, remaining: 0, overpaid: 10000, status: 'LUNAS' });
  });
});

describe('Daftar hutang pelanggan (§2.12)', () => {
  const debts = customerDebts(transactions, payments);
  it('hanya pelanggan yang masih punya sisa, dari sisa terbesar; dibatalkan, Tunai, dan lunas tidak dihitung', () => {
    expect(debts.map((d) => [d.customerId, d.remaining])).toEqual([
      ['budi', 52500],
      ['siti', 18000],
    ]);
  });
  it('transaksi belum lunas dari yang paling lama', () => {
    expect(debts[0].open.map((d) => [d.transaction.id, d.remaining])).toEqual([
      ['t1', 15000],
      ['t2', 37500],
    ]);
  });
  it('Total semua hutang', () => {
    expect(totalDebt(debts)).toBe(70500);
  });
  it('[Lunasi semua]: satu pembayaran sebesar sisa per transaksi', () => {
    expect(payOffAll(debts[0])).toEqual([
      { transactionId: 't1', amount: 15000 },
      { transactionId: 't2', amount: 37500 },
    ]);
  });
  it('pesan pengingat WhatsApp sesuai contoh spesifikasi', () => {
    expect(debtReminderMessage('Budi Santoso', 'Toko Kelontong Pak Huri', debts[0])).toBe(
      'Halo Budi, ini pengingat dari Toko Kelontong Pak Huri. Sisa hutang Rp52.500 (02/10 Rp15.000, 09/10 Rp37.500). Terima kasih.',
    );
  });
});

describe('Hutang sebelumnya / Total hutang di Pembayaran (§2.6)', () => {
  it('mockup §2.6: sebelumnya 15.000 + sisa transaksi ini 37.500 = Total hutang 52.500', () => {
    expect(debtInfo(15000, 37500)).toEqual({ previous: 15000, total: 52500 });
  });
  it('pelanggan belum punya hutang → baris tidak muncul', () => {
    expect(debtInfo(0, 37500)).toBeNull();
  });
});

describe('Dialog Bayar Hutang (§2.12)', () => {
  it('boleh sebagian, tidak 0, tidak lebih dari sisa', () => {
    expect(debtPaymentAllowed(37500, 10000)).toBe(true);
    expect(debtPaymentAllowed(37500, 37500)).toBe(true);
    expect(debtPaymentAllowed(37500, 0)).toBe(false);
    expect(debtPaymentAllowed(37500, 40000)).toBe(false);
  });
});

describe('Bagi pembayaran dari transaksi paling lama (versi usulan T-17)', () => {
  const budi = customerDebts(transactions, payments)[0]; // 02/10 sisa 15.000, 09/10 sisa 37.500
  it('20.000 → lunasi 02/10 (15.000), sisanya 5.000 ke 09/10', () => {
    expect(allocatePayment(budi, 20000).map((p) => [p.transactionId, p.before, p.amount])).toEqual([
      ['t1', 15000, 15000],
      ['t2', 37500, 5000],
    ]);
  });
  it('kurang dari transaksi pertama → hanya transaksi pertama', () => {
    expect(allocatePayment(budi, 10000).map((p) => [p.transactionId, p.amount])).toEqual([['t1', 10000]]);
  });
  it('sebesar total sisa → semua lunas; 0 → tidak ada', () => {
    expect(allocatePayment(budi, 52500).reduce((s, p) => s + p.amount, 0)).toBe(52500);
    expect(allocatePayment(budi, 0)).toEqual([]);
  });
});

describe('Tombol cepat nominal Bayar Hutang (Log Q-161)', () => {
  it('sampai 3 pecahan lazim di bawah sisa hutang, kecil ke besar', () => {
    expect(debtQuickAmounts(47000)).toEqual([10000, 20000]);
    expect(debtQuickAmounts(246000)).toEqual([50000, 100000, 200000]);
    expect(debtQuickAmounts(50000)).toEqual([10000, 20000]);
    expect(debtQuickAmounts(8000)).toEqual([]);
  });
});

describe('Keterangan pembayaran di Daftar Pembayaran (Log Q-228 A)', () => {
  it('uang muka dan cicilan ke-n (tanda Lunas berupa badge terpisah)', () => {
    expect(paymentLabel({ installment: null })).toBe('Uang muka hutang');
    expect(paymentLabel({ installment: 1 })).toBe('Cicilan ke-1');
    expect(paymentLabel({ installment: 3 })).toBe('Cicilan ke-3');
  });
});
