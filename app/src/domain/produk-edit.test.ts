import { sellBelowCostMessage } from './harga';
import { initialStockValues, type TakenValues } from './produk-baru';
import { averageCost, editChanged, toDraft, unitLocked, unitLockReason, validateEditProduct, type StoredProduct } from './produk-edit';

const none: TakenValues = { nameKeys: new Set(), barcodes: new Map() };
const telur: StoredProduct = {
  id: 'p1',
  name: 'Telur Ayam',
  categoryId: 'c1',
  unit: 'kg',
  price: 30500,
  minStock: 5000,
  barcode: null,
  // Stok Saat Ini 10 kg × Rp26.000/kg (E.1)
  stock: 10000,
  inventoryValue: initialStockValues('kg', 10000, 26000).inventoryValue,
  lastPurchasePrice: 26000,
};
const kopi: StoredProduct = { ...telur, id: 'p2', name: 'Kopi ABC', unit: 'pcs', price: 2000, minStock: 10, stock: 25, inventoryValue: initialStockValues('pcs', 25, 1800).inventoryValue, lastPurchasePrice: 1800 };

describe('averageCost (E.1 Harga Modal = Nilai Persediaan ÷ Stok)', () => {
  it('produk berat: Rupiah per kg dari mili-rupiah ÷ gram', () => {
    expect(averageCost(telur)).toBe(26000);
  });

  it('produk pcs: Rupiah per pcs', () => {
    expect(averageCost(kopi)).toBe(1800);
  });

  it('rata-rata tertimbang dibulatkan ke Rupiah (contoh 10 pcs @1.800 + 5 pcs @2.000 = Rp1.866,67 → Rp1.867)', () => {
    expect(averageCost({ unit: 'pcs', stock: 15, inventoryValue: 10 * 1800 * 1000 + 5 * 2000 * 1000 })).toBe(1867);
  });

  it('berat dengan pecahan: 4,5 kg senilai Rp119.250 → Rp26.500/kg', () => {
    expect(averageCost({ unit: 'kg', stock: 4500, inventoryValue: 119_250_000 })).toBe(26500);
  });

  it('stok 0 → belum ada Harga Modal', () => {
    expect(averageCost({ unit: 'pcs', stock: 0, inventoryValue: 0 })).toBeNull();
  });
});

describe('unitLocked (§1.4: satuan tidak bisa diubah setelah ada stok)', () => {
  it('masih punya stok → terkunci', () => {
    expect(unitLocked(kopi)).toBe(true);
  });

  it('stok 0 tapi pernah ada stok masuk (Harga Beli Terakhir terisi) → terkunci', () => {
    expect(unitLocked({ stock: 0, lastPurchasePrice: 1800 })).toBe(true);
  });

  it('dibuat dengan Stok Saat Ini 0 dan belum pernah ada stok → bisa diubah', () => {
    expect(unitLocked({ stock: 0, lastPurchasePrice: null })).toBe(false);
    // Hanya pernah menerima Pemberian Sampel lalu habis: Harga Beli Terakhir kosong, tetapi sudah ada riwayat stok (audit 04/11)
    expect(unitLocked({ stock: 0, lastPurchasePrice: null, hasStockHistory: true })).toBe(true);
    expect(unitLockReason({ stock: 5, lastPurchasePrice: null })).toBe('Tidak bisa diubah karena produk ini sudah punya stok.');
    expect(unitLockReason({ stock: 0, lastPurchasePrice: 1800 })).toContain('sudah pernah punya stok');
  });

  it('belum pernah ada stok tetapi ada di alur belanja → terkunci dengan alasannya (audit menyeluruh 10/12/2026)', () => {
    // Target / jumlah beli tersimpan dalam satuan lama: 10 pcs di Rencana dulu terbaca 10 kg setelah satuan diganti
    const fresh = { stock: 0, lastPurchasePrice: null };
    expect(unitLocked({ ...fresh, shopping: [] })).toBe(false);
    expect(unitLocked({ ...fresh, shopping: ['rencana'] })).toBe(true);
    expect(unitLockReason({ ...fresh, shopping: ['rencana'] })).toContain('ada di Rencana Belanja');
    expect(unitLockReason({ ...fresh, shopping: ['sedang'] })).toContain('sedang dibelanjakan');
    expect(unitLockReason({ ...fresh, shopping: ['riwayat'] })).toContain('belum masuk stok');
  });
});

describe('validateEditProduct', () => {
  it('isian tersimpan → tanpa error (namanya sendiri tidak dihitung bentrok)', () => {
    expect(validateEditProduct(toDraft(telur), none)).toEqual({});
  });

  it('nama dipakai produk lain → error yang sama dengan Tambah Produk', () => {
    const taken: TakenValues = { nameKeys: new Set(['kopi abc']), barcodes: new Map([['899', 'Kopi ABC']]) };
    expect(validateEditProduct({ ...toDraft(telur), name: 'KOPI  abc', barcode: '899' }, taken)).toEqual({
      name: 'Nama ini sudah dipakai produk lain. Pakai nama lain.',
      barcode: 'Barcode ini sudah dipakai produk Kopi ABC.',
    });
  });

  it('kolom wajib dikosongkan → pesan per kolom; tanpa aturan Stok Saat Ini/Harga Beli', () => {
    expect(validateEditProduct({ ...toDraft(kopi), name: '', price: 0, minStock: null }, none)).toEqual({
      name: 'Isi nama produk.',
      price: 'Isi harga jual per pcs.',
      minStock: 'Isi stok minimum (boleh 0). Dipakai untuk pengingat Stok Menipis.',
    });
  });
});

describe('editChanged', () => {
  it('tidak ada yang diubah (spasi tambahan diabaikan)', () => {
    expect(editChanged(toDraft(telur), { ...toDraft(telur), name: ' Telur  Ayam ' })).toBe(false);
  });

  it('harga, stok minimum, kategori, barcode diubah → berubah', () => {
    const d = toDraft(telur);
    expect(editChanged(d, { ...d, price: 31000 })).toBe(true);
    expect(editChanged(d, { ...d, minStock: null })).toBe(true);
    expect(editChanged(d, { ...d, categoryId: 'c2' })).toBe(true);
    expect(editChanged(d, { ...d, barcode: '123' })).toBe(true);
  });
});

describe('pesan harga jual di bawah Harga Modal (C.5, Edit Produk)', () => {
  it('diawali harga jual yang dimasukkan, lalu harga modal', () => {
    expect(sellBelowCostMessage(25000, 26000, '/kg')).toBe(
      'Harga jual Rp25.000/kg lebih murah dari harga modal Rp26.000/kg. Produk ini dijual rugi. Periksa lagi angkanya!',
    );
  });
  it('harga sendiri di Isi Jumlah (T-03)', () => {
    expect(sellBelowCostMessage(2300, 20800, '', 'Harga yang dimasukkan yaitu')).toBe(
      'Harga yang dimasukkan yaitu Rp2.300 lebih murah dari harga modal Rp20.800. Produk ini dijual rugi. Periksa lagi angkanya!',
    );
  });
});
