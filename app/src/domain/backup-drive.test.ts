import { DRIVE_KEEP, driveFilesToDelete, driveFolderName, pendingUpload } from './backup-drive';

describe('Folder Google Drive (Q-380 (5))', () => {
  it('nama toko jadi nama folder; karakter terlarang dibuang; tanpa nama → Cuanku PoS', () => {
    expect(driveFolderName('Toko Pak Huri')).toBe('Cuanku PoS – Toko Pak Huri');
    expect(driveFolderName('Toko  A/B: "Jaya"')).toBe('Cuanku PoS – Toko AB Jaya');
    expect(driveFolderName('  ')).toBe('Cuanku PoS');
    expect(driveFolderName(null)).toBe('Cuanku PoS');
  });
});

describe('Cadangan yang perlu diunggah (Q-380 (1))', () => {
  const files = ['Cuanku-Otomatis-2026-11-25-0801.cuanku', 'Cuanku-Otomatis-2026-11-27-0745.cuanku', 'Cuanku-Backup-2026-11-28-1000.cuanku'];
  it('cadangan otomatis terbaru yang belum diunggah; cadangan manual tidak ikut', () => {
    expect(pendingUpload(files, null)).toBe('Cuanku-Otomatis-2026-11-27-0745.cuanku');
    expect(pendingUpload(files, 'Cuanku-Otomatis-2026-11-25-0801.cuanku')).toBe('Cuanku-Otomatis-2026-11-27-0745.cuanku');
  });
  it('terbaru sudah diunggah, atau belum ada cadangan otomatis → null', () => {
    expect(pendingUpload(files, 'Cuanku-Otomatis-2026-11-27-0745.cuanku')).toBeNull();
    expect(pendingUpload(['Cuanku-Backup-2026-11-28-1000.cuanku'], null)).toBeNull();
  });
});

describe('Sisa cadangan di Drive (Q-380 (3))', () => {
  it(`hanya ${DRIVE_KEEP} cadangan otomatis terbaru yang disimpan; file lain di folder tidak disentuh`, () => {
    const auto = Array.from({ length: 9 }, (_, i) => ({ id: `a${i + 1}`, name: `Cuanku-Otomatis-2026-11-${String(10 + i).padStart(2, '0')}-0800.cuanku` }));
    const others = [{ id: 'x', name: 'catatan.txt' }, { id: 'm', name: 'Cuanku-Backup-2026-11-01-0900.cuanku' }];
    expect(driveFilesToDelete([...others, ...auto].reverse()).map((f) => f.id)).toEqual(['a2', 'a1']);
    expect(driveFilesToDelete(auto.slice(0, DRIVE_KEEP))).toEqual([]);
  });
  it('satu file per hari: salinan malam menggantikan salinan pagi hari yang sama (Log Q-418)', () => {
    const files = [
      { id: 'pagi', name: 'Cuanku-Otomatis-2026-11-30-0800.cuanku' },
      { id: 'malam', name: 'Cuanku-Otomatis-2026-11-30-2115.cuanku' },
      { id: 'kemarin', name: 'Cuanku-Otomatis-2026-11-29-0800.cuanku' },
    ];
    expect(driveFilesToDelete(files).map((f) => f.id)).toEqual(['pagi']);
  });
});
