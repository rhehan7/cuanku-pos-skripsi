import { returnOut, takeOut, toRupiah, valueOut } from './nilai-persediaan';

// Angka rupiah barang masuk = nilai sesudah − sebelum, dibulatkan (dulu di nilai-persediaan.ts; hanya dipakai tes, Log Q-362)
const rupiahIn = (valueBefore: number, valueAfter: number): number => toRupiah(valueAfter) - toRupiah(valueBefore);

describe('Nilai Persediaan tanpa selisih (E.1, Log Q-91, Q-92)', () => {
  it('pembulatan rupiah setengah ke atas', () => {
    expect([toRupiah(0), toRupiah(499), toRupiah(500), toRupiah(3_333_333), toRupiah(6_666_667)]).toEqual([0, 0, 1, 3333, 6667]);
  });

  it('contoh Q-91: Gula 3 pcs Rp10.000 dijual satu per satu → 3.333 + 3.334 + 3.333 = 10.000', () => {
    let value = 10_000_000;
    const hpp: number[] = [];
    for (let stock = 3; stock > 0; stock--) {
      const r = takeOut(value, stock, 1);
      hpp.push(r.rupiah);
      value = r.valueAfter;
    }
    expect(hpp).toEqual([3333, 3334, 3333]);
    expect(value).toBe(0);
  });

  it('contoh E.4: Kopi 13 pcs dari 25 pcs bernilai 43.750 → 22.750; Telur 600 g dari 4,5 kg bernilai 119.250 → 15.900', () => {
    expect(takeOut(43_750_000, 25, 13).rupiah).toBe(22750);
    expect(takeOut(119_250_000, 4500, 600).rupiah).toBe(15900);
  });

  it('barang terakhir mengambil seluruh sisa nilai; stok 0 / jumlah 0 tidak mengubah apa pun', () => {
    expect(valueOut(3_333_333, 1, 1)).toBe(3_333_333);
    expect(takeOut(3_333_333, 1, 1)).toEqual({ rupiah: 3333, valueAfter: 0 });
    expect(takeOut(0, 0, 1)).toEqual({ rupiah: 0, valueAfter: 0 });
    expect(takeOut(5_000, 2, 0)).toEqual({ rupiah: 0, valueAfter: 5_000 });
  });

  it('pembatalan penjualan di tengah tidak meninggalkan Rp1 (urutan jual A, B, C lalu batal B)', () => {
    let value = 10_000_000;
    const a = takeOut(value, 3, 1);
    const b = takeOut(a.valueAfter, 2, 1);
    const c = takeOut(b.valueAfter, 1, 1);
    value = returnOut(c.valueAfter, b.rupiah);
    // HPP yang masih Valid (A + C) + nilai sisa = uang belanja
    expect(a.rupiah + c.rupiah + toRupiah(value)).toBe(10_000);
  });

  /**
   * Bukti aturan konsisten: ribuan urutan kejadian acak (Barang Masuk, Pemberian Sampel/Koreksi Tambah berpecahan, jual,
   * rusak, batal jual) pada produk pcs dan berat. Setelah setiap kejadian: Σ rupiah masuk − Σ rupiah keluar yang masih
   * berlaku = nilai sekarang dibulatkan; nilai tidak pernah minus; stok 0 → nilai 0.
   */
  it('acak: tidak pernah ada selisih, dalam urutan kejadian apa pun', () => {
    // Pembangkit acak sederhana dengan benih tetap supaya hasil tes selalu sama (mulberry32)
    let seed = 20261104;
    const rand = () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const int = (min: number, max: number) => min + Math.floor(rand() * (max - min + 1));

    for (let run = 0; run < 2000; run++) {
      const weight = run % 2 === 1;
      let stock = 0;
      let value = 0;
      let ins = 0;
      // Barang keluar yang masih berlaku (belum dibatalkan): jumlah dan angka rupiahnya
      const outs: { qty: number; rupiah: number }[] = [];
      for (let step = 0; step < 40; step++) {
        const kind = stock === 0 ? 0 : int(0, 4);
        if (kind === 0) {
          // Barang Masuk: Total Biaya rupiah bulat
          const qty = weight ? int(1, 5000) : int(1, 20);
          const before = value;
          value += int(1, 200_000) * 1000;
          stock += qty;
          ins += rupiahIn(before, value);
        } else if (kind === 1) {
          // Pemberian Sampel / Koreksi Tambah: nilai berpecahan mili (gram × harga per kg, atau × Harga Modal)
          const qty = weight ? int(1, 999) : int(1, 5);
          const before = value;
          value += weight ? qty * int(1, 90_000) : Math.round((value * qty) / stock);
          stock += qty;
          ins += rupiahIn(before, value);
        } else if (kind <= 3) {
          // Jual / rusak / hilang
          const qty = int(1, stock);
          const r = takeOut(value, stock, qty);
          value = r.valueAfter;
          stock -= qty;
          outs.push({ qty, rupiah: r.rupiah });
        } else if (outs.length) {
          // Batalkan salah satu barang keluar yang lalu (bukan selalu yang terakhir)
          const [o] = outs.splice(int(0, outs.length - 1), 1);
          value = returnOut(value, o.rupiah);
          stock += o.qty;
        }
        const out = outs.reduce((s, o) => s + o.rupiah, 0);
        expect(ins - out).toBe(toRupiah(value));
        expect(value).toBeGreaterThanOrEqual(0);
        if (stock === 0) expect(value).toBe(0);
      }
    }
  });
});
