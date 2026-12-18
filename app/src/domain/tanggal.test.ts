import { formatTanggalJam, formatTanggalPanjang, twoDigits } from './tanggal';

describe('twoDigits', () => {
  it('angka satu digit diberi 0 di depan, dua digit apa adanya', () => {
    expect(twoDigits(0)).toBe('00');
    expect(twoDigits(9)).toBe('09');
    expect(twoDigits(10)).toBe('10');
    expect(twoDigits(59)).toBe('59');
  });
});

describe('formatTanggalPanjang', () => {
  it('nama hari dan bulan lengkap (Rabu, 28 Oktober 2026)', () => {
    expect(formatTanggalPanjang(new Date(2026, 9, 28))).toBe('Rabu, 28 Oktober 2026');
  });

  it('tanggal satu digit tanpa 0 di depan; Minggu dan Desember', () => {
    expect(formatTanggalPanjang(new Date(2026, 11, 6))).toBe('Minggu, 6 Desember 2026');
  });

  it('awal tahun: Januari dan pergantian tahun', () => {
    expect(formatTanggalPanjang(new Date(2027, 0, 1))).toBe('Jumat, 1 Januari 2027');
  });
});

describe('formatTanggalJam', () => {
  it('dd/mm/yyyy HH:mm dengan dua digit', () => {
    expect(formatTanggalJam(new Date(2026, 9, 28, 10, 15))).toBe('28/10/2026 10:15');
    expect(formatTanggalJam(new Date(2026, 0, 5, 7, 3))).toBe('05/01/2026 07:03');
  });

  it('tengah malam = 00:00 (format 24 jam)', () => {
    expect(formatTanggalJam(new Date(2026, 11, 31, 0, 0))).toBe('31/12/2026 00:00');
    expect(formatTanggalJam(new Date(2026, 11, 31, 23, 59))).toBe('31/12/2026 23:59');
  });
});
