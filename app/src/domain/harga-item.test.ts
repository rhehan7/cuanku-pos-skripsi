import type { PricePackage, PriceSettings } from './harga-paket';
import { itemPrice, transactionTotals } from './harga-item';

// Contoh acuan spesifikasi E.2 / E.4
const KOPI: PricePackage[] = [
  { size: 10, price: 18000 },
  { size: 50, price: 85000 },
];
const TELUR: PricePackage[] = [
  { size: 250, price: 8000 },
  { size: 500, price: 15500 },
  { size: 2000, price: 61000 },
];
const ITEM_ATAS: PriceSettings = { rounding: 'item', direction: 'atas', defaultMode: 'sisa' };
const kopi = (qty: number, mode: 'sisa' | 'semua' = 'sisa', customPrice?: number) => itemPrice({ qty, mode, customPrice }, 'pcs', 2000, KOPI, ITEM_ATAS);
const telur = (gram: number, mode: 'sisa' | 'semua' = 'sisa', settings = ITEM_ATAS) => itemPrice({ qty: gram, mode }, 'kg', 30500, TELUR, settings);

describe('itemPrice (E.4)', () => {
  it('harga normal = jumlah × tarif satuan terkecil, dibulatkan seperti harga hitungan', () => {
    expect(kopi(13).normal).toBe(26000);
    // Telur 600 g × Rp32/g (¼ kg Rp8.000) = 19.200 → 19.500
    expect(telur(600).normal).toBe(19500);
    // Telur 1 kg = 4 × 8.000
    expect(telur(1000).normal).toBe(32000);
  });

  it('harga hitungan + selisih pembulatan item', () => {
    // Kopi 13 Grosir untuk semua = 23.400 → 23.500
    expect(kopi(13, 'semua')).toMatchObject({ calc: 23500, final: 23500, discount: 0, rounding: 100 });
    // Telur 600 g Sisa = 15.500 + 3.200 = 18.700 → 19.000
    expect(telur(600)).toMatchObject({ calc: 19000, rounding: 300 });
  });

  it('harga sendiri lebih rendah = diskon item, tidak dibulatkan lagi', () => {
    expect(kopi(13, 'semua', 23000)).toMatchObject({ calc: 23500, final: 23000, discount: 500, rounding: 0 });
  });

  it('harga sendiri lebih tinggi bukan diskon', () => {
    expect(kopi(13, 'sisa', 25000)).toMatchObject({ calc: 24000, final: 25000, discount: 0 });
  });

  it('hemat dari eceran = normal − hitungan (atau − akhir bila lebih tinggi), tidak negatif', () => {
    // Kopi 13: normal 26.000 − hitungan 23.500
    expect(kopi(13, 'semua').saving).toBe(2500);
    expect(kopi(13, 'sisa', 25000).saving).toBe(1000);
    expect(kopi(13, 'sisa', 27000).saving).toBe(0);
    // Di bawah paket terkecil: normal = hitungan
    expect(kopi(8).saving).toBe(0);
  });

  it('mode Mati / Per total: harga normal dan hitungan tidak dibulatkan', () => {
    const mati: PriceSettings = { rounding: 'mati', direction: 'atas', defaultMode: 'sisa' };
    expect(telur(600, 'sisa', mati)).toMatchObject({ calc: 18700, normal: 19200, rounding: 0 });
  });
});

describe('transactionTotals (E.3, E.4)', () => {
  it('contoh lengkap E.4: Kopi (hitungan 23.500, akhir 23.000) + Telur 600 g, Diskon tambahan 2.000', () => {
    const t = transactionTotals([kopi(13, 'semua', 23000), telur(600)], 2000, ITEM_ATAS);
    expect(t).toMatchObject({ subtotal: 42000, itemDiscount: 500, extraDiscount: 2000, totalRounding: 0, total: 40000, sales: 40000 });
    // Pembulatan Telur (+300); Kopi memakai harga sendiri (0)
    expect(t.itemRounding).toBe(300);
  });

  it('Per total: item tidak dibulatkan, total dibulatkan setelah diskon (baris Pembulatan)', () => {
    const perTotal: PriceSettings = { rounding: 'total', direction: 'atas', defaultMode: 'sisa' };
    // Telur 600 g = 18.700; Kopi 13 Sisa = 24.000; diskon 1.000 → 41.700 → 42.000
    const items = [itemPrice({ qty: 13, mode: 'sisa' }, 'pcs', 2000, KOPI, perTotal), telur(600, 'sisa', perTotal)];
    expect(transactionTotals(items, 1000, perTotal)).toMatchObject({ subtotal: 42700, totalRounding: 300, total: 42000, sales: 42000 });
  });

  it('diskon tambahan tidak melebihi subtotal', () => {
    expect(transactionTotals([kopi(1)], 5000, ITEM_ATAS)).toMatchObject({ extraDiscount: 2000, total: 0 });
  });
});
