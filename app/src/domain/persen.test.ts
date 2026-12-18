import { applyPersenKey, emptyPersen, persenValue, type PersenEntry, type PersenKey } from './persen';

// Isi baru setelah satu tombol (dulu di persen.ts; hanya dipakai tes, Log Q-362)
const pressPersenKey = (entry: PersenEntry, key: PersenKey): PersenEntry => applyPersenKey(entry, key).entry;

function type(keys: PersenKey[], start: PersenEntry = emptyPersen): string {
  return keys.reduce((e, k) => pressPersenKey(e, k), start).text;
}

describe('Keypad persen (MDR QRIS)', () => {
  test('0,3% dan 0,7%: koma di depan otomatis 0', () => {
    expect(type([',', '3'])).toBe('0,3');
    expect(persenValue(type(['0', ',', '7']))).toBe(0.7);
  });

  test('angka bulat dan 0 di depan diganti', () => {
    expect(type(['0', '2'])).toBe('2');
    expect(type(['1', '0', '0'])).toBe('100');
  });

  test.each<[PersenKey[], PersenKey, string]>([
    [['0', ',', '7'], ',', 'komaSudahAda'],
    [['0', ',', '7', '5'], '1', 'maksDesimal'],
    [['1', '0', '0'], '0', 'lebih100'],
    [['1', '0', '0', ','], '5', 'lebih100'],
  ])('isian %j lalu %s → %s', (keys, key, reason) => {
    expect(applyPersenKey({ text: type(keys), replace: false }, key).rejected).toBe(reason);
  });

  test('Hapus, Kosongkan, mode ubah', () => {
    expect(type([',', '3', 'hapus'])).toBe('0,');
    expect(type(['5', 'kosongkan'])).toBe('');
    expect(type(['1'], { text: '0,7', replace: true })).toBe('1');
  });
});
