import { DEFAULT_PRICE_SETTINGS, type PricePackage } from './harga-paket';
import { cartTotals, EMPTY_CART, isEarlierDayDraft, modeLabel, parseCart, removeItem, setCustomer, setExtraDiscount, upsertItem, type CartDraft, type CartLine } from './keranjang';

const NOW = new Date(2026, 10, 3, 10, 0);
const kopi = { id: 'kopi', unit: 'pcs' as const, price: 2000, stock: 25 };
const gula = { id: 'gula', unit: 'kg' as const, price: 17000, stock: 500 };
const kopiPkgs: PricePackage[] = [{ size: 10, price: 18000 }];

describe('cartTotals', () => {
  const lines = (kopiQty: number, gulaQty: number): CartLine[] => [
    { item: { productId: 'kopi', qty: kopiQty, mode: 'sisa' }, product: kopi, pkgs: kopiPkgs },
    { item: { productId: 'gula', qty: gulaQty, mode: 'sisa' }, product: gula, pkgs: [] },
  ];

  it('menjumlahkan harga setiap item menurut harga paket', () => {
    // Kopi 12 pcs = paket 10 (Rp18.000) + 2 eceran (Rp4.000); Gula ½ kg = Rp8.500
    const r = cartTotals(lines(12, 500), { ...DEFAULT_PRICE_SETTINGS, rounding: 'mati' });
    expect([r.lines, r.subtotal, r.total, r.prices.map((p) => p.final)]).toEqual([2, 30500, 30500, [22000, 8500]]);
  });

  it('pembulatan Per item membulatkan setiap item', () => {
    // Gula ¼ kg = Rp4.250 → Rp4.500; Kopi 1 pcs Rp2.000 tetap
    expect(cartTotals(lines(1, 250), { rounding: 'item', direction: 'atas', defaultMode: 'sisa' }).total).toBe(6500);
  });

  it('pembulatan Per total transaksi hanya membulatkan jumlah akhir', () => {
    // Rp2.000 + Rp4.250 = Rp6.250 → Rp6.500
    expect(cartTotals(lines(1, 250), { rounding: 'total', direction: 'atas', defaultMode: 'sisa' }).total).toBe(6500);
    // Kopi 3 pcs Rp6.000 + Gula ¾ kg Rp12.750 = Rp18.750 → terdekat (750–999 naik) Rp19.000
    expect(cartTotals(lines(3, 750), { rounding: 'total', direction: 'terdekat', defaultMode: 'sisa' }).total).toBe(19000);
  });

  it('harga sendiri menggantikan harga hitungan item itu', () => {
    const l = lines(12, 500);
    l[0] = { ...l[0], item: { ...l[0].item, customPrice: 20000 } };
    // Rp20.000 (harga sendiri Kopi) + Gula ½ kg Rp8.500
    expect(cartTotals(l, { ...DEFAULT_PRICE_SETTINGS, rounding: 'mati' }).total).toBe(28500);
  });

  it('keranjang kosong = 0 item, Rp0', () => {
    const r = cartTotals([], DEFAULT_PRICE_SETTINGS);
    expect([r.lines, r.total]).toEqual([0, 0]);
  });

  it('Diskon tambahan mengurangi Total; keterangan pembulatan Per item tidak ikut berubah (§2.5)', () => {
    // Gula ¼ kg Rp4.250 → Rp4.500 (+250); Kopi 1 pcs Rp2.000; Subtotal 6.500 − diskon 500 = 6.000
    const r = cartTotals(lines(1, 250), { rounding: 'item', direction: 'atas', defaultMode: 'sisa' }, 500);
    expect([r.subtotal, r.itemRounding, r.extraDiscount, r.total]).toEqual([6500, 250, 500, 6000]);
  });

  it('Per total: diskon dulu, baru dibulatkan (contoh §2.3)', () => {
    // 6.250 − 1.000 = 5.250 → ke atas Rp5.500, baris Pembulatan +250
    const r = cartTotals(lines(1, 250), { rounding: 'total', direction: 'atas', defaultMode: 'sisa' }, 1000);
    expect([r.subtotal, r.extraDiscount, r.totalRounding, r.total]).toEqual([6250, 1000, 250, 5500]);
  });

  it('diskon lebih besar dari Subtotal dibatasi sebesar Subtotal', () => {
    const r = cartTotals(lines(1, 0).slice(0, 1), { ...DEFAULT_PRICE_SETTINGS, rounding: 'mati' }, 9000);
    expect([r.extraDiscount, r.total]).toEqual([2000, 0]);
  });
});

describe('Diskon tambahan di draf (§2.5)', () => {
  const base: CartDraft = { items: [{ productId: 'kopi', qty: 2, mode: 'sisa' }], updatedAt: '' };

  it('diisi, diganti, dihapus (0)', () => {
    const d = setExtraDiscount(base, 2000, NOW);
    expect(d.extraDiscount).toBe(2000);
    expect('extraDiscount' in setExtraDiscount(d, 0, NOW)).toBe(false);
  });

  it('tetap ada saat item ditambah, diubah, dihapus', () => {
    const d = setExtraDiscount(base, 2000, NOW);
    expect(upsertItem(d, { productId: 'teh', qty: 1, mode: 'sisa' }, NOW).extraDiscount).toBe(2000);
    expect(removeItem(d, 'kopi', NOW).extraDiscount).toBe(2000);
  });

  it('terbaca lagi dari draf; nilai tidak sah dibuang', () => {
    const d = setExtraDiscount(base, 2000, NOW);
    expect(parseCart(JSON.stringify(d))).toEqual(d);
    expect('extraDiscount' in parseCart(JSON.stringify({ ...base, extraDiscount: -5 }))).toBe(false);
    expect('extraDiscount' in parseCart(JSON.stringify({ ...base, extraDiscount: 1.5 }))).toBe(false);
  });
});

