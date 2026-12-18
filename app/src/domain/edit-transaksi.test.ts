import { cartChanged, composeEdit, draftFromTransaction, earlierDay, editChanges, editMoney, editPrices, lineTag, moneyLines, type EditOriginal, type EditProduct } from './edit-transaksi';
import type { CartDraft } from './keranjang';
import { toRupiah } from './nilai-persediaan';
import type { TransactionItemRecord } from './transaksi';

const NOW = new Date(2026, 10, 9, 17, 50);
// Harga produk saat edit: Kopi naik dari 2.000 ke 2.200; Gula per kg 17.000; Teh baru 3.000
const PRODUCTS: Record<string, EditProduct> = {
  kopi: { id: 'kopi', name: 'Kopi ABC', unit: 'pcs', price: 2200, pkgs: [], stock: { stock: 20, value: 30_000_000 } },
  gula: { id: 'gula', name: 'Gula Pasir', unit: 'kg', price: 17000, pkgs: [], stock: { stock: 5000, value: 70_000_000 } },
  teh: { id: 'teh', name: 'Teh Celup', unit: 'pcs', price: 3000, pkgs: [], stock: { stock: 4, value: 8_000_000 } },
};
const item = (p: Partial<TransactionItemRecord> & Pick<TransactionItemRecord, 'productId' | 'productName' | 'qty' | 'finalPrice' | 'hpp'>): TransactionItemRecord => ({
  unit: 'pcs',
  calcMethod: 'sisa',
  isCustomPrice: false,
  normalPrice: p.finalPrice,
  calcPrice: p.finalPrice,
  itemDiscount: 0,
  roundingDiff: 0,
  ...p,
});
// Transaksi asli: Kopi 5 pcs @2.000 (HPP 7.000), Gula 1 kg (HPP 14.000)
const ORIGINAL: EditOriginal = {
  paymentMethod: 'TUNAI',
  customerId: null,
  extraDiscount: 0,
  roundingMode: 'mati',
  roundingDirection: 'atas',
  total: 27000,
  cashReceived: 50000,
  paymentStatus: 'LUNAS',
  paidOffAt: null,
  paid: 0,
  items: [item({ productId: 'kopi', productName: 'Kopi ABC', qty: 5, finalPrice: 10000, hpp: 7000 }), item({ productId: 'gula', productName: 'Gula Pasir', unit: 'kg', qty: 1000, finalPrice: 17000, hpp: 14000 })],
};
const stock = () => new Map(Object.values(PRODUCTS).map((p) => [p.id, p.stock]));
const run = (cart: CartDraft, original = ORIGINAL) => composeEdit({ original, cart, find: (id) => PRODUCTS[id] ?? null, stock: stock(), mdrPercent: 0.7, now: NOW });
const draft = () => draftFromTransaction(ORIGINAL, NOW);

describe('draf awal dan tanda baris', () => {
  it('draf = item asli dalam urutannya; tidak diubah → tanpa tanda', () => {
    const d = draft();
    expect(d.items.map((i) => [i.productId, i.qty])).toEqual([['kopi', 5], ['gula', 1000]]);
    expect(lineTag(d.items[0], ORIGINAL.items[0])).toBeNull();
    expect(lineTag({ ...d.items[0], qty: 6 }, ORIGINAL.items[0])).toBe('Diubah');
    expect(lineTag({ productId: 'teh', qty: 1, mode: 'sisa' }, undefined)).toBe('Baru');
  });

  it('harga sendiri tersimpan ikut ke draf', () => {
    const d = draftFromTransaction({ ...ORIGINAL, items: [{ ...ORIGINAL.items[0], isCustomPrice: true, finalPrice: 9000 }] }, NOW);
    expect(d.items[0].customPrice).toBe(9000);
  });
});

