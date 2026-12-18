import { checkDiscount, discountOverMessage, estimateHpp, isDiscountTooBig } from './diskon';

describe('Diskon tambahan (§2.5, Log Q-101 e)', () => {
  it('diskon harus kurang dari Subtotal; sama dengan Subtotal ikut ditolak (Log Q-107)', () => {
    expect(isDiscountTooBig(59500, 59499)).toBe(false);
    expect(isDiscountTooBig(59500, 59500)).toBe(true);
    expect(isDiscountTooBig(59500, 60000)).toBe(true);
    // 0 = tanpa diskon, selalu boleh (juga saat Subtotal 0)
    expect(isDiscountTooBig(0, 0)).toBe(false);
    expect(discountOverMessage(59500)).toBe('Diskon tambahan harus kurang dari Subtotal Rp59.500.');
  });

  it('taksiran HPP memakai rumus yang sama dengan saat disimpan (E.4)', () => {
    // Contoh E.4: Kopi 13 pcs × Rp1.750 (stok 25) + Telur 600 g × Rp26.500/kg (stok 1 kg) = 22.750 + 15.900
    expect(
      estimateHpp([
        { qty: 13, stock: 25, value: 25 * 1750 * 1000 },
        { qty: 600, stock: 1000, value: 26500 * 1000 },
      ]),
    ).toBe(38650);
    // Seluruh stok keluar → seluruh nilai; stok kosong → 0
    expect(estimateHpp([{ qty: 3, stock: 3, value: 10_000_000 }])).toBe(10000);
    expect(estimateHpp([{ qty: 1, stock: 0, value: 0 }])).toBe(0);
  });

  it('diskon wajar → tidak ditanyakan', () => {
    // Contoh §2.3: Subtotal 59.500, diskon 2.000, total 57.500, modal 38.650
    expect(checkDiscount(59500, 2000, 57500, 38650)).toBeNull();
    expect(checkDiscount(59500, 0, 59500, 70000)).toBeNull();
  });

  it('diskon lebih dari separuh Subtotal → ditanyakan (salah ketik nol)', () => {
    // Separuh dari 59.500 = 29.750; modal 20.000 masih di bawah Total
    expect(checkDiscount(59500, 30000, 29500, 20000)).toEqual({
      title: 'Diskon tambahan besar',
      lines: ['Diskon tambahan Rp30.000 lebih dari separuh Subtotal Rp59.500. Mungkin ada angka nol yang kelebihan.', 'Kalau angkanya memang benar, tetap bisa lanjut bayar.'],
    });
    expect(checkDiscount(59500, 20000, 39500, 38650)).toBeNull();
    // Tepat separuh belum dianggap besar
    expect(checkDiscount(60000, 30000, 30000, 0)).toBeNull();
  });

  it('total setelah diskon di bawah modal → dijual rugi', () => {
    expect(checkDiscount(59500, 25000, 34500, 38650)?.lines).toEqual([
      'Setelah diskon, Total Rp34.500 lebih murah dari harga modal semua barang Rp38.650. Transaksi ini dijual rugi.',
      'Kalau memang sengaja dijual rugi, tetap bisa lanjut bayar.',
    ]);
  });

  it('besar sekaligus rugi → satu dialog berisi keduanya (Log Q-103)', () => {
    const c = checkDiscount(59500, 50000, 9500, 38650);
    expect(c?.title).toBe('Diskon tambahan besar');
    expect(c?.lines).toHaveLength(3);
    expect(c?.lines[2]).toBe('Kalau angkanya memang benar dan sengaja dijual rugi, tetap bisa lanjut bayar.');
  });
});
