import { cashIn, receivableAt, type CashPayment, type CashTransaction } from './arus-kas';
import type { PurchaseRow } from './arus-kas-keluar';
import { cashEntryProblem, cashEntrySums, cashFlow, isOperating, operatingExpense, otherAccount, transferProblem, type CashEntry, type CashEntryInput } from './catatan-kas';

const d = (day: number, h = 10) => new Date(2026, 9, day, h);
const entry = (kind: CashEntry['kind'], category: CashEntry['category'], amount: number, day: number, extra: Partial<CashEntry> = {}): CashEntry => ({
  kind,
  category,
  account: 'TUNAI',
  amount,
  date: d(day),
  status: 'VALID',
  ...extra,
});

describe('Catat Pengeluaran / Pemasukan: pemeriksaan form', () => {
  const now = d(10, 15);
  const ok: CashEntryInput = { kind: 'PENGELUARAN', category: 'LISTRIK_AIR', amount: 200000, date: d(10, 0), note: '' };

  it('isian lengkap boleh disimpan; tanggal hari ini (jam berapa pun) boleh', () => {
    expect(cashEntryProblem(ok, now)).toBeNull();
    expect(cashEntryProblem({ ...ok, date: d(10, 23) }, now)).toBeNull();
  });

  it('setiap kekurangan dijelaskan di kolomnya (jangan pernah diam)', () => {
    expect(cashEntryProblem({ ...ok, category: null }, now)).toEqual({ field: 'category', message: 'Pilih kategori dulu.' });
    expect(cashEntryProblem({ ...ok, amount: 0 }, now)?.field).toBe('amount');
    expect(cashEntryProblem({ ...ok, date: null }, now)?.field).toBe('date');
    expect(cashEntryProblem({ ...ok, date: d(11, 0) }, now)).toEqual({ field: 'date', message: 'Tanggal tidak boleh setelah hari ini.' });
  });

  it('kategori harus milik jenis catatannya (Modal hanya untuk pemasukan)', () => {
    expect(cashEntryProblem({ ...ok, category: 'MODAL_AWAL' }, now)?.field).toBe('category');
    expect(cashEntryProblem({ ...ok, kind: 'PEMASUKAN', category: 'MODAL_AWAL' }, now)).toBeNull();
  });

  it('kategori Lainnya wajib berketerangan', () => {
    expect(cashEntryProblem({ ...ok, category: 'LAINNYA', note: '  ' }, now)?.field).toBe('note');
    expect(cashEntryProblem({ ...ok, category: 'LAINNYA', note: 'Servis timbangan' }, now)).toBeNull();
  });
});

describe('Beban Operasional dan Uang Keluar catatan kas', () => {
  const entries = [
    entry('PENGELUARAN', 'LISTRIK_AIR', 200000, 9),
    entry('PENGELUARAN', 'PRIBADI', 100000, 9),
    entry('PENGELUARAN', 'GAJI', 500000, 9, { status: 'DIBATALKAN' }),
    entry('PEMASUKAN', 'MODAL_AWAL', 1000000, 9),
    entry('PENGELUARAN', 'SEWA', 300000, 20),
  ];

  it('keperluan pribadi bukan Beban Operasional; dibatalkan dan di luar periode tidak dihitung', () => {
    expect(isOperating(entries[1])).toBe(false);
    expect(operatingExpense(entries, d(1, 0), d(15, 0))).toBe(200000);
  });

  it('keperluan pribadi tetap tercatat sebagai Uang Keluar; pemasukan = Uang Masuk', () => {
    expect(cashEntrySums(entries, d(1, 0), d(15, 0))).toEqual({ in: { TUNAI: 1000000, QRIS: 0 }, out: { TUNAI: 300000, QRIS: 0 } });
  });
});

