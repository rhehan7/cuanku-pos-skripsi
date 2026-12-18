import { deleteBlockers } from './produk-hapus';

const texts = (...a: Parameters<typeof deleteBlockers>) => deleteBlockers(...a).map((b) => b.text);

describe('deleteBlockers (§1.7 syarat Hapus Produk)', () => {
  it('stok 0 dan tidak di alur belanja → boleh dihapus', () => {
    expect(deleteBlockers({ unit: 'pcs', stock: 0, shopping: [] })).toEqual([]);
    expect(deleteBlockers({ unit: 'kg', stock: 0, shopping: [] })).toEqual([]);
  });

  it('stok masih ada → alasan menyebut sisa stok dengan satuannya (contoh spesifikasi: 25 pcs)', () => {
    expect(deleteBlockers({ unit: 'pcs', stock: 25, shopping: [] })).toEqual([{ kind: 'stok', text: 'Stok masih 25 pcs. Kosongkan lewat Sesuaikan Stok terlebih dahulu.' }]);
  });

  it('stok berat ditulis seperti di daftar produk (gram → kg / pecahan / gram)', () => {
    expect(texts({ unit: 'kg', stock: 4200, shopping: [] })[0]).toBe('Stok masih 4 kg 200 gram. Kosongkan lewat Sesuaikan Stok terlebih dahulu.');
    expect(texts({ unit: 'kg', stock: 250, shopping: [] })[0]).toContain('Stok masih ¼ kg.');
    expect(texts({ unit: 'kg', stock: 1, shopping: [] })[0]).toContain('Stok masih 1 gram.');
  });

  it('stok 1 pcs pun belum boleh (batas tepat di 0)', () => {
    expect(deleteBlockers({ unit: 'pcs', stock: 1, shopping: [] })).toHaveLength(1);
  });

  it('di Rencana Belanja → alasan + jalan keluarnya (Log Q-47 b)', () => {
    expect(deleteBlockers({ unit: 'pcs', stock: 0, shopping: ['rencana'] })).toEqual([{ kind: 'rencana', text: 'Produk masih ada di Rencana Belanja. Keluarkan dulu dari Rencana Belanja.' }]);
  });

  it('beberapa alasan sekaligus: stok dulu, lalu urutan alur belanja, apa pun urutan masukannya', () => {
    const r = deleteBlockers({ unit: 'pcs', stock: 25, shopping: ['riwayat', 'rencana', 'sedang'] });
    expect(r.map((b) => b.kind)).toEqual(['stok', 'rencana', 'sedang', 'riwayat']);
    expect(r[2].text).toBe('Produk sedang dibelanjakan (Sedang Belanja). Selesaikan belanjanya dulu.');
    expect(r[3].text).toBe('Produk ada di Riwayat Belanja yang belum disesuaikan. Sesuaikan belanja itu dulu.');
  });

  it('tempat belanja ganda tidak menggandakan alasan', () => {
    expect(deleteBlockers({ unit: 'pcs', stock: 0, shopping: ['rencana', 'rencana'] })).toHaveLength(1);
  });
});
