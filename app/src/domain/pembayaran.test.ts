import { cashPayment, cashShortMessage, debtPayment, mdrFee, quickCash, roundingNote, unusualChange, cashFieldNote, debtPaidNote, debtSaveBlocked } from './pembayaran';

describe('Tunai (§2.6)', () => {
  it('kembalian = uang diterima − total (mockup: 100.000 − 57.500)', () => {
    expect(cashPayment(57500, 100000)).toEqual({ change: 42500, shortBy: 0 });
  });
  it('uang pas → kembalian 0, boleh disimpan', () => {
    expect(cashPayment(57500, 57500)).toEqual({ change: 0, shortBy: 0 });
  });
  it('uang kurang → tanpa kembalian, alasan dengan kekurangannya (Q-02)', () => {
    const r = cashPayment(57500, 50000);
    expect(r).toEqual({ change: null, shortBy: 7500 });
    expect(cashShortMessage(r.shortBy)).toBe('Uang diterima masih kurang Rp7.500');
  });
});

describe('Biaya MDR QRIS (§2.6)', () => {
  it('contoh spesifikasi: Rp57.500 × 0,3% = 172,5 → Rp173 (setengah ke atas)', () => {
    expect(mdrFee(57500, 0.3)).toBe(173);
  });
  it('di bawah setengah dibulatkan ke bawah', () => {
    // 10.100 × 0,7% = 70,7 → 71; 10.000 × 0,7% = 70
    expect(mdrFee(10100, 0.7)).toBe(71);
    expect(mdrFee(10000, 0.7)).toBe(70);
    // 1.234 × 0,3% = 3,702 → 4; 1.150 × 0,3% = 3,45 → 3
    expect(mdrFee(1234, 0.3)).toBe(4);
    expect(mdrFee(1150, 0.3)).toBe(3);
  });
  it('dua desimal tanpa galat pecahan (0,15%)', () => {
    // 30.000 × 0,15% = 45 tepat
    expect(mdrFee(30000, 0.15)).toBe(45);
  });
  it('MDR 0 atau nominal 0 → tanpa biaya', () => {
    expect(mdrFee(57500, 0)).toBe(0);
    expect(mdrFee(0, 0.3)).toBe(0);
  });
  it('DP hutang lewat QRIS: MDR dari nominal DP', () => {
    expect(mdrFee(20000, 0.3)).toBe(60);
  });
});

describe('Hutang (§2.6)', () => {
  it('mockup: Total 57.500, dibayar sekarang 20.000 → sisa 37.500', () => {
    expect(debtPayment(57500, 20000)).toEqual({ valid: true, remaining: 37500 });
  });
  it('kosong/0 → seluruh Total jadi hutang', () => {
    expect(debtPayment(57500, 0)).toEqual({ valid: true, remaining: 57500 });
  });
  it('dibayar sekarang harus kurang dari Total', () => {
    expect(debtPayment(57500, 57500).valid).toBe(false);
    expect(debtPayment(57500, 60000).valid).toBe(false);
  });
});

describe('Keterangan "termasuk pembulatan" (§2.3)', () => {
  it('contoh spesifikasi: Kopi +100, Telur +300, Gula 0 → +Rp400', () => {
    expect(roundingNote(100 + 300 + 0)).toBe('termasuk pembulatan +Rp400');
  });
  it('Ke terdekat bisa minus: −100 − 200 → −Rp300', () => {
    expect(roundingNote(-100 - 200)).toBe('termasuk pembulatan −Rp300');
  });
  it('0 → tidak muncul', () => {
    expect(roundingNote(0)).toBeNull();
  });
});

