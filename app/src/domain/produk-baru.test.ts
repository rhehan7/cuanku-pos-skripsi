import { barcodeError, barcodeOwner, cleanName, freeProductName, initialStockValues, liveDraftErrors, nameCharError, nameKey, newCategoryError, unprintableChars, validateNewProduct, type NewProductDraft, type TakenValues } from './produk-baru';

const none: TakenValues = { nameKeys: new Set(), barcodes: new Map() };
const draft = (over: Partial<NewProductDraft> = {}): NewProductDraft => ({
  name: 'Telur Ayam',
  categoryId: 'c1',
  unit: 'kg',
  price: 30500,
  stock: 10000,
  minStock: 5000,
  cost: 26000,
  barcode: '',
  ...over,
});

describe('nama', () => {
  it('spasi dirapikan, kunci tanpa huruf besar/kecil', () => {
    expect(cleanName('  Kopi   ABC ')).toBe('Kopi ABC');
    expect(nameKey(' KOPI  abc')).toBe('kopi abc');
  });
});

describe('validateNewProduct (§1.4)', () => {
  it('isian lengkap → tanpa error', () => {
    expect(validateNewProduct(draft(), none)).toEqual({});
  });

  it('kolom wajib kosong → pesan per kolom', () => {
    expect(validateNewProduct(draft({ name: '  ', categoryId: null, price: 0, minStock: null }), none)).toEqual({
      name: 'Isi nama produk.',
      category: 'Pilih kategori produk.',
      price: 'Isi harga jual per kg.',
      minStock: 'Isi stok minimum (boleh 0). Dipakai untuk pengingat Stok Menipis.',
    });
  });

  it('stok minimum 0 boleh', () => {
    expect(validateNewProduct(draft({ minStock: 0 }), none)).toEqual({});
  });

  it('Harga Beli wajib hanya bila Stok Saat Ini > 0', () => {
    expect(validateNewProduct(draft({ unit: 'pcs', stock: 25, cost: 0 }), none)).toEqual({ cost: 'Isi harga beli per pcs, karena Stok Saat Ini lebih dari 0.' });
    expect(validateNewProduct(draft({ stock: 0, cost: 0 }), none)).toEqual({});
  });

  it('nama unik tanpa membedakan huruf besar/kecil (Q-02)', () => {
    const taken: TakenValues = { nameKeys: new Set(['telur ayam']), barcodes: new Map() };
    expect(validateNewProduct(draft({ name: 'TELUR  ayam' }), taken).name).toBe('Nama ini sudah dipakai produk lain. Pakai nama lain.');
  });

  it('barcode unik antarproduk, kosong boleh', () => {
    const taken: TakenValues = { nameKeys: new Set(), barcodes: new Map([['8991002101234', 'Kopi ABC Susu']]) };
    expect(validateNewProduct(draft({ barcode: ' 8991002101234 ' }), taken).barcode).toBe('Barcode ini sudah dipakai produk Kopi ABC Susu.');
    expect(validateNewProduct(draft({ barcode: '' }), taken)).toEqual({});
  });
});

describe('initialStockValues (§1.4 Dampak saat disimpan, E.1)', () => {
  it('berat: 10 kg × Rp26.000/kg → nilai Rp260.000 (mili-rupiah), Harga Beli Terakhir 26.000', () => {
    expect(initialStockValues('kg', 10000, 26000)).toEqual({ stockQty: 10000, inventoryValue: 260_000_000, lastPurchasePrice: 26000 });
  });

  it('pcs: 25 × Rp1.750 → Rp43.750', () => {
    expect(initialStockValues('pcs', 25, 1750)).toEqual({ stockQty: 25, inventoryValue: 43_750_000, lastPurchasePrice: 1750 });
  });

  it('berat pecahan: 4¼ kg × Rp30.000 → Rp127.500', () => {
    expect(initialStockValues('kg', 4250, 30000).inventoryValue).toBe(127_500_000);
  });

  it('Stok Saat Ini 0 → nilai 0, Harga Beli Terakhir kosong sampai Barang Masuk pertama', () => {
    expect(initialStockValues('pcs', 0, 2000)).toEqual({ stockQty: 0, inventoryValue: 0, lastPurchasePrice: null });
  });

  it('produk sampel: Harga Beli Rp1', () => {
    expect(initialStockValues('pcs', 3, 1)).toEqual({ stockQty: 3, inventoryValue: 3000, lastPurchasePrice: 1 });
  });
});

describe('newCategoryError', () => {
  it('kosong / sudah ada / boleh', () => {
    const keys = new Set(['sembako']);
    expect(newCategoryError('  ', keys)).toBe('Isi nama kategori.');
    expect(newCategoryError('SEMBAKO', keys)).toBe('Kategori ini sudah ada. Pilih dari daftar.');
    expect(newCategoryError('Bumbu Dapur', keys)).toBeNull();
  });
  it('dari Kelola Kategori: tanpa ajakan memilih dari daftar', () => {
    expect(newCategoryError('sembako ', new Set(['sembako']), 'kelola')).toBe('Kategori ini sudah ada di daftar.');
  });
});

