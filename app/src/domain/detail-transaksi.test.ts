import { detailDateTime, itemAmount, itemNotes, itemTitle, paymentLabel, remainingDebt, roundingIncluded, type DetailItem } from './detail-transaksi';

// Contoh §2.9: Kopi ABC 13 pcs grosir untuk semua, harga sendiri (diskon item 500)
const kopi: DetailItem = { productName: 'Kopi ABC', unit: 'pcs', qty: 13, calcMethod: 'semua', isCustomPrice: true, normalPrice: 26000, calcPrice: 23500, finalPrice: 23000, itemDiscount: 500, roundingDiff: 100 };
const telur: DetailItem = { productName: 'Telur Ayam', unit: 'kg', qty: 600, calcMethod: 'sisa', isCustomPrice: false, normalPrice: 19500, calcPrice: 19000, finalPrice: 19000, itemDiscount: 0, roundingDiff: 300 };
const gula: DetailItem = { productName: 'Gula Pasir', unit: 'kg', qty: 1000, calcMethod: 'sisa', isCustomPrice: false, normalPrice: 17000, calcPrice: 17000, finalPrice: 17000, itemDiscount: 0, roundingDiff: 0 };

describe('Item di Detail Transaksi (§2.9)', () => {
  it('judul "Nama · jumlah" dan harga sebelum diskon item', () => {
    expect(itemTitle(kopi)).toBe('Kopi ABC · 13 pcs');
    expect(itemTitle(telur)).toBe('Telur Ayam · 600 g');
    expect(itemTitle(gula)).toBe('Gula Pasir · 1 kg');
    expect(itemAmount(kopi)).toBe(23500);
  });
  it('keterangan berurutan: cara hitung non-bawaan, Harga eceran, Diskon (contoh §2.9)', () => {
    expect(itemNotes(kopi, 'sisa')).toEqual([{ label: 'grosir untuk semua' }, { label: 'Harga eceran: Rp26.000' }, { label: 'Diskon', amount: '−Rp500' }]);
    expect(itemNotes(telur, 'sisa')).toEqual([{ label: 'Harga eceran: Rp19.500' }]);
    expect(itemNotes(gula, 'sisa')).toEqual([]);
    // Bawaan toko "grosir untuk semua": item "sisa" yang diberi label
    expect(itemNotes(gula, 'semua')).toEqual([{ label: 'harga paket + sisanya eceran' }]);
  });
  it('"termasuk pembulatan" = jumlah selisih pembulatan item; 0 → tidak tampil', () => {
    expect(roundingIncluded([kopi, telur, gula])).toBe('termasuk pembulatan +Rp400');
    expect(roundingIncluded([gula])).toBeNull();
    expect(roundingIncluded([{ roundingDiff: -200 }])).toBe('termasuk pembulatan −Rp200');
  });
});

describe('Hutang di Detail Transaksi', () => {
  const at = new Date(2026, 9, 9, 17, 42);
  it('baris riwayat pembayaran (contoh §2.9: "09/10 DP (Tunai)")', () => {
    expect(paymentLabel({ paidAt: at, amount: 20000, method: 'TUNAI', kind: 'DP', status: 'VALID' })).toBe('09/10 DP (Tunai)');
    expect(paymentLabel({ paidAt: new Date(2026, 9, 15), amount: 5000, method: 'QRIS', kind: 'CICILAN', status: 'DIBATALKAN' })).toBe('15/10 Cicilan (QRIS) · dibatalkan');
  });
  it('sisa hutang = Total − pembayaran sah (contoh §2.9: 57.500 − 20.000 = 37.500)', () => {
    expect(remainingDebt(57500, [{ amount: 20000, status: 'VALID' }, { amount: 5000, status: 'DIBATALKAN' }])).toBe(37500);
  });
  it('tanggal "09 Okt 2026 · 17:42"', () => {
    expect(detailDateTime(at)).toBe('09 Okt 2026 · 17:42');
  });
});