describe('Tombol cepat Uang Diterima (§2.6, Log Q-133)', () => {
  it('nominal di atas Total tanpa lembar yang sia-sia', () => {
    expect(quickCash(57500)).toEqual([60000, 100000]);
    // Nominal ketiga = pecahan bulat Rp50.000 / kelipatannya (Log Q-137)
    expect(quickCash(36000)).toEqual([40000, 50000, 100000]);
    expect(quickCash(12300)).toEqual([15000, 20000, 50000]);
    expect(quickCash(4500)).toEqual([5000, 10000, 50000]);
    expect(quickCash(121000)).toEqual([125000, 130000, 150000]);
    // Laporan pemilik: Rp180.000 (= 100+50+20+10) tidak masuk akal untuk Rp168.500, karena Rp170.000 sudah cukup
    expect(quickCash(168500)).toEqual([170000, 200000]);
    expect(quickCash(167500)).toEqual([170000, 200000]);
  });

  it('hanya yang masuk akal: bisa kurang dari dua tombol', () => {
    // Rp95.000: dibayar selembar Rp100.000; Rp150.000/Rp200.000 berisi lembar yang sia-sia
    expect(quickCash(95000)).toEqual([100000]);
    // Rp100.000 pas: semua nominal di atasnya berisi lembar yang sia-sia, cukup Uang Pas
    expect(quickCash(100000)).toEqual([]);
    expect(quickCash(0)).toEqual([]);
  });
});

describe('Kembalian tidak wajar (Log Q-101 e)', () => {
  it('kembalian Rp100.000 atau lebih ditanyakan', () => {
    expect(unusualChange(57500, 100000)).toBeNull();
    expect(unusualChange(57500, 157499)).toBeNull();
    expect(unusualChange(57500, 1000000)).toBe('Uang diterima Rp1.000.000 untuk Total Rp57.500, jadi kembalian Rp942.500. Mungkin ada angka nol yang kelebihan.');
    expect(unusualChange(5000, 105000)).not.toBeNull();
  });
});

describe('Keterangan kolom Uang Diterima (Log Q-132)', () => {
  it('selama diketik "belum cukup" tampil bila digitnya sudah sama dengan Total; setelah ditutup selalu', () => {
    expect(cashFieldNote(36000, 0, true)).toBeNull();
    // "3", "36", "360", "3600" dari 36.000: belum selesai diketik
    expect(cashFieldNote(36000, 3600, true)).toBeNull();
    // 5 digit tetapi kurang: tampil
    expect(cashFieldNote(36000, 30000, true)).toEqual({ text: 'Uang diterima belum cukup.', error: true });
    // Keypad ditutup: selalu tampil
    expect(cashFieldNote(36000, 3600, false)?.error).toBe(true);
    expect(cashFieldNote(36000, 50000, true)).toBeNull();
  });

  it('kembalian Rp100.000 atau lebih diingatkan tanpa mengulang angkanya', () => {
    expect(cashFieldNote(36000, 1000000, true)).toEqual({ text: 'Kembalian sangat besar. Cek angka nolnya.', error: false });
    // Total kecil dibayar selembar Rp100.000: wajar
    expect(cashFieldNote(5000, 100000, false)).toBeNull();
  });
});

describe('Hutang: Dibayar sekarang (§2.6)', () => {
  it('harus kurang dari Total; kosong = seluruhnya hutang', () => {
    expect(debtPaidNote(57500, 0)).toBeNull();
    expect(debtPaidNote(57500, 20000)).toBeNull();
    expect(debtPaidNote(57500, 57500)).toBe('Harus kurang dari Total. Kalau dibayar penuh, pilih Tunai.');
    expect(debtPaidNote(57500, 60000)).not.toBeNull();
  });

  it('[Simpan sebagai Hutang] butuh pelanggan dan Dibayar sekarang yang sah', () => {
    expect(debtSaveBlocked(false, 57500, 0)).toBe('Pilih pelanggan dulu. Hutang wajib memakai nama pelanggan.');
    expect(debtSaveBlocked(true, 57500, 60000)).not.toBeNull();
    expect(debtSaveBlocked(true, 57500, 20000)).toBeNull();
  });
});
