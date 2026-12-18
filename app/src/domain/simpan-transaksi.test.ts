import type { PricePackage, PriceSettings } from './harga-paket';
import type { StoredProduct } from './produk-edit';
import { buildPayment, cartSaleLines, clockBehind, composeSale, nextTransactionNumber, PaymentInvalidError, transactionNumberPrefix } from './simpan-transaksi';

const now = new Date(2026, 9, 9, 17, 42);

describe('Pembayaran yang disimpan (§2.6, §2.7)', () => {
  it('Tunai: Uang Diterima dan Kembalian disimpan, Uang Masuk Kas Tunai sebesar Total (bukan uang diterima), Lunas', () => {
    const p = buildPayment(57500, { method: 'TUNAI', received: 100000 }, 0.3, now);
    expect(p).toMatchObject({ paymentMethod: 'TUNAI', cashReceived: 100000, changeAmount: 42500, mdrFee: 0, paymentStatus: 'LUNAS', receivable: 0 });
    expect(p.paidOffAt).toBe(now);
    expect(p.cashIn).toEqual({ TUNAI: 57500, QRIS: 0 });
  });

  it('Tunai uang pas: Kembalian 0', () => {
    expect(buildPayment(57500, { method: 'TUNAI', received: 57500 }, 0, now).changeAmount).toBe(0);
  });

  it('Tunai kurang → ditolak', () => {
    expect(() => buildPayment(57500, { method: 'TUNAI', received: 50000 }, 0, now)).toThrow(PaymentInvalidError);
  });

  it('QRIS: Biaya MDR dari Total (contoh §2.6: 57.500 × 0,3% = 173), Uang Masuk Saldo QRIS sebesar Total', () => {
    const p = buildPayment(57500, { method: 'QRIS' }, 0.3, now);
    expect(p).toMatchObject({ paymentMethod: 'QRIS', cashReceived: null, changeAmount: null, mdrFee: 173, paymentStatus: 'LUNAS' });
    expect(p.cashIn).toEqual({ TUNAI: 0, QRIS: 57500 });
  });

  it('QRIS dengan MDR 0 → biaya 0', () => {
    expect(buildPayment(57500, { method: 'QRIS' }, 0, now).mdrFee).toBe(0);
  });

  it('Hutang tanpa uang muka: seluruh Total jadi Piutang, tanpa baris pembayaran, Belum lunas', () => {
    const p = buildPayment(57500, { method: 'HUTANG', customerId: 'c1', paidNow: 0, paidWith: 'TUNAI' }, 0.3, now);
    expect(p).toMatchObject({ paymentMethod: 'HUTANG', paymentStatus: 'BELUM_LUNAS', paidOffAt: null, downPayment: null, receivable: 57500, mdrFee: 0 });
    expect(p.cashIn).toEqual({ TUNAI: 0, QRIS: 0 });
  });

  it('Hutang dengan uang muka Tunai (mockup §2.6: 57.500 − 20.000 = sisa 37.500)', () => {
    const p = buildPayment(57500, { method: 'HUTANG', customerId: 'c1', paidNow: 20000, paidWith: 'TUNAI' }, 0.3, now);
    expect(p.downPayment).toEqual({ amount: 20000, method: 'TUNAI', mdrFee: 0 });
    expect(p.cashIn).toEqual({ TUNAI: 20000, QRIS: 0 });
    expect(p.receivable).toBe(37500);
  });

  it('Hutang dengan uang muka QRIS: MDR dari nominal DP, disimpan di baris DP (bukan di transaksi)', () => {
    const p = buildPayment(57500, { method: 'HUTANG', customerId: 'c1', paidNow: 20000, paidWith: 'QRIS' }, 0.3, now);
    expect(p.downPayment).toEqual({ amount: 20000, method: 'QRIS', mdrFee: 60 });
    expect(p.mdrFee).toBe(0);
    expect(p.cashIn).toEqual({ TUNAI: 0, QRIS: 20000 });
  });

  it('Hutang tanpa pelanggan atau uang muka ≥ Total → ditolak', () => {
    expect(() => buildPayment(57500, { method: 'HUTANG', customerId: null, paidNow: 0, paidWith: 'TUNAI' }, 0, now)).toThrow(PaymentInvalidError);
    expect(() => buildPayment(57500, { method: 'HUTANG', customerId: 'c1', paidNow: 57500, paidWith: 'TUNAI' }, 0, now)).toThrow(PaymentInvalidError);
  });
});

describe('Nomor transaksi TRX-YYMMDD-NNNN (§2.7)', () => {
  it('awalan dari tanggal jam HP', () => {
    expect(transactionNumberPrefix(now)).toBe('TRX-261009-');
    expect(transactionNumberPrefix(new Date(2027, 0, 3))).toBe('TRX-270103-');
  });

  it('transaksi pertama hari itu = 0001', () => {
    expect(nextTransactionNumber(now, [])).toBe('TRX-261009-0001');
  });

  it('urutan = nomor terbesar + 1 (bukan jumlah baris), nomor hari lain diabaikan', () => {
    expect(nextTransactionNumber(now, ['TRX-261009-0011', 'TRX-261009-0003', 'TRX-261008-0040'])).toBe('TRX-261009-0012');
  });

  it('ada nomor terlewat → tetap tidak kembar', () => {
    expect(nextTransactionNumber(now, ['TRX-261009-0001', 'TRX-261009-0005'])).toBe('TRX-261009-0006');
  });

  it('lebih dari 9999 sehari → 5 digit', () => {
    expect(nextTransactionNumber(now, ['TRX-261009-9999'])).toBe('TRX-261009-10000');
  });

  it('nomor berekor bukan angka diabaikan', () => {
    expect(nextTransactionNumber(now, ['TRX-261009-ABCD'])).toBe('TRX-261009-0001');
  });
});

