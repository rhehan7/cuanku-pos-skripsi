import { rupiahRejectMessage } from './rupiah-pesan';
import {
  applyRupiahKey,
  emptyRupiah,
  formatMinusRupiah,
  formatRupiah,
  formatRupiahDigits,
  rupiahValue,
  type RupiahEntry,
  type RupiahKey,
} from './rupiah';

// Isi baru setelah satu tombol (dulu di rupiah.ts; hanya dipakai tes, Log Q-362)
const pressRupiahKey = (entry: RupiahEntry, key: RupiahKey): RupiahEntry => applyRupiahKey(entry, key).entry;

/** Tekan beberapa tombol berurutan, kembalikan isi field. */
function type(keys: RupiahKey[], start: RupiahEntry = emptyRupiah): string {
  return keys.reduce((e, k) => pressRupiahKey(e, k), start).text;
}

describe('C.3 Keypad Rupiah: mengetik', () => {
  test('30500 tampil 30.500 (titik ribuan otomatis)', () => {
    const text = type(['3', '0', '5', '0', '0']);
    expect(text).toBe('30500');
    expect(formatRupiahDigits(text)).toBe('30.500');
  });

  test('[000] menambah tiga nol sekaligus: 5 lalu 000 = 5.000', () => {
    expect(formatRupiahDigits(type(['5', '000']))).toBe('5.000');
    expect(formatRupiahDigits(type(['1', '2', '000', '000']))).toBe('12.000.000');
  });

  test('[Hapus] menghapus satu angka; [Kosongkan] mengosongkan', () => {
    expect(type(['3', '0', '5', '0', '0', 'hapus'])).toBe('3050');
    expect(type(['5', '000', 'hapus'])).toBe('500');
    expect(type(['5', '000', 'kosongkan'])).toBe('');
    expect(type(['hapus'])).toBe('');
  });

  test('kosong bernilai 0 dan tampil "0"', () => {
    expect(rupiahValue('')).toBe(0);
    expect(formatRupiahDigits('')).toBe('0');
  });
});

describe('C.3 Keypad Rupiah: tombol yang ditolak (dijelaskan ke user)', () => {
  test.each<[RupiahKey[], RupiahKey, string]>([
    [[], '0', 'nolDiDepan'],
    [[], '000', 'ribuanTanpaAngka'],
    [['9', '9', '9', '9', '9', '9', '9', '9', '9'], '1', 'maksDigit'],
    [['1', '2', '3', '4', '5', '6', '7'], '000', 'maksDigit'],
  ])('isian %j lalu %s → %s', (keys, key, reason) => {
    const entry = { text: type(keys), replace: false };
    const result = applyRupiahKey(entry, key);
    expect(result.rejected).toBe(reason);
    expect(result.entry).toBe(entry);
  });

  test('9 angka masih boleh (Rp999.999.999), 000 boleh selama muat', () => {
    expect(formatRupiahDigits(type(['9', '9', '9', '000', '000']))).toBe('999.000.000');
    expect(applyRupiahKey({ text: '999999', replace: false }, '000').rejected).toBeUndefined();
  });

  test('pesan memakai nominal yang sedang diketik', () => {
    expect(rupiahRejectMessage('maksDigit', { text: '1234567', replace: false }, '000')).toContain('Rp1.234.567.000');
    expect(rupiahRejectMessage('maksDigit', { text: '999999999', replace: false }, '1')).toContain('Rp999.999.999');
    expect(rupiahRejectMessage('ribuanTanpaAngka', emptyRupiah, '000')).toContain('5 lalu 000 = Rp5.000');
  });
});

describe('Mode ubah (angka lama tersorot)', () => {
  const old: RupiahEntry = { text: '30500', replace: true };

  test('ketikan pertama menggantikan angka lama', () => {
    expect(type(['3', '2', '000'], old)).toBe('32000');
  });

  test('[Hapus] mengosongkan, 0 pertama tetap ditolak', () => {
    expect(type(['hapus'], old)).toBe('');
    expect(applyRupiahKey(old, '0').rejected).toBe('nolDiDepan');
  });
});

describe('formatRupiah', () => {
  test.each([
    [0, 'Rp0'],
    [500, 'Rp500'],
    [57500, 'Rp57.500'],
    [1250000, 'Rp1.250.000'],
    [-7500, '-Rp7.500'],
  ])('%d → %s', (n, s) => expect(formatRupiah(n)).toBe(s));
});

describe('formatMinusRupiah (pengurangan)', () => {
  it('minus tipografi (−) di depan Rp, bukan tanda hubung', () => {
    expect(formatMinusRupiah(5000)).toBe('−Rp5.000');
    expect(formatMinusRupiah(1250000)).toBe('−Rp1.250.000');
  });
});
