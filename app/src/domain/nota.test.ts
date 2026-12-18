import { buildNota, FALLBACK_STORE_NAME, itemSaving, notaOptions, notaQty, notaStoreName, notaText, NOTA_FOOTER, type NotaTransaction } from './nota';

describe('Nama di nota (Log Q-215 A)', () => {
  it('nama yang diubah pemilik dipakai; belum diubah → nama toko dari CMS; tanpa keduanya → nama pratinjau', () => {
    expect(notaStoreName('Warung Pak Huri', 'Toko Kelontong Pak Huri')).toBe('Warung Pak Huri');
    expect(notaStoreName(null, 'Toko Kelontong Pak Huri')).toBe('Toko Kelontong Pak Huri');
    expect(notaStoreName('  ', '  ')).toBe(FALLBACK_STORE_NAME);
    expect(notaStoreName(null, undefined)).toBe(FALLBACK_STORE_NAME);
  });
  it('opsi nota dari pengaturan HP', () => {
    expect(notaOptions({ name: null, footer: 'Sampai jumpa', showSavings: false }, 'Toko A')).toEqual({ storeName: 'Toko A', footer: 'Sampai jumpa', showSavings: false });
  });
});

const opt = { storeName: 'Toko Kelontong Pak Huri', footer: NOTA_FOOTER, showSavings: true };
const at = new Date(2026, 9, 9, 17, 42);
// Contoh spesifikasi §2.7 (data E.4): Kopi 13 pcs grosir semua, harga sendiri 23.000 (diskon item 500) + Telur 600 g
const e4: NotaTransaction = {
  number: 'TRX-261009-0012',
  createdAt: at,
  customer: null,
  status: 'VALID',
  paymentMethod: 'TUNAI',
  subtotal: 42000,
  extraDiscount: 2000,
  totalRounding: 0,
  total: 40000,
  discount: 2500,
  cashReceived: 50000,
  changeAmount: 10000,
  items: [
    { productName: 'Kopi ABC', unit: 'pcs', qty: 13, isCustomPrice: true, normalPrice: 26000, calcPrice: 23500, finalPrice: 23000, itemDiscount: 500 },
    { productName: 'Telur Ayam', unit: 'kg', qty: 600, isCustomPrice: false, normalPrice: 19500, calcPrice: 19000, finalPrice: 19000, itemDiscount: 0 },
  ],
  payments: [],
};