describe('composeEdit: harga, HPP, stok', () => {
  it('tanpa perubahan item (ganti pelanggan saja): angka & HPP asli, stok tidak bergerak', () => {
    const r = run({ ...draft(), customerId: 'budi' });
    if (!r.ok) throw new Error(r.reason);
    expect(r.record.total).toBe(27000);
    expect(r.record.totalHpp).toBe(21000);
    expect(r.record.items[0].finalPrice).toBe(10000);
    expect(r.stockAfter.size).toBe(0);
  });

  it('jumlah ditambah: harga produk saat ini; unit lama HPP asli + unit tambahan Harga Modal sekarang', () => {
    const d = draft();
    d.items[0] = { ...d.items[0], qty: 7 };
    const r = run(d);
    if (!r.ok) throw new Error(r.reason);
    expect(r.record.items[0].finalPrice).toBe(7 * 2200);
    // Persediaan kopi 20 pcs senilai 30.000 → 2 pcs keluar = 3.000
    expect(r.record.items[0].hpp).toBe(7000 + 3000);
    expect(r.stockAfter.get('kopi')).toEqual({ stock: 18, value: 27_000_000 });
    expect(r.record.total).toBe(15400 + 17000);
  });

  it('jumlah dikurangi: bagian HPP asli kembali ke persediaan, sisanya tetap di item', () => {
    const d = draft();
    d.items[0] = { ...d.items[0], qty: 2 };
    const r = run(d);
    if (!r.ok) throw new Error(r.reason);
    // 7.000 × 2/5 = 2.800 tetap; 4.200 kembali
    expect(r.record.items[0].hpp).toBe(2800);
    expect(r.stockAfter.get('kopi')).toEqual({ stock: 23, value: 34_200_000 });
  });

  it('item dihapus: seluruh HPP kembali; item baru: keluar dengan Harga Modal', () => {
    const r = run({ ...draft(), items: [draft().items[0], { productId: 'teh', qty: 2, mode: 'sisa' }] });
    if (!r.ok) throw new Error(r.reason);
    expect(r.stockAfter.get('gula')).toEqual({ stock: 6000, value: 84_000_000 });
    expect(r.stockAfter.get('teh')).toEqual({ stock: 2, value: 4_000_000 });
    expect(r.record.items.map((i) => i.productId)).toEqual(['kopi', 'teh']);
    expect(r.record.total).toBe(10000 + 6000);
    expect(r.record.profit).toBe(16000 - (7000 + 4000));
  });

  it('nilai persediaan bersambung: perubahan nilai = HPP lama − HPP baru (tanpa selisih Rp1)', () => {
    const d = draft();
    d.items[0] = { ...d.items[0], qty: 3 };
    const odd: EditOriginal = { ...ORIGINAL, items: [{ ...ORIGINAL.items[0], hpp: 7001 }, ORIGINAL.items[1]] };
    const r = run({ ...d, items: [d.items[0], { productId: 'teh', qty: 3, mode: 'sisa' }] }, odd);
    if (!r.ok) throw new Error(r.reason);
    const before = stock();
    let valueChange = 0;
    for (const [id, s] of r.stockAfter) valueChange += toRupiah(s.value) - toRupiah(before.get(id)!.value);
    expect(valueChange).toBe(odd.items.reduce((s, i) => s + i.hpp, 0) - r.record.totalHpp);
  });

  it('ditolak: kosong, hutang tanpa pelanggan, stok kurang untuk tambahan, produk dihapus', () => {
    expect(run({ items: [], updatedAt: '' })).toEqual({ ok: false, reason: 'empty' });
    expect(run(draft(), { ...ORIGINAL, paymentMethod: 'HUTANG', customerId: 'budi' })).toEqual({ ok: false, reason: 'customer' });
    const d = draft();
    // Teh stok 4: 5 pcs ditolak; kopi 5 → 26 butuh 21 tambahan dari stok 20 → ditolak
    expect(run({ ...d, items: [...d.items, { productId: 'teh', qty: 5, mode: 'sisa' }] })).toEqual({ ok: false, reason: 'stock', productId: 'teh' });
    expect(run({ ...d, items: [{ ...d.items[0], qty: 26 }, d.items[1]] })).toEqual({ ok: false, reason: 'stock', productId: 'kopi' });
    expect(run({ ...d, items: [...d.items, { productId: 'hilang', qty: 1, mode: 'sisa' }] })).toEqual({ ok: false, reason: 'missing', productId: 'hilang' });
  });

  it('produk sudah dihapus tetapi itemnya tidak diubah: tetap boleh (angka asli)', () => {
    const r = composeEdit({ original: ORIGINAL, cart: draft(), find: () => null, stock: new Map(), mdrPercent: 0, now: NOW });
    expect(r.ok).toBe(true);
  });
});

