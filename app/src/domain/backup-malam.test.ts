import { backgroundProblems, hasAutostartSetting, latestEveningBackup, missedLastNight, missedNightReport, type BackgroundStatus } from './backup-malam';

const at = (d: number, h = 10, m = 0) => new Date(2026, 10, d, h, m);
const ok: BackgroundStatus = { isBatteryUnrestricted: true, isBackgroundRestricted: false, isDataSaverBlocking: false, manufacturer: 'Xiaomi' };

describe('Pengaturan HP yang menghalangi backup malam (Log Q-420)', () => {
  it('baterai dibatasi (optimasi baterai atau "Batasi aktivitas latar") = masalah', () => {
    expect(backgroundProblems(ok, true)).toEqual([]);
    expect(backgroundProblems({ ...ok, isBatteryUnrestricted: false }, false)).toEqual(['baterai']);
    expect(backgroundProblems({ ...ok, isBackgroundRestricted: true }, false)).toEqual(['baterai']);
  });
  it('Penghemat Data hanya dihitung bila Google Drive terhubung', () => {
    expect(backgroundProblems({ ...ok, isDataSaverBlocking: true }, false)).toEqual([]);
    expect(backgroundProblems({ ...ok, isBatteryUnrestricted: false, isDataSaverBlocking: true }, true)).toEqual(['baterai', 'data']);
  });
  it('baris "Mulai otomatis" hanya untuk merek yang punya pengaturan itu', () => {
    expect(hasAutostartSetting('Xiaomi')).toBe(true);
    expect(hasAutostartSetting(' OPPO ')).toBe(true);
    expect(hasAutostartSetting('samsung')).toBe(false);
  });
});

describe('Salinan malam kemarin terlewat (Log Q-420)', () => {
  it('menyala sejak sebelum 20.55 kemarin, salinan malam terakhir sebelum 20.55 kemarin → terlewat', () => {
    expect(missedLastNight(true, at(10), at(18, 21, 30), at(20, 8))).toBe(true);
    expect(missedLastNight(true, at(10), null, at(20, 8))).toBe(true);
    // Waktu di masa depan = jam HP pernah salah: bukan bukti backup semalam berjalan (audit B5)
    expect(missedLastNight(true, at(10), new Date(2028, 0, 1, 21), at(20, 8))).toBe(true);
  });
  it('salinan malam kemarin ada → tidak terlewat, sampai besok', () => {
    expect(missedLastNight(true, at(10), at(19, 20, 55), at(20, 8))).toBe(false);
    expect(missedLastNight(true, at(10), at(19, 23, 40), at(20, 23))).toBe(false);
  });
  it('baru dinyalakan sesudah 20.55 kemarin, atau mati → tidak dinilai', () => {
    expect(missedLastNight(true, at(19, 22), null, at(20, 8))).toBe(false);
    expect(missedLastNight(false, at(10), null, at(20, 8))).toBe(false);
    expect(missedLastNight(true, null, null, at(20, 8))).toBe(false);
  });
});

describe('Waktu salinan malam terakhir dari dua catatan (Log Q-542)', () => {
  it('tanda malam tidak tersimpan, backup otomatis terakhir pukul 20.55 ke atas → dipakai sebagai salinan malam', () => {
    // Kejadian HP UAT 12/12/2026: Riwayat backup 21.08, tanda malam masih malam sebelumnya
    expect(latestEveningBackup(at(11, 20, 56), at(12, 21, 8))).toEqual(at(12, 21, 8));
    expect(latestEveningBackup(null, at(12, 20, 55))).toEqual(at(12, 20, 55));
    expect(missedLastNight(true, at(10), latestEveningBackup(at(11, 20, 56), at(12, 21, 8)), at(13, 13, 29))).toBe(false);
  });
  it('backup otomatis sebelum 20.55 (salinan pagi sesudah malam terlewat) bukan salinan malam', () => {
    expect(latestEveningBackup(at(11, 21), at(13, 8))).toEqual(at(11, 21));
    expect(latestEveningBackup(null, at(13, 20, 54))).toBeNull();
    expect(missedLastNight(true, at(10), latestEveningBackup(at(11, 21), at(13, 8)), at(13, 9))).toBe(true);
  });
  it('yang terbaru dari keduanya yang dipakai', () => {
    expect(latestEveningBackup(at(12, 22), at(12, 21))).toEqual(at(12, 22));
    expect(latestEveningBackup(at(12, 22), null)).toEqual(at(12, 22));
    expect(latestEveningBackup(null, null)).toBeNull();
  });
});

describe('Isi laporan cadangan malam terlewat (Log Q-475)', () => {
  it('menyebut malam, salinan terakhir, dan izin HP; muat dalam batas 300 huruf pencatat', () => {
    const report = missedNightReport({ ...ok, isBatteryUnrestricted: false, manufacturer: 'Xiaomi' }, at(2, 21), at(3, 20, 55));
    expect(report).toContain('Baterai tanpa batasan: tidak');
    expect(report).toContain('merek HP: Xiaomi');
    expect(report).toContain(at(2, 21).toISOString());
    expect(report.length).toBeLessThanOrEqual(300);
  });

  it('belum pernah ada salinan malam', () => {
    expect(missedNightReport(ok, null, at(3, 20, 55))).toContain('Salinan malam terakhir: belum pernah');
  });
});
