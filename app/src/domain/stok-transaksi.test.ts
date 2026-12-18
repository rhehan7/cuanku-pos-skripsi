import { toRupiah } from './nilai-persediaan';
import { cancel, edit, sell, StockShortError, type StockValue } from './stok-transaksi';

const map = (entries: Record<string, StockValue>) => new Map(Object.entries(entries));

describe('Stok saat transaksi disimpan, dibatalkan, diedit (E.1, E.4, Log Q-92)', () => {
  // Contoh E.4: Kopi 25 pcs bernilai Rp43.750 (Harga Modal 1.750), Telur 4,5 kg bernilai Rp119.250 (26.500/kg)
  const awal = map({ kopi: { stock: 25, value: 43_750_000 }, telur: { stock: 4500, value: 119_250_000 } });

  it('contoh E.4: HPP Kopi 13 pcs 22.750 + Telur 600 g 15.900 = 38.650', () => {
    const { sold, after } = sell(awal, [
      { productId: 'kopi', qty: 13 },
      { productId: 'telur', qty: 600 },
    ]);
    expect(sold.map((l) => l.hpp)).toEqual([22750, 15900]);
    expect(after.get('kopi')).toEqual({ stock: 12, value: 21_000_000 });
    expect(after.get('telur')).toEqual({ stock: 3900, value: 103_350_000 });
    // Keadaan awal tidak ikut berubah (pemanggil bisa membatalkan bila penyimpanan gagal)
    expect(awal.get('kopi')).toEqual({ stock: 25, value: 43_750_000 });
  });

  it('jumlah melebihi stok ditolak, tanpa mengubah apa pun', () => {
    expect(() => sell(awal, [{ productId: 'kopi', qty: 26 }])).toThrow(StockShortError);
    expect(() => sell(awal, [{ productId: 'tidak-ada', qty: 1 }])).toThrow(StockShortError);
  });

  it('batal mengembalikan stok dan nilai tepat sebesar HPP tercatat', () => {
    const { sold, after } = sell(awal, [{ productId: 'kopi', qty: 13 }]);
    expect(cancel(after, sold).get('kopi')).toEqual({ stock: 25, value: 43_750_000 });
  });

  it('Gula 3 pcs Rp10.000: jual A, B, C, batal B → HPP Valid + nilai sisa = Rp10.000 (tanpa Rp1 hilang)', () => {
    let s = map({ gula: { stock: 3, value: 10_000_000 } });
    const tx = [1, 2, 3].map(() => {
      const r = sell(s, [{ productId: 'gula', qty: 1 }]);
      s = r.after;
      return r.sold;
    });
    expect(tx.map((t) => t[0].hpp)).toEqual([3333, 3334, 3333]);
    s = cancel(s, tx[1]);
    expect(tx[0][0].hpp + tx[2][0].hpp + toRupiah(s.get('gula')!.value)).toBe(10_000);
    expect(s.get('gula')!.stock).toBe(1);
  });

  it('edit: item lama kembali dulu, jadi 13 → 25 pcs boleh walau stok sisa hanya 12', () => {
    const first = sell(awal, [{ productId: 'kopi', qty: 13 }]);
    const r = edit(first.after, first.sold, [{ productId: 'kopi', qty: 25 }]);
    expect(r.sold[0].hpp).toBe(43750);
    expect(r.after.get('kopi')).toEqual({ stock: 0, value: 0 });
  });

  it('edit: item dihapus dari transaksi → stoknya kembali utuh, item baru dihitung dari keadaan terbaru', () => {
    const first = sell(awal, [
      { productId: 'kopi', qty: 13 },
      { productId: 'telur', qty: 600 },
    ]);
    const r = edit(first.after, first.sold, [{ productId: 'telur', qty: 250 }]);
    expect(r.after.get('kopi')).toEqual(awal.get('kopi'));
    expect(r.sold).toEqual([{ productId: 'telur', qty: 250, hpp: 6625 }]);
  });

  it('edit yang stoknya tidak cukup ditolak, keadaan sebelum edit tetap', () => {
    const first = sell(awal, [{ productId: 'kopi', qty: 13 }]);
    expect(() => edit(first.after, first.sold, [{ productId: 'kopi', qty: 26 }])).toThrow(StockShortError);
    expect(first.after.get('kopi')).toEqual({ stock: 12, value: 21_000_000 });
  });
});
