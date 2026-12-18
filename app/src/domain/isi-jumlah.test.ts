import { altModeLabel, altModeNote, costForQty, customPriceNote, otherMode } from './isi-jumlah';

describe('Isi Jumlah (§2.2)', () => {
  it('checkbox menawarkan cara hitung yang bukan bawaan', () => {
    expect(altModeLabel('sisa')).toBe('Semua pakai harga grosir');
    expect(altModeLabel('semua')).toBe('Sisa pakai harga eceran');
    expect(otherMode('sisa')).toBe('semua');
  });

  it('keterangan checkbox: harga cara lain, atau "(harganya sama)"', () => {
    expect(altModeNote(23500, 24000)).toBe('(Rp23.500)');
    expect(altModeNote(19000, 19000)).toBe('(harganya sama)');
  });

  it('harga sendiri lebih rendah = diskon, lebih tinggi = bukan diskon, sama = tanpa keterangan', () => {
    expect(customPriceNote(23500, 23000)).toEqual({ kind: 'diskon', text: 'Diskon Rp500 dari harga hitungan' });
    expect(customPriceNote(23500, 24000)).toEqual({ kind: 'lebih', text: '+Rp500 dari harga hitungan Rp23.500', sub: '(bukan diskon, tidak tampil di nota)' });
    expect(customPriceNote(23500, 23500)).toBeNull();
  });

  it('harga modal untuk jumlah beli dari nilai persediaan', () => {
    // Kopi: 25 pcs bernilai Rp43.750 (mili-rupiah) → 13 pcs = Rp22.750 (contoh E.4: 13 × 1.750)
    expect(costForQty(43_750_000, 25, 13)).toBe(22750);
    // Telur: 4,5 kg bernilai Rp119.250 → 600 g = Rp15.900 (contoh E.4: 0,6 × 26.500)
    expect(costForQty(119_250_000, 4500, 600)).toBe(15900);
    expect(costForQty(0, 0, 5)).toBe(0);
  });
});
