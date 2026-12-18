import { CATEGORY_SEARCH_ABOVE, categoryInUse, categoryNameUnchanged, IN_USE_SHOWN, renameCategoryError, searchCategories, showCategorySearch } from './kategori';

describe('renameCategoryError (P-12 ubah nama kategori)', () => {
  const keys = new Set(['sembako', 'minuman']);
  it('kosong → minta diisi', () => {
    expect(renameCategoryError('   ', 'minuman', keys)).toBe('Isi nama kategori.');
  });
  it('nama kategori lain (tanpa beda huruf besar/kecil/spasi) → ditolak', () => {
    expect(renameCategoryError('  SEMBAKO ', 'minuman', keys)).toBe('Nama ini sudah dipakai kategori lain. Pakai nama lain.');
  });
  it('nama sendiri dengan huruf berbeda → boleh', () => {
    expect(renameCategoryError('MINUMAN', 'minuman', keys)).toBeNull();
  });
  it('karakter yang tidak bisa dicetak di nota → ditolak (Log Q-57)', () => {
    expect(renameCategoryError('Minuman ✨', 'minuman', keys)).toBe('Karakter “✨” tidak bisa dicetak di nota. Hapus karakter itu.');
  });
  it('nama baru → boleh', () => {
    expect(renameCategoryError('Minuman Dingin', 'minuman', keys)).toBeNull();
  });
});

describe('categoryNameUnchanged', () => {
  it('spasi berlebih dirapikan dulu', () => {
    expect(categoryNameUnchanged('Bumbu Dapur', '  Bumbu   Dapur ')).toBe(true);
    expect(categoryNameUnchanged('Bumbu Dapur', 'bumbu dapur')).toBe(false);
  });
});

describe('categoryInUse (P-12 Kategori Belum Bisa Dihapus)', () => {
  it('sebut nama, jumlah produk, dan jalan keluarnya', () => {
    expect(categoryInUse('Rokok', 1)).toEqual({ message: '“Rokok” masih dipakai 1 produk. Pindahkan produknya dulu ke kategori lain lewat Edit Produk.', more: null });
  });
  it(`lebih dari ${IN_USE_SHOWN} produk → sisanya disebut jumlahnya`, () => {
    expect(categoryInUse('Sembako', IN_USE_SHOWN).more).toBeNull();
    expect(categoryInUse('Sembako', IN_USE_SHOWN + 3).more).toBe('Dan 3 produk lainnya. Cari di Kelola Produk & Stok.');
  });
});

describe('pencarian kategori (Log Q-51)', () => {
  it(`kolom cari muncul bila kategori lebih dari ${CATEGORY_SEARCH_ABOVE}, atau selama masih ada ketikan`, () => {
    expect(showCategorySearch(CATEGORY_SEARCH_ABOVE, '')).toBe(false);
    expect(showCategorySearch(CATEGORY_SEARCH_ABOVE + 1, '')).toBe(true);
    // Kategori dihapus sampai ≤ 8 saat masih mencari: kolom tetap ada supaya ketikannya bisa dihapus
    expect(showCategorySearch(3, 'ro')).toBe(true);
  });
  it('setiap kata ketikan harus ada di nama, tidak peka huruf besar/kecil', () => {
    const list = [{ name: 'Roti & Kue' }, { name: 'Rokok' }, { name: 'Susu & Olahan' }];
    expect(searchCategories(list, 'RO').map((c) => c.name)).toEqual(['Roti & Kue', 'Rokok']);
    expect(searchCategories(list, 'kue roti').map((c) => c.name)).toEqual(['Roti & Kue']);
    expect(searchCategories(list, '  ')).toHaveLength(3);
    expect(searchCategories(list, 'gas')).toEqual([]);
  });
});
