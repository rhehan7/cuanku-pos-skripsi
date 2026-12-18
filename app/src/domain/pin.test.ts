import { lockLeft, lockSeconds, pinProblem, pinRemembered, rememberLabel, shouldResetPin, waitText, wrongPinMessage } from './pin';

describe('PIN baru (pinProblem)', () => {
  it('6 angka biasa diterima', () => {
    expect(pinProblem('481920')).toBeNull();
    expect(pinProblem('135792')).toBeNull();
    expect(pinProblem('407381')).toBeNull();
  });

  it('bukan 6 angka ditolak', () => {
    expect(pinProblem('12345')).toBe('PIN harus 6 angka.');
    expect(pinProblem('12a456')).toBe('PIN harus 6 angka.');
  });

  it('angka sama semua dan berurutan ditolak dengan alasannya', () => {
    expect(pinProblem('000000')).toMatch(/sama semua/);
    expect(pinProblem('123456')).toMatch(/berurutan/);
    expect(pinProblem('987654')).toMatch(/berurutan/);
    expect(pinProblem('012345')).toMatch(/berurutan/);
  });

  it('pola yang paling sering dipakai ditolak (berulang, berpasangan, tiga-tiga, cermin, daftar umum)', () => {
    for (const p of ['121212', '101010', '123123', '520520', '112233', '111222', '123321', '147258', '102030']) {
      expect(pinProblem(p)).toMatch(/paling sering dipakai/);
    }
  });
});

describe('Kunci sementara setelah salah', () => {
  it('4 salah belum dikunci; 5 salah 30 detik, lalu 1, 2, 5, 15 menit; mulai salah ke-10 30 menit', () => {
    expect([1, 4, 5, 6, 7, 8, 9, 10, 25].map(lockSeconds)).toEqual([0, 0, 30, 60, 120, 300, 900, 1800, 1800]);
  });

  it('pesan menyebut sisa percobaan atau lama menunggu', () => {
    expect(wrongPinMessage(1)).toBe('PIN salah. Sisa 4 kali lagi sebelum dikunci sementara.');
    expect(wrongPinMessage(5)).toBe('PIN salah 5 kali. Coba lagi dalam 30 detik.');
    expect(wrongPinMessage(7)).toBe('PIN salah 7 kali. Coba lagi dalam 2 menit.');
    expect(wrongPinMessage(10)).toBe('PIN salah 10 kali. Coba lagi dalam 30 menit.');
  });

  it('sisa waktu kunci', () => {
    expect(lockLeft(null, 1000)).toBe(0);
    expect(lockLeft(31_000, 1000)).toBe(30);
    expect(lockLeft(1000, 2000)).toBe(0);
    expect(waitText(90)).toBe('1 menit 30 detik');
    expect(waitText(0.2)).toBe('1 detik');
  });
});

describe('PIN diingat', () => {
  const min = 60 * 1000;
  it('Setiap kali: selalu ditanya', () => {
    expect(pinRemembered(0, 1000, 0)).toBe(false);
    expect(rememberLabel(0)).toBe('Setiap kali');
  });

  it('Diingat 5 menit: tidak ditanya sebelum 5 menit, ditanya lagi setelahnya', () => {
    expect(pinRemembered(0, 4 * min, 5)).toBe(true);
    expect(pinRemembered(0, 5 * min, 5)).toBe(false);
    expect(pinRemembered(null, 1000, 5)).toBe(false);
    expect(rememberLabel(15)).toBe('Diingat 15 menit');
  });

  it('pengaturan PIN sendiri selalu ditanya walau masih diingat', () => {
    expect(pinRemembered(0, 1 * min, 15, true)).toBe(false);
  });
});

describe('Atur ulang dari CMS', () => {
  it('hanya bila server punya penanda baru yang belum dilihat HP', () => {
    expect(shouldResetPin(null, null)).toBe(false);
    expect(shouldResetPin('2026-11-09T10:00:00Z', '2026-11-09T10:00:00Z')).toBe(false);
    expect(shouldResetPin('2026-11-10T08:00:00Z', '2026-11-09T10:00:00Z')).toBe(true);
    expect(shouldResetPin('2026-11-10T08:00:00Z', null)).toBe(true);
  });
});