describe('Arus Kas per akun (dua kartu, §3.5)', () => {
  const transactions: CashTransaction[] = [
    { id: 'a', createdAt: d(5), status: 'VALID', paymentMethod: 'TUNAI', total: 57500, mdrFee: 0 },
    { id: 'b', createdAt: d(9), status: 'VALID', paymentMethod: 'QRIS', total: 40000, mdrFee: 120 },
    { id: 'c', createdAt: d(9), status: 'VALID', paymentMethod: 'HUTANG', total: 57500, mdrFee: 0 },
  ];
  const payments: CashPayment[] = [{ transactionId: 'c', paidAt: d(9), amount: 20000, method: 'TUNAI', mdrFee: 0, kind: 'DP', status: 'VALID' }];
  const purchases: PurchaseRow[] = [{ productName: 'Gula', reason: 'BARANG_MASUK', source: 'MANUAL', status: 'VALID', totalCost: 30000, cashOutAt: d(9), account: 'TUNAI' }];
  const entries = [entry('PEMASUKAN', 'MODAL_AWAL', 500000, 1), entry('PENGELUARAN', 'PRIBADI', 50000, 9)];
  const input = { transactions, payments, purchases, entries };

  it('Saldo Awal = semua sebelum periode; Saldo Akhir = Awal + Masuk − Keluar; MDR mengurangi Saldo QRIS', () => {
    const { accounts, receivable } = cashFlow(input, d(9, 0), d(10, 0));
    // Kas Tunai: modal 500.000 + penjualan 05/10 57.500 = 557.500; hari ini masuk DP 20.000, keluar Gula 30.000 + pribadi 50.000
    expect(accounts.TUNAI).toEqual({ opening: 557500, in: 20000, out: 80000, closing: 497500 });
    expect(accounts.QRIS).toEqual({ opening: 0, in: 40000, out: 120, closing: 39880 });
    expect(receivable).toBe(37500);
  });

  it('Saldo Akhir satu periode = Saldo Awal periode berikutnya (tanpa selisih)', () => {
    const today = cashFlow(input, d(9, 0), d(10, 0)).accounts;
    const tomorrow = cashFlow(input, d(10, 0), d(11, 0)).accounts;
    expect(tomorrow.TUNAI.opening).toBe(today.TUNAI.closing);
    expect(tomorrow.QRIS.opening).toBe(today.QRIS.closing);
  });

  it('akun pembelian barang mengikuti akun yang dicatat di Barang Masuk (Log Q-319)', () => {
    const viaQris = purchases.map((p) => ({ ...p, account: 'QRIS' as const }));
    const { accounts } = cashFlow({ ...input, purchases: viaQris }, d(9, 0), d(10, 0));
    expect(accounts.TUNAI.out).toBe(50000);
    expect(accounts.QRIS.out).toBe(120 + 30000);
  });

  it('Uang Masuk sebelum periode yang sudah dijumlahkan (openingIn, Log Q-439) memberi hasil sama dengan seluruh riwayat', () => {
    const from = d(9, 0);
    const to = d(10, 0);
    // Cara baru: transaksi lama yang sudah lunas tidak dibaca lagi, sumbangannya ke Saldo Awal datang dari openingIn
    const openingIn = cashIn(transactions, payments, new Date(0), from);
    const subset = { ...input, transactions: transactions.filter((t) => t.id !== 'a'), openingIn };
    expect(cashFlow(subset, from, to)).toEqual(cashFlow(input, from, to));
  });

  it('Saldo Awal catatan kas & Pembelian Barang yang sudah dijumlahkan (Log Q-439) = dari seluruh riwayat', () => {
    const from = d(9, 0);
    const to = d(10, 0);
    // Catatan sebelum periode: modal 500.000 (masuk Tunai) + pindah QRIS → Tunai 25.000 + pengeluaran dibatalkan (tidak dihitung)
    const all = [...entries, entry('PINDAH', null, 25000, 3, { account: 'QRIS', toAccount: 'TUNAI' }), entry('PENGELUARAN', 'LISTRIK_AIR', 9000, 4, { status: 'DIBATALKAN' })];
    const allPurchases = [...purchases, { ...purchases[0], productName: 'Kopi', totalCost: 15000, cashOutAt: d(2), account: 'QRIS' as const }];
    const full = cashFlow({ ...input, entries: all, purchases: allPurchases }, from, to);
    const subset = cashFlow(
      {
        ...input,
        entries: all.filter((e) => e.date >= from && e.date < to),
        purchases: allPurchases.filter((p) => p.cashOutAt !== null && p.cashOutAt >= from && p.cashOutAt < to),
        openingEntries: { in: { TUNAI: 525000, QRIS: 0 }, out: { TUNAI: 0, QRIS: 25000 } },
        openingPurchases: { TUNAI: 0, QRIS: 15000 },
      },
      from,
      to,
    );
    expect(subset).toEqual(full);
  });

  it('Piutang menjumlahkan pembayaran per transaksi, hanya yang sah dan sebelum akhir periode', () => {
    const more: CashPayment[] = [
      ...payments,
      { transactionId: 'c', paidAt: d(9, 15), amount: 10000, method: 'QRIS', mdrFee: 70, kind: 'CICILAN', status: 'VALID' },
      { transactionId: 'c', paidAt: d(9, 16), amount: 5000, method: 'TUNAI', mdrFee: 0, kind: 'CICILAN', status: 'DIBATALKAN' },
      { transactionId: 'c', paidAt: d(12), amount: 27500, method: 'TUNAI', mdrFee: 0, kind: 'CICILAN', status: 'VALID' },
    ];
    // 57.500 − DP 20.000 − cicilan 10.000 (yang dibatalkan dan yang sesudah akhir periode tidak dihitung)
    expect(receivableAt(transactions, more, d(10, 0))).toBe(27500);
    expect(receivableAt(transactions, more, d(13, 0))).toBe(0);
  });

  it('pembelian dari dua akun dihitung di akunnya masing-masing (Log Q-319)', () => {
    const mixed = [...purchases, { ...purchases[0], productName: 'Kopi', totalCost: 10000, account: 'QRIS' as const }];
    const { accounts } = cashFlow({ ...input, purchases: mixed }, d(9, 0), d(10, 0));
    expect(accounts.TUNAI.out).toBe(30000 + 50000);
    expect(accounts.QRIS.out).toBe(120 + 10000);
  });
});

