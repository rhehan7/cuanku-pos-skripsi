import { purchaseCancelPlan, purchaseCancelReason, type PurchaseCancelInput } from './batal-barang-masuk';

const K = 1000; // mili-rupiah

describe('Batalkan Pencatatan Barang Masuk (§3.5, Q-94 B)', () => {
  // Stok 5 senilai Rp5.000 (Harga Modal Rp1.000), Barang Masuk 5 pcs Rp25.000 → stok 10 senilai Rp30.000
  const base: PurchaseCancelInput = { stockNow: 10, valueNow: 30000 * K, qty: 5, totalCost: 25000, stockBefore: 5, valueBefore: 5000 * K, lastPriceBefore: 1000, status: 'VALID', isLatest: true };

  it('tanpa kejadian lain sesudahnya: kembali tepat ke sebelum Barang Masuk, selisih 0', () => {
    expect(purchaseCancelPlan(base)).toEqual({ ok: true, stockAfter: 5, valueAfter: 5000 * K, lastPriceAfter: 1000, difference: 0 });
  });

  it('contoh spesifikasi: sudah terjual 5 pcs (HPP Rp15.000) → stok 0, nilai 0, selisih −Rp10.000 (menambah laba)', () => {
    const r = purchaseCancelPlan({ ...base, qty: 5, stockNow: 5, valueNow: 15000 * K });
    expect(r).toEqual({ ok: true, stockAfter: 0, valueAfter: 0, lastPriceAfter: 1000, difference: -10000 });
  });

  it('sebagian terjual tetapi stok masih cukup: nilai sesudah memakai Harga Modal sebelum Barang Masuk', () => {
    // Terjual 2 pcs dengan Harga Modal rata-rata Rp3.000 (HPP Rp6.000): stok 8 senilai Rp24.000; batal 5 → stok 3 × Rp1.000
    const r = purchaseCancelPlan({ ...base, stockNow: 8, valueNow: 24000 * K });
    expect(r).toEqual({ ok: true, stockAfter: 3, valueAfter: 3000 * K, lastPriceAfter: 1000, difference: 24000 - 25000 - 3000 });
  });

  it('stok sebelumnya 0: Harga Beli Terakhir kembali kosong; stok habis → nilai 0', () => {
    const r = purchaseCancelPlan({ ...base, stockBefore: 0, valueBefore: 0, lastPriceBefore: null, stockNow: 5, valueNow: 25000 * K });
    expect(r).toEqual({ ok: true, stockAfter: 0, valueAfter: 0, lastPriceAfter: null, difference: 0 });
  });

  it('ditolak: sudah dibatalkan, bukan Barang Masuk terakhir, stok kurang — masing-masing dijelaskan', () => {
    expect(purchaseCancelPlan({ ...base, status: 'DIBATALKAN' })).toEqual({ ok: false, block: 'sudah-batal' });
    expect(purchaseCancelPlan({ ...base, isLatest: false })).toEqual({ ok: false, block: 'bukan-terakhir' });
    expect(purchaseCancelPlan({ ...base, stockNow: 4 })).toEqual({ ok: false, block: 'stok-kurang' });
    expect(purchaseCancelReason('bukan-terakhir', 'Gula')).toContain('Koreksi Stok');
    expect(purchaseCancelReason('bukan-terakhir', 'Gula')).not.toContain('Batalkan dulu');
    expect(purchaseCancelReason('stok-kurang', 'Gula')).toContain('Gula');
  });
});
