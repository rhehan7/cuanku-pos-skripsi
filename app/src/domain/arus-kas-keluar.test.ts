import { purchaseOut, type PurchaseRow } from './arus-kas-keluar';

const at = (d: number, h = 10) => new Date(2026, 8, d, h);
const masuk = (productName: string, totalCost: number, day: number, extra: Partial<PurchaseRow> = {}): PurchaseRow => ({
  productName,
  reason: 'BARANG_MASUK',
  source: 'MANUAL',
  status: 'VALID',
  totalCost,
  cashOutAt: at(day),
  account: 'TUNAI',
  ...extra,
});
const ROWS: PurchaseRow[] = [
  masuk('Kopi', 200000, 7, { source: 'RIWAYAT_BELANJA' }),
  masuk('Gula', 250000, 7, { source: 'RIWAYAT_BELANJA' }),
  masuk('Telur', 400000, 7, { source: 'RIWAYAT_BELANJA' }),
  masuk('Kopi', 50000, 7),
  masuk('Beras', 300000, 8),
  // Tidak dihitung: dibatalkan, stok awal produk baru, kerusakan (bukan pembelian), di luar periode
  masuk('Teh', 99000, 8, { status: 'DIBATALKAN' }),
  { productName: 'Sabun', reason: 'STOK_AWAL', source: 'PRODUK_BARU', status: 'VALID', totalCost: null, cashOutAt: null, account: 'TUNAI' },
  { productName: 'Kopi', reason: 'BARANG_RUSAK', source: 'MANUAL', status: 'VALID', totalCost: null, cashOutAt: null, account: 'TUNAI' },
  masuk('Minyak', 70000, 30),
];
const FROM = new Date(2026, 8, 1);
const TO = new Date(2026, 8, 30);

describe('Pembelian Barang (Uang Keluar §3.5)', () => {
  it('Σ Total Biaya Barang Masuk sah di periode; stok awal, dibatalkan, bukan pembelian, di luar periode tidak dihitung', () => {
    expect(purchaseOut(ROWS, FROM, TO)).toBe(200000 + 250000 + 400000 + 50000 + 300000);
  });

  it('batas periode: awal termasuk, akhir tidak', () => {
    expect(purchaseOut([masuk('A', 1000, 1, { cashOutAt: FROM })], FROM, TO)).toBe(1000);
    expect(purchaseOut([masuk('A', 1000, 30, { cashOutAt: TO })], FROM, TO)).toBe(0);
  });
});

describe('Pembelian Barang per akun (Log Q-319)', () => {
  it('akun: hanya Barang Masuk dari akun itu; tanpa akun: semua', () => {
    const rows = [masuk('Gula', 30000, 7), masuk('Kopi', 10000, 7, { account: 'QRIS' })];
    const from = at(7, 0);
    const to = at(8, 0);
    expect(purchaseOut(rows, from, to, 'TUNAI')).toBe(30000);
    expect(purchaseOut(rows, from, to, 'QRIS')).toBe(10000);
    expect(purchaseOut(rows, from, to)).toBe(40000);
  });
});