describe('Isi nota (§2.7)', () => {
  it('contoh spesifikasi dengan diskon item, Diskon tambahan, dan rincian hemat (lebar 31 seperti mockup)', () => {
    const text = notaText(buildNota(e4, opt), 31);
    // Bagian setelah garis kepala nota (di 31 kolom nomor turun ke baris sendiri; di printer 32 kolom sebaris)
    expect(text.slice(text.indexOf('-'.repeat(31)) + 1)).toEqual([
      'Kopi ABC 13 pcs        Rp23.500',
      '  Harga eceran: Rp26.000',
      '  Diskon                 −Rp500',
      'Telur Ayam 600 g       Rp19.000',
      '  Harga eceran: Rp19.500',
      '-------------------------------',
      'Subtotal               Rp42.000',
      'Diskon tambahan        −Rp2.000',
      'TOTAL                  Rp40.000',
      'Bayar                  Rp50.000',
      'Kembalian              Rp10.000',
      '-------------------------------',
      'Hemat dari eceran       Rp3.000',
      'Total diskon            Rp2.500',
      'ANDA HEMAT              Rp5.500',
      '',
      ' Terima kasih telah berbelanja',
    ]);
  });

  it('kepala nota: nama toko tengah tebal, tanggal kiri + nomor kanan sebaris (pas 32 kolom), pelanggan', () => {
    const text = notaText(buildNota({ ...e4, customer: { name: 'Budi Santoso' } }, opt));
    expect(text.slice(0, 4)).toEqual(['    TOKO KELONTONG PAK HURI', '09/10/2026 17:42 TRX-261009-0012', 'Pelanggan: Budi Santoso', '-'.repeat(32)]);
    // Tanpa pelanggan: tanpa baris Pelanggan
    expect(notaText(buildNota(e4, opt))[2]).toBe('-'.repeat(32));
  });

  it('sakelar rincian hemat mati: tanpa Harga eceran dan Hemat dari eceran; Anda hemat = Total diskon', () => {
    const text = notaText(buildNota(e4, { ...opt, showSavings: false }), 31);
    expect(text.some((l) => l.includes('Harga eceran') || l.includes('Hemat dari eceran'))).toBe(false);
    expect(text).toContain('ANDA HEMAT              Rp2.500');
  });

  it('tanpa hemat dan diskon: blok hemat tidak muncul', () => {
    const plain = { ...e4, extraDiscount: 0, discount: 0, subtotal: 2000, total: 2000, cashReceived: 2000, changeAmount: 0, items: [{ productName: 'Teh', unit: 'pcs' as const, qty: 1, isCustomPrice: false, normalPrice: 2000, calcPrice: 2000, finalPrice: 2000, itemDiscount: 0 }] };
    expect(notaText(buildNota(plain, opt)).some((l) => /HEMAT|diskon/i.test(l))).toBe(false);
  });

  it('QRIS: baris Bayar/Kembalian diganti "Dibayar QRIS"', () => {
    const text = notaText(buildNota({ ...e4, paymentMethod: 'QRIS', cashReceived: null, changeAmount: null }, opt), 31);
    expect(text).toContain('Dibayar QRIS           Rp40.000');
    expect(text.some((l) => l.startsWith('Kembalian'))).toBe(false);
  });

  it('Hutang (mockup §2.7): Dibayar (Tunai), Sisa hutang, Status: Belum lunas', () => {
    const debt = { ...e4, paymentMethod: 'HUTANG' as const, cashReceived: null, changeAmount: null, total: 57500, payments: [{ paidAt: at, amount: 20000, method: 'TUNAI' as const, kind: 'DP' as const, status: 'VALID' as const }] };
    const text = notaText(buildNota(debt, opt), 31);
    expect(text).toEqual(expect.arrayContaining(['TOTAL                  Rp57.500', 'Dibayar (Tunai)        Rp20.000', 'Sisa hutang            Rp37.500', 'Status: Belum lunas']));
  });

  it('Hutang yang sudah dilunasi lalu dicetak ulang: semua pembayaran (cicilan bertanggal), Sisa Rp0, Status: Lunas', () => {
    const paid = {
      ...e4,
      paymentMethod: 'HUTANG' as const,
      cashReceived: null,
      changeAmount: null,
      payments: [
        { paidAt: at, amount: 15000, method: 'TUNAI' as const, kind: 'DP' as const, status: 'VALID' as const },
        { paidAt: new Date(2026, 9, 12), amount: 5000, method: 'TUNAI' as const, kind: 'CICILAN' as const, status: 'DIBATALKAN' as const },
        { paidAt: new Date(2026, 9, 15), amount: 25000, method: 'QRIS' as const, kind: 'CICILAN' as const, status: 'VALID' as const },
      ],
    };
    const text = notaText(buildNota(paid, opt), 31);
    expect(text).toEqual(expect.arrayContaining(['Dibayar (Tunai)        Rp15.000', 'Dibayar 15/10 (QRIS)   Rp25.000', 'Sisa hutang                 Rp0', 'Status: Lunas']));
    // Pembayaran yang dibatalkan tidak dicetak
    expect(text.some((l) => l.includes('12/10'))).toBe(false);
  });

  it('Hutang tanpa uang muka: tanpa baris Dibayar, Sisa hutang = Total', () => {
    const text = notaText(buildNota({ ...e4, paymentMethod: 'HUTANG', cashReceived: null, changeAmount: null }, opt), 31);
    expect(text.some((l) => l.startsWith('Dibayar'))).toBe(false);
    expect(text).toContain('Sisa hutang            Rp40.000');
  });

  it('pembulatan Per total dicetak; transaksi dibatalkan ditandai', () => {
    const text = notaText(buildNota({ ...e4, totalRounding: 300, status: 'DIBATALKAN' }, opt));
    expect(text.some((l) => l.startsWith('Pembulatan') && l.endsWith('+Rp300'))).toBe(true);
    expect(text.some((l) => l.includes('*** DIBATALKAN ***'))).toBe(true);
  });

  it('nama produk panjang: dilanjutkan ke baris berikutnya, angka tetap rata kanan', () => {
    const long = { ...e4, items: [{ ...e4.items[1], productName: 'Minyak Goreng Sawit Kemasan Premium' }] };
    const text = notaText(buildNota(long, opt));
    expect(text.every((l) => l.length <= 32)).toBe(true);
    expect(text).toContain('Minyak Goreng Sawit Kemasan');
    expect(text).toContain(`Premium 600 g${' '.repeat(32 - 13 - 8)}Rp19.000`);
  });
});

describe('Jumlah dan hemat per item', () => {
  it('jumlah: pcs, kg utuh, selain itu gram (tanpa huruf pecahan untuk printer)', () => {
    expect(notaQty('pcs', 13)).toBe('13 pcs');
    expect(notaQty('kg', 1000)).toBe('1 kg');
    expect(notaQty('kg', 600)).toBe('600 g');
    expect(notaQty('kg', 1250)).toBe('1.250 g');
  });
  it('harga sendiri lebih tinggi dari hitungan: hemat dari harga akhir; tidak pernah negatif', () => {
    expect(itemSaving({ ...e4.items[1], isCustomPrice: true, finalPrice: 19200 })).toBe(300);
    expect(itemSaving({ ...e4.items[1], normalPrice: 3200, calcPrice: 3500, finalPrice: 3500 })).toBe(0);
  });
});
