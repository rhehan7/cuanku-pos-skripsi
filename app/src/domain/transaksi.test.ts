import type { PricePackage, PriceSettings } from './harga-paket';
import { toRupiah } from './nilai-persediaan';
import { buildTransaction, type SaleLine } from './transaksi';

// Contoh lengkap spesifikasi E.4 / §2.7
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
const kopi = { id: 'kopi', name: 'Kopi ABC Susu', unit: 'pcs' as const, price: 2000 };
const telur = { id: 'telur', name: 'Telur Ayam', unit: 'kg' as const, price: 30500 };
// Persediaan: Kopi 25 pcs Rp43.750 (modal 1.750), Telur 4,5 kg Rp119.250 (modal 26.500/kg)
const stock = new Map([
  ['kopi', { stock: 25, value: 43_750_000 }],
  ['telur', { stock: 4500, value: 119_250_000 }],
]);

// Kopi 13 pcs grosir untuk semua (23.400 → 23.500), harga sendiri 23.000; Telur 600 g sisa eceran (18.700 → 19.000)
const e4Lines: SaleLine[] = [
  { item: { productId: 'kopi', qty: 13, mode: 'semua', customPrice: 23000 }, product: kopi, pkgs: KOPI_PKGS },
  { item: { productId: 'telur', qty: 600, mode: 'sisa' }, product: telur, pkgs: TELUR_PKGS },
];

describe('Isi transaksi yang disimpan (E.4, §2.7)', () => {
  it('contoh E.4: Penjualan 40.000, Diskon 2.500, HPP 38.650, Keuntungan 1.350', () => {
    const { record } = buildTransaction(e4Lines, 2000, ITEM_ATAS, stock);
    expect(record).toMatchObject({ subtotal: 42000, extraDiscount: 2000, totalRounding: 0, total: 40000, discount: 2500, totalHpp: 38650, profit: 1350 });
    expect(record.roundingMode).toBe('item');
  });

  // Harga sendiri tidak dibulatkan, jadi selisih pembulatannya 0 (§2.3 "Item yang ikut dihitung")
  it('angka per item: harga normal, hitungan, akhir, diskon item, selisih pembulatan, HPP', () => {
    const { record } = buildTransaction(e4Lines, 2000, ITEM_ATAS, stock);
    expect(record.items[0]).toMatchObject({ productName: 'Kopi ABC Susu', calcMethod: 'semua', isCustomPrice: true, normalPrice: 26000, calcPrice: 23500, finalPrice: 23000, itemDiscount: 500, roundingDiff: 0, hpp: 22750 });
    expect(record.items[1]).toMatchObject({ unit: 'kg', qty: 600, isCustomPrice: false, normalPrice: 19500, calcPrice: 19000, finalPrice: 19000, itemDiscount: 0, roundingDiff: 300, hpp: 15900 });
  });

  it('persediaan sesudahnya berkurang tepat sebesar HPP (tanpa selisih, Log Q-92)', () => {
    const { record, stockAfter } = buildTransaction(e4Lines, 2000, ITEM_ATAS, stock);
    expect(stockAfter.get('kopi')).toEqual({ stock: 12, value: 21_000_000 });
    expect(toRupiah(stock.get('telur')!.value) - toRupiah(stockAfter.get('telur')!.value)).toBe(record.items[1].hpp);
    // Persediaan asal tidak ikut berubah (bila penyimpanan gagal, tidak ada yang tertinggal)
    expect(stock.get('kopi')).toEqual({ stock: 25, value: 43_750_000 });
  });

  it('pembulatan Per total: item tidak dibulatkan, baris Pembulatan ikut Penjualan dan Keuntungan', () => {
    const perTotal: PriceSettings = { rounding: 'total', direction: 'atas', defaultMode: 'sisa' };
    const lines: SaleLine[] = [{ item: { productId: 'kopi', qty: 13, mode: 'semua' }, product: kopi, pkgs: KOPI_PKGS }];
    const { record } = buildTransaction(lines, 0, perTotal, stock);
    // 13 × 1.800 = 23.400 → Total dibulatkan 23.500
    expect(record).toMatchObject({ subtotal: 23400, totalRounding: 100, total: 23500, totalHpp: 22750, profit: 750, roundingMode: 'total' });
    expect(record.items[0].roundingDiff).toBe(0);
  });

  it('Keuntungan bisa minus bila dijual rugi', () => {
    const lines: SaleLine[] = [{ item: { productId: 'kopi', qty: 1, mode: 'sisa', customPrice: 1000 }, product: kopi, pkgs: KOPI_PKGS }];
    expect(buildTransaction(lines, 0, ITEM_ATAS, stock).record.profit).toBe(1000 - 1750);
  });
});