describe('karakter yang bisa dicetak di nota (Log Q-57)', () => {
  it('nama wajar dengan tanda baca umum → boleh', () => {
    for (const n of ['Roti & Kue', 'Gas LPG 3Kg', 'Kopi 3in1', 'Teh Botol 450 ml', 'Susu "Bendera" (Kaleng)', 'Diskon 10%', "No. #2: A/B + C's"]) {
      expect(unprintableChars(n)).toEqual([]);
    }
  });
  it('emoji dan simbol lain → disebut masing-masing sekali', () => {
    expect(unprintableChars('Kopi 😀 Susu 😀')).toEqual(['😀']);
    expect(unprintableChars('Café ★')).toEqual(['é', '★']);
  });
  it('validasi produk: pesan menyebut karakternya, sebelum cek nama ganda', () => {
    const e = validateNewProduct({ name: 'Kopi ☕', categoryId: 'c', unit: 'pcs', price: 1000, stock: 0, minStock: 0, cost: 0, barcode: '' }, { nameKeys: new Set(['kopi ☕']), barcodes: new Map() });
    expect(e.name).toBe('Karakter “☕” tidak bisa dicetak di nota. Hapus karakter itu.');
  });
  it('kategori: aturan yang sama', () => {
    expect(newCategoryError('Minuman 🍹', new Set())).toBe('Karakter “🍹” tidak bisa dicetak di nota. Hapus karakter itu.');
  });
  it('barcode hanya angka; kosong boleh', () => {
    expect(barcodeError('')).toBeNull();
    expect(barcodeError('8991002101234')).toBeNull();
    expect(barcodeError('8991-ABC')).toBe('Barcode hanya berisi angka. Hapus huruf atau simbolnya.');
    const e = validateNewProduct({ name: 'Kopi', categoryId: 'c', unit: 'pcs', price: 1000, stock: 0, minStock: 0, cost: 0, barcode: '12a' }, { nameKeys: new Set(), barcodes: new Map() });
    expect(e.barcode).toBe('Barcode hanya berisi angka. Hapus huruf atau simbolnya.');
  });
});

describe('pengecekan langsung saat mengetik (Log Q-59)', () => {
  it('nama/barcode yang benar atau masih kosong → belum ada pesan (kolom wajib baru ditandai setelah Simpan)', () => {
    expect(liveDraftErrors({ name: '', barcode: '' })).toEqual({});
    expect(liveDraftErrors({ name: 'Kopi Susu', barcode: '8991' })).toEqual({});
  });
  it('emoji di nama dan huruf di barcode → langsung ada pesan', () => {
    expect(liveDraftErrors({ name: 'Kopi 😀', barcode: '12a' })).toEqual({
      name: 'Karakter “😀” tidak bisa dicetak di nota. Hapus karakter itu.',
      barcode: 'Barcode hanya berisi angka. Hapus huruf atau simbolnya.',
    });
  });
  it('nameCharError: null bila boleh', () => {
    expect(nameCharError('Roti & Kue')).toBeNull();
    expect(nameCharError('Roti 🍞')).not.toBeNull();
  });
});

describe('Nama produk yang muncul lagi (audit B2)', () => {
  it('nama yang dipakai produk lain diberi angka berikutnya yang kosong', () => {
    expect(freeProductName('Kopi', new Set())).toBe('Kopi');
    expect(freeProductName('Kopi', new Set([nameKey('KOPI')]))).toBe('Kopi (2)');
    expect(freeProductName('Kopi', new Set([nameKey('Kopi'), nameKey('Kopi (2)')]))).toBe('Kopi (3)');
  });
});

describe('Barcode kembar beda penulisan (audit menyeluruh 10/12/2026)', () => {
  const taken = { nameKeys: new Set<string>(), barcodes: new Map([['0123456789012', 'Kopi Impor']]) };
  it('UPC-A 12 angka = EAN-13 dengan 0 di depan: dianggap sudah dipakai', () => {
    expect(barcodeOwner(taken, '123456789012')).toBe('Kopi Impor');
    expect(barcodeOwner(taken, '0123456789012')).toBe('Kopi Impor');
    expect(barcodeOwner({ ...taken, barcodes: new Map([['123456789012', 'Teh Impor']]) }, '0123456789012')).toBe('Teh Impor');
    // Beda angka, atau 0 di depan pada panjang lain: bukan barcode yang sama
    expect(barcodeOwner(taken, '1123456789012')).toBeUndefined();
    expect(barcodeOwner({ ...taken, barcodes: new Map([['01234567', 'X']]) }, '1234567')).toBeUndefined();
    expect(barcodeOwner(taken, '')).toBeUndefined();
  });
  it('Tambah Produk menolaknya dengan nama pemiliknya', () => {
    const draft = { name: 'Kopi Lain', categoryId: 'k', unit: 'pcs' as const, price: 1000, stock: 0, minStock: 0, cost: 0, barcode: '123456789012' };
    expect(validateNewProduct(draft, taken).barcode).toBe('Barcode ini sudah dipakai produk Kopi Impor.');
  });
});
