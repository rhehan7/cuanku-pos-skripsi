import { emptyEntry } from './jumlah';
import { applyKodeKey, KODE_MAX_DIGITS, kodeRejectMessage, type KodeEntry, type KodeKey } from './kode';

function type(keys: KodeKey[], start: KodeEntry = emptyEntry): string {
  return keys.reduce((entry, key) => applyKodeKey(entry, key).entry, start).text;
}

describe('Keypad kode (Barcode)', () => {
  test('angka ditulis apa adanya: 0 di depan tetap, tanpa titik ribuan', () => {
    expect(type(['0', '1', '2', '3'])).toBe('0123');
    expect(type(['8', '9', '9', '1', '0', '0', '2', '1', '0', '1', '2', '3', '4'])).toBe('8991002101234');
    expect(type(['0', '0'])).toBe('00');
  });

  test('[Hapus] menghapus angka terakhir, [Kosongkan] mengosongkan', () => {
    expect(type(['1', '2', '3', 'hapus'])).toBe('12');
    expect(type(['hapus'])).toBe('');
    expect(type(['1', '2', 'kosongkan'])).toBe('');
  });

  test('isian tersorot (kolom dibuka lagi) diganti ketikan pertama; [Hapus] mengosongkannya', () => {
    const saved = { text: '8991002101234', replace: true };
    expect(type(['5'], saved)).toBe('5');
    expect(type(['hapus'], saved)).toBe('');
  });

  test('barcode lama berhuruf (data sebelum keypad ini) tetap bisa dihapus per karakter', () => {
    expect(type(['hapus'], { text: 'AB-1é', replace: false })).toBe('AB-1');
  });

  test(`lebih dari ${KODE_MAX_DIGITS} angka ditolak dengan penjelasan`, () => {
    const full = { text: '1'.repeat(KODE_MAX_DIGITS), replace: false };
    const result = applyKodeKey(full, '2');
    expect(result.rejected).toBe('terlaluPanjang');
    expect(result.entry).toBe(full);
    expect(kodeRejectMessage('terlaluPanjang')).toContain(`${KODE_MAX_DIGITS} angka`);
  });
});