describe('Jam HP mundur (Log Q-101)', () => {
  it('lebih awal dari transaksi terakhir → true; sama atau sesudahnya → false; belum ada transaksi → false', () => {
    expect(clockBehind(new Date(2026, 9, 9, 17, 0), now)).toBe(true);
    expect(clockBehind(now, now)).toBe(false);
    expect(clockBehind(new Date(2026, 9, 10), now)).toBe(false);
    expect(clockBehind(now, null)).toBe(false);
  });
});

// Contoh E.4 (§2.7): Kopi 13 pcs grosir semua harga sendiri 23.000 + Telur 600 g, Diskon tambahan 2.000 → Total 40.000
const KOPI_PKGS: PricePackage[] = [
  { size: 10, price: 18000 },
  { size: 50, price: 85000 },
];
const TELUR_PKGS: PricePackage[] = [
  { size: 250, price: 8000 },
  { size: 500, price: 15500 },
  { size: 2000, price: 61000 },
];
const ITEM_ATAS: PriceSettings = { rounding: 'item', direction: 'atas', defaultMode: 'sisa' };
const product = (id: string, name: string, unit: 'pcs' | 'kg', price: number, stock: number, inventoryValue: number, packages: PricePackage[]): StoredProduct => ({
  id,
  name,
  categoryId: 'c',
  unit,
  price,
  minStock: 0,
  barcode: null,
  stock,
  inventoryValue,
  lastPurchasePrice: null,
  packages,
  hasStockHistory: true,
});
const products = new Map([
  ['kopi', product('kopi', 'Kopi ABC Susu', 'pcs', 2000, 25, 43_750_000, KOPI_PKGS)],
  ['telur', product('telur', 'Telur Ayam', 'kg', 30500, 4500, 119_250_000, TELUR_PKGS)],
]);
const find = (id: string) => products.get(id) ?? null;
const cart = {
  items: [
    { productId: 'kopi', qty: 13, mode: 'semua' as const, customPrice: 23000 },
    { productId: 'telur', qty: 600, mode: 'sisa' as const },
  ],
  extraDiscount: 2000,
  updatedAt: '',
};

describe('Susun transaksi dari keranjang (dipakai versi HP dan web)', () => {
  const sale = cartSaleLines(cart, find)!;
  const compose = (payment: Parameters<typeof composeSale>[0]['payment'], numbersToday: string[] = []) =>
    composeSale({ lines: sale.lines, extraDiscount: 2000, settings: ITEM_ATAS, stock: sale.stock, payment, mdrPercent: 0, now, numbersToday });

  it('keranjang kosong atau produk sudah dihapus → tidak bisa disimpan', () => {
    expect(cartSaleLines({ items: [], updatedAt: '' }, find)).toBeNull();
    expect(cartSaleLines({ items: [{ productId: 'hilang', qty: 1, mode: 'sisa' }], updatedAt: '' }, find)).toBeNull();
  });

  it('contoh E.4 Tunai 50.000: Total 40.000, Kembalian 10.000, HPP 38.650, Keuntungan 1.350, nomor berikutnya', () => {
    const r = compose({ method: 'TUNAI', received: 50000 }, ['TRX-261009-0011']);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.record).toMatchObject({ total: 40000, totalHpp: 38650, profit: 1350 });
    expect(r.payment).toMatchObject({ changeAmount: 10000, paymentStatus: 'LUNAS' });
    expect(r.number).toBe('TRX-261009-0012');
    expect(r.stockAfter.get('kopi')?.stock).toBe(12);
  });

  it('stok kurang → ditolak dengan produknya, sebelum ada yang ditulis', () => {
    const low = cartSaleLines(cart, (id) => (id === 'telur' ? { ...products.get('telur')!, stock: 500 } : find(id)))!;
    const r = composeSale({ lines: low.lines, extraDiscount: 2000, settings: ITEM_ATAS, stock: low.stock, payment: { method: 'TUNAI', received: 50000 }, mdrPercent: 0, now, numbersToday: [] });
    expect(r).toEqual({ ok: false, reason: 'stock', productId: 'telur' });
  });

  it('pembayaran tidak sah → ditolak dengan alasannya', () => {
    expect(compose({ method: 'TUNAI', received: 30000 })).toMatchObject({ ok: false, reason: 'payment' });
    expect(compose({ method: 'HUTANG', customerId: null, paidNow: 0, paidWith: 'TUNAI' })).toMatchObject({ ok: false, reason: 'payment' });
  });

  it('Hutang dengan uang muka: sisa jadi Piutang', () => {
    const r = compose({ method: 'HUTANG', customerId: 'budi', paidNow: 15000, paidWith: 'TUNAI' });
    expect(r.ok && r.payment.receivable).toBe(25000);
  });
});
