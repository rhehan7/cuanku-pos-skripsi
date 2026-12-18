import { ALL_FEATURES, dashboardMenus, productTileCaption, shoppingTileCaption } from './dashboard';
import { formatTanggalPanjang } from './tanggal';

describe('Menu Dashboard (B.2, Peta CMS)', () => {
  test('semua fitur aktif: 9 menu, Catat Transaksi pertama lalu Pesanan, Pengaturan Toko terakhir', () => {
    expect(dashboardMenus(ALL_FEATURES, 412000)).toEqual([
      'transaksi',
      'pesanan',
      'produk',
      'rencana',
      'hutang',
      'laporan',
      'loyalitas',
      'backup',
      'pengaturan',
    ]);
  });

  test('Laporan dimatikan: menu Laporan hilang', () => {
    expect(dashboardMenus({ ...ALL_FEATURES, laporan: false }, 0)).not.toContain('laporan');
  });

  test('Hutang dimatikan tapi masih ada hutang belum lunas: menu Hutang tetap tampil', () => {
    expect(dashboardMenus({ ...ALL_FEATURES, hutang: false }, 15000)).toContain('hutang');
  });

  test('Hutang dimatikan dan semua lunas: menu Hutang hilang', () => {
    expect(dashboardMenus({ ...ALL_FEATURES, hutang: false }, 0)).not.toContain('hutang');
  });

  // Log Q-294: seperti Hutang, menu Pesanan tetap ada selama masih ada pesanan belum dibayar
  test('Pesanan dimatikan: menu tetap ada selama ada pesanan belum dibayar', () => {
    expect(dashboardMenus({ ...ALL_FEATURES, pesanan: false }, 0, 2)).toContain('pesanan');
    expect(dashboardMenus({ ...ALL_FEATURES, pesanan: false }, 0, 0)).not.toContain('pesanan');
  });

  test('fitur inti selalu ada walau semua fitur lain dimatikan', () => {
    const off = { laporan: false, rencana: false, loyalitas: false, hutang: false, pesanan: false, backup: false, pengaturan: false };
    expect(dashboardMenus(off, 0)).toEqual(['transaksi', 'produk']);
  });
});

describe('Tanggal Indonesia', () => {
  test.each([
    [new Date(2026, 9, 28), 'Rabu, 28 Oktober 2026'],
    [new Date(2026, 0, 4), 'Minggu, 4 Januari 2026'],
  ])('%s → %s', (d, s) => expect(formatTanggalPanjang(d)).toBe(s));
});

describe('Keterangan tile Dashboard (Log Q-302, Q-326, Q-397)', () => {
  test('Kelola Produk & Stok: menipis lalu habis, satu baris per keadaan; keduanya 0 → tanpa keterangan', () => {
    expect(productTileCaption({ lowStock: 3, outOfStock: 2 })).toBe('3 stok menipis\n2 stok habis');
    expect(productTileCaption({ lowStock: 0, outOfStock: 1 })).toBe('1 stok habis');
    expect(productTileCaption({ lowStock: 4, outOfStock: 0 })).toBe('4 stok menipis');
    expect(productTileCaption({ lowStock: 0, outOfStock: 0 })).toBeUndefined();
  });

  test('Rencana Belanja: banyak produk per tab, urut Rencana → Sedang Belanja → Riwayat; produk di dua tab dihitung di keduanya', () => {
    const places = { a: ['rencana'], b: ['rencana', 'sedang'], c: ['sedang'], d: ['riwayat'] } as const;
    expect(shoppingTileCaption(places)).toBe('2 direncanakan\n2 sedang dibeli\n1 belum masuk stok');
    expect(shoppingTileCaption({ a: ['sedang'] })).toBe('1 sedang dibeli');
  });

  test('Rencana Belanja kosong → tanpa keterangan', () => {
    expect(shoppingTileCaption({})).toBeUndefined();
    expect(shoppingTileCaption({ a: [] })).toBeUndefined();
  });
});
