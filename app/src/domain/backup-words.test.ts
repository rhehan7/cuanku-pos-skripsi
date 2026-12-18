import { toModernBackupWords } from './backup-words';

describe('Istilah cadangan Modern (Log Q-470)', () => {
  it.each([
    ['Cadangkan & Pulihkan', 'Backup & Restore'],
    ['Cadangkan data', 'Backup manual'],
    ['Pulihkan data', 'Restore data'],
    ['Pulihkan cadangan?', 'Restore backup data?'],
    ['Pulihkan', 'Restore'],
    ['Cadangan pengaman (sebelum memulihkan), 4 Des 10.00. Pulihkan', 'Backup pengaman (sebelum memulihkan), 4 Des 10.00. Restore'],
    ['Belum pernah dicadangkan', 'Belum pernah backup'],
    ['Cadangan terakhir: hari ini', 'Backup terakhir: hari ini'],
    ['Cadangan hanya di HP ini', 'Backup hanya di HP ini'],
    ['Buat Cadangan', 'Buat Backup'],
    ['Data kemarin dicadangkan saat Cuanku dibuka hari ini.', 'Data kemarin di-backup saat Cuanku dibuka hari ini.'],
    ['Setiap cadangan, termasuk cadangan otomatis, tercatat di sini.', 'Setiap backup, termasuk backup otomatis, tercatat di sini.'],
  ])('%s → %s', (klasik, modern) => {
    expect(toModernBackupWords(klasik)).toBe(modern);
  });

  it('teks tanpa istilah cadangan tidak berubah', () => {
    expect(toModernBackupWords('Hubungkan Google Drive')).toBe('Hubungkan Google Drive');
  });
});