describe('Pindah Uang (Saldo QRIS ↔ Kas Tunai, Q-196)', () => {
  const tarik = entry('PINDAH', null, 500000, 9, { account: 'QRIS', toAccount: 'TUNAI' });
  const setor = entry('PINDAH', null, 100000, 9, { account: 'TUNAI', toAccount: 'QRIS' });

  it('dua arah: akun asal berkurang, akun tujuan bertambah sama besar; total kedua akun tidak berubah', () => {
    const sums = cashEntrySums([tarik, setor], d(1, 0), d(15, 0));
    expect(sums).toEqual({ in: { TUNAI: 500000, QRIS: 100000 }, out: { TUNAI: 100000, QRIS: 500000 } });
    expect(sums.in.TUNAI + sums.in.QRIS).toBe(sums.out.TUNAI + sums.out.QRIS);
  });

  it('bukan Beban Operasional (Laba Rugi tidak berubah); yang dibatalkan tidak dihitung', () => {
    expect(isOperating(tarik)).toBe(false);
    expect(operatingExpense([tarik], d(1, 0), d(15, 0))).toBe(0);
    expect(cashEntrySums([{ ...tarik, status: 'DIBATALKAN' }], d(1, 0), d(15, 0))).toEqual({ in: { TUNAI: 0, QRIS: 0 }, out: { TUNAI: 0, QRIS: 0 } });
  });

  it('di Arus Kas: tarik QRIS jadi tunai lalu belanja tunai tidak membuat Kas Tunai minus', () => {
    const input = {
      transactions: [{ id: 'q', createdAt: d(5), status: 'VALID' as const, paymentMethod: 'QRIS' as const, total: 1000000, mdrFee: 0 }],
      payments: [],
      purchases: [{ productName: 'Beras', reason: 'BARANG_MASUK', source: 'MANUAL' as const, status: 'VALID' as const, totalCost: 400000, cashOutAt: d(9, 11), account: 'TUNAI' as const }],
      entries: [tarik],
    };
    const { accounts } = cashFlow(input, d(9, 0), d(10, 0));
    expect(accounts.TUNAI).toEqual({ opening: 0, in: 500000, out: 400000, closing: 100000 });
    expect(accounts.QRIS).toEqual({ opening: 1000000, in: 0, out: 500000, closing: 500000 });
  });

  it('akun tujuan = akun yang lain; form: nominal dan tanggal wajib, keterangan boleh kosong', () => {
    expect(otherAccount('QRIS')).toBe('TUNAI');
    expect(otherAccount('TUNAI')).toBe('QRIS');
    const now = d(10, 15);
    expect(transferProblem({ amount: 500000, date: d(10, 0) }, now)).toBeNull();
    expect(transferProblem({ amount: 0, date: d(10, 0) }, now)?.field).toBe('amount');
    expect(transferProblem({ amount: 500000, date: d(11, 0) }, now)?.field).toBe('date');
  });
});
