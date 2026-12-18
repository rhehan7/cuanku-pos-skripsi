import { formatKode, kodeCount, kodeLengkap, pesanKodeDitolak } from './aktivasi';

describe('formatKode', () => {
  it.each([
    ['khr7q4m', 'KHR-7Q4M'],
    ['KHR-7Q4M', 'KHR-7Q4M'],
    ['khr 7q4m', 'KHR-7Q4M'],
    ['kh', 'KH'],
    // Strip baru muncul di karakter ke-4: menghapus mundur dari "KHR-7" ke "KHR" tidak tersangkut
    ['KHR', 'KHR'],
    ['KHR-', 'KHR'],
    ['KHR7', 'KHR-7'],
    ['', ''],
  ])('%s → %s', (raw, text) => {
    expect(formatKode(raw)).toEqual({ text, rejected: [], tooLong: false });
  });

  it('huruf/angka yang mirip dibuang dan dicatat untuk dijelaskan', () => {
    expect(formatKode('k0hr1')).toEqual({ text: 'KHR', rejected: ['0', '1'], tooLong: false });
    expect(formatKode('khr-7q4m.')).toMatchObject({ text: 'KHR-7Q4M', rejected: ['.'] });
  });

  it('lebih dari 7 huruf/angka → kelebihan dibuang', () => {
    expect(formatKode('KHR-7Q4MX')).toEqual({ text: 'KHR-7Q4M', rejected: [], tooLong: true });
  });
});

describe('kodeLengkap', () => {
  it('7 huruf/angka tanpa strip', () => {
    expect(kodeCount('KHR-7Q')).toBe(5);
    expect(kodeLengkap('KHR-7Q4M')).toBe(true);
    expect(kodeLengkap('KHR-7Q4')).toBe(false);
  });
});

describe('pesanKodeDitolak', () => {
  it('menyebut karakter mirip yang diketik', () => {
    expect(pesanKodeDitolak(['O'])).toBe('Kode tidak memakai huruf O, supaya tidak tertukar. Periksa lagi kodenya.');
    expect(pesanKodeDitolak(['0', 'I', 'L'])).toBe('Kode tidak memakai angka 0, huruf I atau huruf L, supaya tidak tertukar. Periksa lagi kodenya.');
  });

  it('tanda baca → pesan umum', () => {
    expect(pesanKodeDitolak(['.'])).toBe('Kode hanya berisi huruf dan angka. Periksa lagi kodenya.');
    expect(pesanKodeDitolak(['O', '#'])).toBe('Kode hanya berisi huruf dan angka. Periksa lagi kodenya.');
  });
});