describe('pembayaran setelah edit', () => {
  it('Tunai: Bayar tetap, Kembalian dihitung ulang; melebihi Bayar → Bayar = Total, Kembalian 0', () => {
    expect(editMoney(ORIGINAL, 20000, 0, NOW)).toMatchObject({ cashReceived: 50000, changeAmount: 30000 });
    expect(editMoney(ORIGINAL, 60000, 0, NOW)).toMatchObject({ cashReceived: 60000, changeAmount: 0 });
  });

  it('QRIS: MDR dari Total baru', () => {
    expect(editMoney({ ...ORIGINAL, paymentMethod: 'QRIS', cashReceived: null }, 100000, 0.7, NOW).mdrFee).toBe(700);
  });

  it('Hutang: lunas bila sudah dibayar ≥ Total baru; tanggal lunas', () => {
    const debt = { ...ORIGINAL, paymentMethod: 'HUTANG' as const, cashReceived: null, paid: 20000, paymentStatus: 'BELUM_LUNAS' as const };
    expect(editMoney(debt, 15000, 0, NOW)).toMatchObject({ paymentStatus: 'LUNAS', paidOffAt: NOW });
    expect(editMoney(debt, 25000, 0, NOW)).toMatchObject({ paymentStatus: 'BELUM_LUNAS', paidOffAt: null });
    const was = new Date(2026, 10, 1);
    expect(editMoney({ ...debt, paymentStatus: 'LUNAS', paidOffAt: was, paid: 27000 }, 20000, 0, NOW).paidOffAt).toBe(was);
  });

  it('baris uang di dialog: kembalikan / tagih / tetap; hutang sisa lama → baru + kelebihan', () => {
    expect(moneyLines(ORIGINAL, 13500)).toEqual([{ label: 'Kembalikan ke pembeli', value: 'Rp13.500', strong: true }]);
    expect(moneyLines(ORIGINAL, 30000)).toEqual([{ label: 'Tagih ke pembeli', value: 'Rp3.000', strong: true }]);
    expect(moneyLines(ORIGINAL, 27000)).toEqual([]);
    expect(moneyLines({ ...ORIGINAL, paymentMethod: 'QRIS' }, 20000)[0].label).toBe('Kembalikan ke pembeli (lewat aplikasi merchant QRIS)');
    expect(moneyLines({ ...ORIGINAL, paymentMethod: 'HUTANG', paid: 20000 }, 15000)).toEqual([
      { label: 'Sisa hutang', value: 'Rp7.000 → Rp0', strong: true },
      { label: 'Kembalikan ke pembeli', value: 'Rp5.000', strong: true },
    ]);
  });
});

describe('daftar perubahan (dialog konfirmasi)', () => {
  it('jumlah, dihapus, ditambah, pelanggan, diskon', () => {
    const d = draft();
    const cart: CartDraft = { ...d, items: [{ ...d.items[0], qty: 7 }, { productId: 'teh', qty: 2, mode: 'sisa' }], customerId: 'budi', extraDiscount: 2000 };
    const r = run(cart);
    if (!r.ok) throw new Error(r.reason);
    expect(editChanges(ORIGINAL, cart, r.record.items, (id) => (id ? 'Budi Santoso' : 'Tanpa nama'))).toEqual([
      'Kopi ABC: 5 pcs → 7 pcs',
      'Gula Pasir 1 kg dihapus',
      'Teh Celup 2 pcs ditambahkan',
      'Pelanggan: Tanpa nama → Budi Santoso',
      'Diskon tambahan: Rp0 → Rp2.000',
    ]);
  });

  it('tanpa perubahan → daftar kosong; harga sendiri berubah → baris harga', () => {
    const r = run(draft());
    if (!r.ok) throw new Error(r.reason);
    expect(editChanges(ORIGINAL, draft(), r.record.items, () => '')).toEqual([]);
    const d = draft();
    d.items[0] = { ...d.items[0], customPrice: 9000 };
    const r2 = run(d);
    if (!r2.ok) throw new Error(r2.reason);
    expect(editChanges(ORIGINAL, d, r2.record.items, () => '')).toEqual(['Kopi ABC: harga Rp10.000 → Rp9.000']);
  });

  it('transaksi hari sebelumnya', () => {
    expect(earlierDay(new Date(2026, 10, 9, 8), NOW)).toBe(false);
    expect(earlierDay(new Date(2026, 10, 8, 23), NOW)).toBe(true);
  });
});

describe('pratinjau halaman Edit', () => {
  it('harga baris & total sama dengan yang akan disimpan', () => {
    const d = draft();
    d.items[0] = { ...d.items[0], qty: 7 };
    const view = editPrices(ORIGINAL, d, (id) => PRODUCTS[id] ?? null);
    const saved = run(d);
    if (!saved.ok) throw new Error(saved.reason);
    expect(view.totals.total).toBe(saved.record.total);
    expect(view.prices.map((p) => p.final)).toEqual(saved.record.items.map((i) => i.finalPrice));
  });

  it('cartChanged: draf awal tidak berubah; jumlah / pelanggan / diskon / barang baru = berubah', () => {
    expect(cartChanged(ORIGINAL, draft())).toBe(false);
    expect(cartChanged(ORIGINAL, { ...draft(), customerId: 'budi' })).toBe(true);
    expect(cartChanged(ORIGINAL, { ...draft(), extraDiscount: 500 })).toBe(true);
    const d = draft();
    d.items[1] = { ...d.items[1], qty: 500 };
    expect(cartChanged(ORIGINAL, d)).toBe(true);
  });
});
