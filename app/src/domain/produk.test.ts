import {
  formatPrice,
  formatStock,
  lowStockProducts,
  searchProducts,
  searchProductsOrCategory,
  selectAllState,
  sortByName,
  stockStatus,
  suggestedTarget,
  type Product,
  stockAlertCounts,
} from './produk';

const p = (over: Partial<Product>): Product => ({ id: 'x', name: 'Kopi ABC', category: 'Minuman', unit: 'pcs', price: 2000, stock: 25, minStock: 10, ...over });

describe('stockStatus (§1.1 Status stok)', () => {
  it.each([
    [25, 10, 'available'],
    [11, 10, 'available'],
    [10, 10, 'low'],
    [1, 10, 'low'],
    [0, 10, 'out'],
    [5, 0, 'available'],
    [0, 0, 'out'],
  ] as const)('stok %i, minimum %i → %s', (stock, minStock, status) => {
    expect(stockStatus({ stock, minStock })).toBe(status);
  });

  it('produk berat dihitung dalam gram: 4 kg dengan minimum 10 kg → Menipis', () => {
    expect(stockStatus({ stock: 4000, minStock: 10000 })).toBe('low');
  });
});

describe('formatStock (§1.1 Format tampilan stok berat)', () => {
  it.each([
    [4000, '4 kg'],
    [4250, '4¼ kg'],
    [4500, '4½ kg'],
    [4750, '4¾ kg'],
    [4200, '4 kg 200 gram'],
    [500, '½ kg'],
    [200, '200 gram'],
    [0, '0 kg'],
    [250, '¼ kg'],
    [750, '¾ kg'],
  ])('%i gram → %s', (gram, text) => {
    expect(formatStock({ unit: 'kg', stock: gram })).toBe(text);
  });

  it('pcs dengan titik ribuan', () => {
    expect(formatStock({ unit: 'pcs', stock: 1250 })).toBe('1.250 pcs');
  });
});

describe('formatPrice', () => {
  it('harga dengan satuan', () => {
    expect(formatPrice({ unit: 'pcs', price: 2000 })).toBe('Rp2.000/pcs');
    expect(formatPrice({ unit: 'kg', price: 17000 })).toBe('Rp17.000/kg');
  });
});

describe('searchProducts (§1.1 Search)', () => {
  const list = [
    p({ name: 'Kopi ABC Susu', barcode: '8991002101234' }),
    p({ name: 'Gula Pasir' }),
    p({ name: 'Kopi Kapal Api' }),
  ];
  it('nama, tidak peka huruf besar/kecil, semua kata harus ada', () => {
    expect(searchProducts(list, 'KOPI').map((x) => x.name)).toEqual(['Kopi ABC Susu', 'Kopi Kapal Api']);
    expect(searchProducts(list, 'kopi susu').map((x) => x.name)).toEqual(['Kopi ABC Susu']);
  });

  it('barcode (sebagian)', () => {
    expect(searchProducts(list, '89910021').map((x) => x.name)).toEqual(['Kopi ABC Susu']);
  });

  it('kosong → semua; tidak cocok → kosong', () => {
    expect(searchProducts(list, '  ')).toHaveLength(3);
    expect(searchProducts(list, 'teh')).toEqual([]);
  });
});

describe('searchProductsOrCategory (cari juga nama kategori, Log Q-355)', () => {
  const list = [
    p({ name: 'Gudang Garam Surya 12', category: 'Rokok' }),
    p({ name: 'Kopi ABC Susu', category: 'Minuman', barcode: '8991002101234' }),
    p({ name: 'Rokok Filter 12', category: 'Rokok' }),
    p({ name: 'Teh Botol 450 ml', category: 'Minuman' }),
    p({ name: 'Chitato Sapi Panggang', category: 'Makanan Ringan' }),
  ];
  const names = (query: string) => searchProductsOrCategory(list, query).map((x) => x.name);

  it('cocok nama lebih dulu, lalu yang hanya cocok kategorinya (urutan masukan dipertahankan)', () => {
    expect(names('rokok')).toEqual(['Rokok Filter 12', 'Gudang Garam Surya 12']);
    expect(names('MINUMAN')).toEqual(['Kopi ABC Susu', 'Teh Botol 450 ml']);
  });

  it('kata boleh dari nama atau kategori; semua kata harus cocok', () => {
    expect(names('minuman teh')).toEqual(['Teh Botol 450 ml']);
    expect(names('ringan sapi')).toEqual(['Chitato Sapi Panggang']);
    expect(names('rokok susu')).toEqual([]);
  });

  it('barcode tetap dicari; ketikan kosong → semua', () => {
    expect(names('89910021')).toEqual(['Kopi ABC Susu']);
    expect(searchProductsOrCategory(list, ' ')).toHaveLength(5);
  });
});

