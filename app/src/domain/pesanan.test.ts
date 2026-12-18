import type { CartItem } from './keranjang';
import { itemsAtNotaPrice, mergeOrderItems, nextOrderNumber, orderShareCaption } from './pesanan';

describe('Pesanan (pratinjau, Log Q-285)', () => {
  const now = new Date(2026, 10, 18, 9, 30);
  it('nomor pesanan urut per hari, mulai 01', () => {
    expect(nextOrderNumber(now, [])).toBe('PSN-261118-01');
    expect(nextOrderNumber(now, ['PSN-261118-01', 'PSN-261118-02', 'PSN-261117-05'])).toBe('PSN-261118-03');
    // Nomor pesanan yang sudah dibayar / dibatalkan tetap dihitung (lubang tidak diisi ulang)
    expect(nextOrderNumber(now, ['PSN-261118-04'])).toBe('PSN-261118-05');
  });
  it('gabung pesanan: satu produk tetap satu baris; harga sendiri = jumlah harga kedua bagian (audit A6)', () => {
    const lama = [
      { productId: 'gula', qty: 1000, mode: 'sisa' as const },
      { productId: 'kopi', qty: 2, mode: 'semua' as const, customPrice: 3500 },
    ];
    const baru = [
      { productId: 'gula', qty: 500, mode: 'semua' as const },
      { productId: 'kopi', qty: 1, mode: 'sisa' as const },
      { productId: 'teh', qty: 3, mode: 'sisa' as const },
    ];
    const priceOf = (item: CartItem) => item.customPrice ?? item.qty * 2000;
    expect(mergeOrderItems(lama, baru, priceOf)).toEqual([
      { productId: 'gula', qty: 1500, mode: 'sisa' },
      { productId: 'kopi', qty: 3, mode: 'semua', customPrice: 5500 },
      { productId: 'teh', qty: 3, mode: 'sisa' },
    ]);
    // Pesanan lama tidak berubah (salinan baru)
    expect(lama[0].qty).toBe(1000);
    // Pesanan lama yang terlanjur berisi produk kembar dirapikan
    expect(mergeOrderItems([lama[1], baru[1]], [], priceOf)).toEqual([{ productId: 'kopi', qty: 3, mode: 'semua', customPrice: 5500 }]);
  });
  it('harga mengikuti nota: hanya barang yang harganya berubah memakai harga nota (audit A2)', () => {
    const line = (amount: number) => ({ name: 'x', qtyText: '1 pcs', amount });
    const items = ['gula', 'kopi', 'hapus'].map((productId): CartItem => ({ productId, qty: 1, mode: 'sisa' }));
    const now = (item: CartItem) => (item.productId === 'gula' ? 2500 : item.productId === 'kopi' ? 3000 : null);
    expect(itemsAtNotaPrice({ items, lines: [line(2000), line(3000), line(500)] }, now)).toEqual([{ ...items[0], customPrice: 2000 }, items[1], items[2]]);
    // Pesanan lama tanpa baris nota yang berpasangan: harga sekarang
    expect(itemsAtNotaPrice({ items, lines: [] }, now)).toEqual(items);
  });
});

describe('Teks nota pesanan di WhatsApp (Log Q-384)', () => {
  it('bunyi dari pemilik: sapaan Pa/Bu + nama toko', () => {
    expect(orderShareCaption({ customerName: 'Dewi Lestari' }, 'Toko Mashuri')).toBe('Halo Pa/Bu Dewi Lestari, ini nota belanja yang dipesan di Toko Mashuri ya. Terima kasih!');
  });
  it('tanpa nama toko: tanpa "di …"', () => {
    expect(orderShareCaption({ customerName: 'Budi' }, null)).toBe('Halo Pa/Bu Budi, ini nota belanja yang dipesan ya. Terima kasih!');
  });
});