describe('Pelanggan di draf (T-06, §2.4)', () => {
  const base: CartDraft = { items: [{ productId: 'kopi', qty: 2, mode: 'sisa' }], updatedAt: '' };

  it('dipilih, diganti, dikosongkan (Tanpa nama); diskon tetap', () => {
    const d = setCustomer(setExtraDiscount(base, 2000, NOW), 'c1', NOW);
    expect(d.customerId).toBe('c1');
    expect(d.extraDiscount).toBe(2000);
    expect(setCustomer(d, 'c2', NOW).customerId).toBe('c2');
    expect('customerId' in setCustomer(d, null, NOW)).toBe(false);
  });

  it('tetap ada saat item diubah; terbaca lagi dari draf; nilai tidak sah dibuang', () => {
    const d = setCustomer(base, 'c1', NOW);
    expect(upsertItem(d, { productId: 'teh', qty: 1, mode: 'sisa' }, NOW).customerId).toBe('c1');
    expect(removeItem(d, 'kopi', NOW).customerId).toBe('c1');
    expect(parseCart(JSON.stringify(d))).toEqual(d);
    expect('customerId' in parseCart(JSON.stringify({ ...base, customerId: 5 }))).toBe(false);
    expect('customerId' in parseCart(JSON.stringify({ ...base, customerId: '' }))).toBe(false);
  });
});

describe('modeLabel', () => {
  it('hanya cara hitung yang bukan bawaan toko diberi label (§2.3)', () => {
    expect(modeLabel('sisa', 'sisa')).toBeNull();
    expect(modeLabel('semua', 'sisa')).toBe('✓ grosir untuk semua');
    expect(modeLabel('sisa', 'semua')).toBe('✓ harga paket + sisanya eceran');
  });
});

describe('isEarlierDayDraft', () => {
  const cart = (updatedAt: string): CartDraft => ({ items: [{ productId: 'kopi', qty: 1, mode: 'sisa' }], updatedAt });

  it('draf hari ini tidak ditanyakan', () => {
    expect(isEarlierDayDraft(cart(new Date(2026, 10, 3, 0, 5).toISOString()), NOW)).toBe(false);
  });

  it('draf kemarin malam ditanyakan (tanggal di HP, bukan UTC)', () => {
    expect(isEarlierDayDraft(cart(new Date(2026, 10, 2, 23, 30).toISOString()), NOW)).toBe(true);
  });

  it('keranjang kosong tidak ditanyakan', () => {
    expect(isEarlierDayDraft({ items: [], updatedAt: new Date(2026, 10, 1).toISOString() }, NOW)).toBe(false);
  });
});

describe('parseCart', () => {
  it('membaca draf yang tersimpan', () => {
    const draft: CartDraft = { items: [{ productId: 'kopi', qty: 2, mode: 'semua' }], updatedAt: NOW.toISOString() };
    expect(parseCart(JSON.stringify(draft))).toEqual(draft);
  });

  it('isi rusak = keranjang kosong, baris tidak sah dibuang', () => {
    expect(parseCart('bukan json')).toEqual(EMPTY_CART);
    expect(parseCart(null)).toEqual(EMPTY_CART);
    expect(parseCart(JSON.stringify({ items: [{ productId: 'a', qty: 0, mode: 'sisa' }, { productId: 'b', qty: 1.5, mode: 'sisa' }, { productId: 'c', qty: 1, mode: 'x' }, { productId: 'd', qty: 1, mode: 'sisa' }] })).items).toEqual([
      { productId: 'd', qty: 1, mode: 'sisa' },
    ]);
  });
});

describe('upsertItem / removeItem (Isi Jumlah)', () => {
  const cart: CartDraft = { items: [{ productId: 'kopi', qty: 2, mode: 'sisa' }, { productId: 'gula', qty: 500, mode: 'sisa' }], updatedAt: '' };

  it('produk yang sudah ada diganti isinya di baris yang sama', () => {
    expect(upsertItem(cart, { productId: 'kopi', qty: 13, mode: 'semua', customPrice: 23000 }, NOW).items).toEqual([
      { productId: 'kopi', qty: 13, mode: 'semua', customPrice: 23000 },
      { productId: 'gula', qty: 500, mode: 'sisa' },
    ]);
  });

  it('produk baru ditambahkan di akhir', () => {
    expect(upsertItem(cart, { productId: 'teh', qty: 1, mode: 'sisa' }, NOW).items.map((i) => i.productId)).toEqual(['kopi', 'gula', 'teh']);
  });

  it('hapus dari keranjang', () => {
    expect(removeItem(cart, 'kopi', NOW)).toEqual({ items: [{ productId: 'gula', qty: 500, mode: 'sisa' }], updatedAt: NOW.toISOString() });
  });
});