describe('sortByName / lowStockCount', () => {
  it('alfabetis berdasarkan nama, tidak peka huruf besar/kecil', () => {
    expect(sortByName([p({ name: 'telur' }), p({ name: 'Beras' }), p({ name: 'air Mineral' })]).map((x) => x.name)).toEqual([
      'air Mineral',
      'Beras',
      'telur',
    ]);
  });

});

describe('lowStockProducts (§1.1 Urutan card, §1.3)', () => {
  it('contoh spesifikasi: Habis di atas, lalu Menipis dari rasio stok/minimum terkecil; Tersedia tidak ikut', () => {
    const list = [
      p({ name: 'Minyak Goreng', stock: 2, minStock: 5 }),
      p({ name: 'Kopi ABC', stock: 3, minStock: 10 }),
      p({ name: 'Telur', unit: 'kg', stock: 1000, minStock: 5000 }),
      p({ name: 'Gula Pasir', unit: 'kg', stock: 0, minStock: 10000 }),
      p({ name: 'Air Mineral', stock: 48, minStock: 12 }),
    ];
    expect(lowStockProducts(list).map((x) => x.name)).toEqual(['Gula Pasir', 'Telur', 'Kopi ABC', 'Minyak Goreng']);
  });

  it('beberapa Habis → urut nama; rasio sama → urut nama', () => {
    const list = [p({ name: 'Zebra', stock: 0 }), p({ name: 'Apel', stock: 0 }), p({ name: 'Mie', stock: 5, minStock: 10 }), p({ name: 'Kecap', stock: 1, minStock: 2 })];
    expect(lowStockProducts(list).map((x) => x.name)).toEqual(['Apel', 'Zebra', 'Kecap', 'Mie']);
  });
});

describe('suggestedTarget (§4.2 Minimum Disarankan = 2 × minimum − stok, Log Q-206 A)', () => {
  it.each([
    ['pcs', 3, 10, 17],
    ['pcs', 9, 10, 11],
    // Stok tepat = minimum (sudah menipis): setelah dibeli stok = 2 × minimum, tidak langsung menipis lagi
    ['pcs', 10, 10, 10],
    ['pcs', 0, 0, 1],
    ['kg', 4000, 10000, 16000],
    // 2 × 10 kg − 9,8 kg = 10,2 kg → dibulatkan ke atas per ¼ kg = 10,25 kg
    ['kg', 9800, 10000, 10250],
    ['kg', 0, 0, 1000],
  ] as const)('%s stok %i, minimum %i → %i', (unit, stock, minStock, target) => {
    expect(suggestedTarget({ unit, stock, minStock })).toBe(target);
  });
});

describe('selectAllState (Pilih Semua)', () => {
  it('none / some / all dari yang bisa dipilih', () => {
    expect(selectAllState(['a', 'b'], new Set())).toBe('none');
    expect(selectAllState(['a', 'b'], new Set(['a']))).toBe('some');
    expect(selectAllState(['a', 'b'], new Set(['a', 'b', 'x']))).toBe('all');
  });
});

describe('stockAlertCounts (Log Q-302)', () => {
  it('memisahkan produk Habis dan Menipis; stok aman tidak dihitung', () => {
    const counts = stockAlertCounts([
      { stock: 0, minStock: 5 },
      { stock: -2, minStock: 0 },
      { stock: 3, minStock: 5 },
      { stock: 5, minStock: 5 },
      { stock: 6, minStock: 5 },
    ]);
    expect(counts).toEqual({ out: 2, low: 2 });
  });
  it('tanpa produk: nol semua', () => {
    expect(stockAlertCounts([])).toEqual({ out: 0, low: 0 });
  });
});
