import {
  defaultPeriod,
  periodSentence,
  defaultPeriodName,
  isTransactionLocked,
  nextDay,
  nextPeriodStart,
  periodOf,
  periodProblem,
  periodStatus,
  type LoyaltyPeriod, activeEditProblem, canDeletePeriod, canEditPeriod, laterPeriods, showEditPeriod } from './loyalitas-periode';

// Contoh spesifikasi §5.3/§5.8: 2025/2026 (1 Apr 2025 – 20 Mar 2026), 2026/2027 (21 Mar 2026 – 20 Mar 2027)
const lalu: LoyaltyPeriod = { id: 'a', name: 'Periode Loyalitas 2025/2026', start: '2025-04-01', end: '2026-03-20' };
const kini: LoyaltyPeriod = { id: 'b', name: 'Periode Loyalitas 2026/2027', start: '2026-03-21', end: '2027-03-20' };
const day = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h);

describe('Status periode dari tanggal hari ini (§5.2)', () => {
  it('Belum Dimulai / Aktif / Selesai, Tanggal Mulai & Selesai termasuk', () => {
    expect(periodStatus(kini, day(2026, 3, 20))).toBe('BELUM_DIMULAI');
    expect(periodStatus(kini, day(2026, 3, 21, 0))).toBe('AKTIF');
    expect(periodStatus(kini, day(2027, 3, 20, 23))).toBe('AKTIF');
    expect(periodStatus(kini, day(2027, 3, 21, 0))).toBe('SELESAI');
  });
});

describe('Tanggal Mulai periode berikutnya (§5.4 [BARU])', () => {
  it('sehari setelah periode terakhir selesai; akhir bulan, tahun, dan kabisat', () => {
    expect(nextPeriodStart([lalu, kini])).toBe('2027-03-21');
    expect(nextPeriodStart([kini, lalu])).toBe('2027-03-21');
    expect(nextDay('2026-12-31')).toBe('2027-01-01');
    expect(nextDay('2028-02-28')).toBe('2028-02-29');
    expect(nextDay('2027-02-28')).toBe('2027-03-01');
  });
  it('belum ada periode → bebas (boleh tanggal lampau)', () => {
    expect(nextPeriodStart([])).toBeNull();
  });
});

describe('Nama periode otomatis dari tahun (§5.4)', () => {
  it('lintas tahun "2026/2027", dalam satu tahun "2026"', () => {
    expect(defaultPeriodName('2026-03-21', '2027-03-20')).toBe('Periode Loyalitas 2026/2027');
    expect(defaultPeriodName('2026-01-01', '2026-12-31')).toBe('Periode Loyalitas 2026');
  });
});

describe('Validasi periode (§5.2, §5.4)', () => {
  it('periode pertama: boleh mulai di tanggal lampau', () => {
    expect(periodProblem({ start: '2024-04-01', end: '2025-03-31' }, [])).toBeNull();
  });
  it('Tanggal Mulai harus sebelum Tanggal Selesai (dicek lebih dulu)', () => {
    expect(periodProblem({ start: '2027-03-21', end: '2027-03-20' }, [lalu, kini])).toBe('TANGGAL_TIDAK_VALID');
    expect(periodProblem({ start: '2027-03-21', end: '2027-03-21' }, [lalu, kini])).toBe('TANGGAL_TIDAK_VALID');
  });
  it('bertabrakan, termasuk menempel di hari yang sama (inklusif)', () => {
    expect(periodProblem({ start: '2027-03-20', end: '2028-03-20' }, [lalu, kini])).toBe('BERTABRAKAN');
    expect(periodProblem({ start: '2026-01-01', end: '2026-06-30' }, [lalu, kini])).toBe('BERTABRAKAN');
    // Rentang yang menutupi periode lain seluruhnya
    expect(periodProblem({ start: '2025-01-01', end: '2028-01-01' }, [kini])).toBe('BERTABRAKAN');
  });
  it('wajib berurutan tanpa celah: mulai tepat sehari setelah periode terakhir', () => {
    expect(periodProblem({ start: '2027-03-21', end: '2028-03-10' }, [lalu, kini])).toBeNull();
    expect(periodProblem({ start: '2027-04-01', end: '2028-03-10' }, [lalu, kini])).toBe('TIDAK_BERURUTAN');
  });
  it('mengubah periode yang ada: dibandingkan dengan periode lain saja, tanpa aturan berurutan', () => {
    expect(periodProblem({ start: '2026-03-21', end: '2027-03-31' }, [lalu, kini], 'b')).toBeNull();
    expect(periodProblem({ start: '2026-03-20', end: '2027-03-31' }, [lalu, kini], 'b')).toBe('BERTABRAKAN');
  });
});

