import { rupiahRejectMessage } from './rupiah-pesan';
import { applyRupiahKey, emptyRupiah, type RupiahEntry } from './rupiah';

const entry = (text: string): RupiahEntry => ({ text, replace: false });

describe('rupiahRejectMessage', () => {
  it('0 di awal: jelaskan dan beri contoh', () => {
    const result = applyRupiahKey(emptyRupiah, '0');
    expect(result.rejected).toBe('nolDiDepan');
    expect(rupiahRejectMessage('nolDiDepan', emptyRupiah, '0')).toBe('Angka pertama tidak bisa 0. Contoh: 5 lalu 000 = Rp5.000.');
  });

  it('000 di awal: minta angka dulu', () => {
    const result = applyRupiahKey(emptyRupiah, '000');
    expect(result.rejected).toBe('ribuanTanpaAngka');
    expect(rupiahRejectMessage('ribuanTanpaAngka', emptyRupiah, '000')).toBe('Ketik angka dulu sebelum 000. Contoh: 5 lalu 000 = Rp5.000.');
  });

  it('000 membuat lebih dari 9 angka: sebut hasilnya dan batasnya', () => {
    const full = entry('9999999');
    expect(applyRupiahKey(full, '000').rejected).toBe('maksDigit');
    expect(rupiahRejectMessage('maksDigit', full, '000')).toBe('Dengan 000 jadi Rp9.999.999.000, melebihi batas Rp999.999.999.');
  });

  it('angka ke-10: sebut batas dan cara menghapus', () => {
    const full = entry('999999999');
    expect(applyRupiahKey(full, '5').rejected).toBe('maksDigit');
    expect(rupiahRejectMessage('maksDigit', full, '5')).toBe('Paling besar Rp999.999.999. Tekan Hapus untuk menghapus angka terakhir.');
  });

  it('000 saat isian sudah 9 angka: pesan batas biasa (bukan hasil 000)', () => {
    const full = entry('123456789');
    expect(rupiahRejectMessage('maksDigit', full, '000')).toBe('Paling besar Rp999.999.999. Tekan Hapus untuk menghapus angka terakhir.');
  });
});
