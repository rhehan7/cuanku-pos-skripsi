import { sameData } from './data';

describe('sameData', () => {
  it('isi sama (objek berbeda) → sama', () => {
    expect(sameData([{ id: '1', name: 'Kopi', stock: 2 }], [{ id: '1', name: 'Kopi', stock: 2 }])).toBe(true);
  });
  it('ada yang berubah (stok, urutan, jumlah baris) → beda', () => {
    expect(sameData([{ id: '1', stock: 2 }], [{ id: '1', stock: 3 }])).toBe(false);
    expect(sameData([{ id: '1' }, { id: '2' }], [{ id: '2' }, { id: '1' }])).toBe(false);
    expect(sameData([{ id: '1' }], [])).toBe(false);
  });
});
