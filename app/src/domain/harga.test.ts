import { belowCostMessage, extremeBuyPrice, extremeCustomPrice, extremePriceChange, farApart, isBelowCost, packageBelowCostMessage, showBelowCost } from './harga';

describe('Harga beli lebih mahal dari harga jual', () => {
  test.each([
    [20000, 26000, true],
    [30500, 26000, false],
    [26000, 26000, false], // sama: tidak rugi, bukan error
    [0, 26000, false], // harga jual belum diisi
    [20000, 0, false], // harga beli belum diisi
  ])('jual %d, beli %d → %s', (sell, cost, expected) => {
    expect(isBelowCost(sell, cost)).toBe(expected);
  });

  // Log Q-96: modal Rp26.000 (5 digit), harga jual sedang diketik
  test.each([
    [3, true, false], // "3" dari 30.500: digit masih kurang, belum tampil
    [2300, true, false], // 4 digit < 5 digit: belum tampil selama diketik
    [20000, true, true], // 5 digit dan lebih murah: tampil walau keypad masih terbuka
    [2300, false, true], // keypad ditutup: selalu tampil
    [30500, true, false], // tidak rugi
  ])('jual %d (sedang diketik: %s) → pesan tampil %s', (sell, typing, expected) => {
    expect(showBelowCost(sell, 26000, typing)).toBe(expected);
  });

  test('pesan menyebut kedua harga, per satuan', () => {
    expect(belowCostMessage(20000, 26000, '/kg')).toBe(
      'Harga beli Rp26.000/kg lebih mahal dari harga jual Rp20.000/kg. Produk ini dijual rugi. Periksa lagi angkanya!',
    );
  });

  test('harga paket di bawah modal dibandingkan per paket utuh (C.5)', () => {
    expect(packageBelowCostMessage('5 pcs', 20000, 100000)).toBe(
      'Harga paket 5 pcs Rp20.000 lebih murah dari harga modalnya Rp100.000. Produk ini dijual rugi. Periksa lagi angkanya!',
    );
  });

  test('harga berubah jauh (10 kali lipat) → konfirmasi; perubahan wajar → tidak (Log Q-101 e)', () => {
    expect(extremePriceChange(25000, 250000, '/pcs')).toBe(
      'Harga Jual baru Rp250.000/pcs jauh lebih mahal dari sebelumnya Rp25.000/pcs (10 kali lipat). Mungkin ada angka nol yang kelebihan.',
    );
    expect(extremePriceChange(25000, 2500, '/pcs')).toBe('Harga Jual baru Rp2.500/pcs jauh lebih murah dari sebelumnya Rp25.000/pcs. Mungkin ada angka nol yang kurang.');
    expect(extremePriceChange(25000, 240000)).toBeNull(); // 9,6×: masih wajar
    expect(extremePriceChange(25000, 30000)).toBeNull();
    expect(extremePriceChange(0, 30000)).toBeNull();
  });

  test('angka 10 kali lipat di Barang Masuk dan harga sendiri (Log Q-101 e)', () => {
    expect([farApart(1000, 10000), farApart(1000, 100), farApart(1000, 9999), farApart(0, 5)]).toEqual(['naik', 'turun', null, null]);
    expect(extremeBuyPrice(1900, 19000, '/pcs')).toBe(
      'Harga beli Rp19.000/pcs jauh berbeda dari harga beli terakhir Rp1.900/pcs. Mungkin ada angka nol yang kelebihan atau kurang di Jumlah atau Total Biaya.',
    );
    expect(extremeBuyPrice(null, 19000)).toBeNull();
    expect(extremeCustomPrice(26000, 2600)).toBe('Harga yang dimasukkan Rp2.600 jauh berbeda dari harga hitungan Rp26.000. Mungkin ada angka nol yang kelebihan atau kurang.');
    expect(extremeCustomPrice(26000, 25000)).toBeNull();
  });
});