describe('Transaksi terkunci (§5.2)', () => {
  const periods = [lalu, kini];
  const hariIni = day(2026, 11, 11);
  it('tanggal di periode Selesai → terkunci; periode Aktif atau di luar periode → tidak', () => {
    expect(isTransactionLocked(day(2026, 3, 20, 23), periods, true, hariIni)).toBe(true);
    expect(isTransactionLocked(day(2026, 3, 21, 0), periods, true, hariIni)).toBe(false);
    expect(isTransactionLocked(day(2025, 3, 31), periods, true, hariIni)).toBe(false);
  });
  it('Loyalitas dimatikan lewat CMS → tidak ada yang terkunci', () => {
    expect(isTransactionLocked(day(2025, 6, 1), periods, false, hariIni)).toBe(false);
  });
  it('periode yang memuat tanggal', () => {
    expect(periodOf('2026-03-20', periods)?.id).toBe('a');
    expect(periodOf('2026-03-21', periods)?.id).toBe('b');
    expect(periodOf('2028-01-01', periods)).toBeNull();
  });
});

describe('Periode yang dibuka di Loyalitas (Log Q-242)', () => {
  const lalu = { start: '2025-03-21', end: '2026-03-20' };
  const aktif = { start: '2026-03-21', end: '2027-03-20' };
  const nanti = { start: '2027-03-21', end: '2028-03-20' };
  const today = new Date(2026, 10, 17);
  it('Aktif dulu, lalu Belum Dimulai terdekat, lalu Selesai terakhir; tanpa periode → null', () => {
    expect(defaultPeriod([lalu, aktif, nanti], today)).toBe(aktif);
    expect(defaultPeriod([lalu, nanti], today)).toBe(nanti);
    expect(defaultPeriod([{ start: '2024-03-21', end: '2025-03-20' }, lalu], today)).toBe(lalu);
    expect(defaultPeriod([], today)).toBeNull();
  });
});

describe('Kalimat rentang periode (Log Q-252)', () => {
  it('sama dengan keterangan periode Laporan', () => {
    expect(periodSentence({ start: '2026-11-13', end: '2026-11-19' })).toBe('Dari tanggal 13 sampai 19 November 2026');
    expect(periodSentence({ start: '2026-11-01', end: '2027-10-31' })).toBe('Dari tanggal 1 November 2026 sampai 31 Oktober 2027');
  });
});

describe('Mengubah periode (§5.2, Log Q-318)', () => {
  const today = new Date(2026, 10, 19);
  const lalu = { id: 'a', start: '2025-11-19', end: '2026-11-18' };
  const aktif = { id: 'b', start: '2026-11-19', end: '2027-11-18' };
  const nanti = { id: 'c', start: '2027-11-19', end: '2028-11-18' };
  it('hanya periode terakhir yang Belum Dimulai atau Aktif', () => {
    expect(canEditPeriod(aktif, [lalu, aktif], today)).toBe(true);
    expect(canEditPeriod(nanti, [lalu, aktif, nanti], today)).toBe(true);
    expect(canEditPeriod(aktif, [lalu, aktif, nanti], today)).toBe(false);
    expect(canEditPeriod(lalu, [lalu], today)).toBe(false);
  });
  it('Aktif: Tanggal Mulai terkunci, Tanggal Selesai paling cepat hari ini', () => {
    expect(activeEditProblem(aktif, { start: '2026-11-18', end: '2027-11-18' }, today)).toBe('MULAI_TERKUNCI');
    expect(activeEditProblem(aktif, { start: aktif.start, end: '2026-11-18' }, today)).toBe('SELESAI_SEBELUM_HARI_INI');
    expect(activeEditProblem(aktif, { start: aktif.start, end: '2026-11-19' }, today)).toBeNull();
    expect(activeEditProblem(aktif, { start: aktif.start, end: '2028-01-31' }, today)).toBeNull();
  });
});

describe('Periode sesudahnya & hapus periode (Log Q-320)', () => {
  const today = new Date(2026, 10, 19);
  const lalu = { id: 'a', start: '2025-11-19', end: '2026-11-18' };
  const aktif = { id: 'b', start: '2026-11-19', end: '2027-11-18' };
  const nanti = { id: 'c', start: '2027-11-19', end: '2028-11-18' };
  it('periode sesudah periode aktif terbaca, mulai dari yang dibuat', () => {
    expect(laterPeriods(aktif, [lalu, aktif, nanti]).map((p) => p.id)).toEqual(['c']);
    expect(laterPeriods(nanti, [lalu, aktif, nanti])).toEqual([]);
  });
  it('✏ untuk Belum Dimulai dan Aktif, tidak untuk Selesai', () => {
    expect(showEditPeriod(aktif, today)).toBe(true);
    expect(showEditPeriod(nanti, today)).toBe(true);
    expect(showEditPeriod(lalu, today)).toBe(false);
  });
  it('hapus hanya periode terakhir yang Belum Dimulai', () => {
    expect(canDeletePeriod(nanti, [lalu, aktif, nanti], today)).toBe(true);
    expect(canDeletePeriod(aktif, [lalu, aktif], today)).toBe(false);
    expect(canDeletePeriod(lalu, [lalu], today)).toBe(false);
  });
});
