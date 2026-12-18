import {
  AUTO_BACKUP_KEEP,
  autoBackupDue,
  autoBackupsToRemove,
  safetyBackupsToRemove,
  BACKUP_APP,
  BACKUP_FORMAT,
  backupFileName,
  backupMoment,
  backupReminder,
  backupSpaceProblem,
  checkRestore,
  parseBackupFileName,
  parseManifest,
  restoreConfirmText,
  type BackupManifest,
} from './backup';

const at = (d: number, h = 10, m = 0) => new Date(2026, 10, d, h, m);

const manifest = (extra: Partial<BackupManifest> = {}): BackupManifest => ({
  app: BACKUP_APP,
  format: BACKUP_FORMAT,
  dbVersion: 16,
  createdAt: at(19, 14, 30).toISOString(),
  kind: 'manual',
  storeName: 'Toko Kelontong Pak Huri',
  deviceId: 'hp-1',
  photos: [{ name: 'produk-1.jpg', bytes: 52000 }],
  counts: { products: 13, transactions: 240, customers: 18 },
  ...extra,
});

describe('Daftar isi file cadangan (Fitur 6, Log Q-222)', () => {
  it('file cadangan Cuanku yang lengkap terbaca', () => {
    const r = parseManifest(JSON.parse(JSON.stringify(manifest())));
    expect(r.ok && r.manifest.counts.products).toBe(13);
  });
  it('bukan file Cuanku (mis. foto / file lain) → BUKAN_CADANGAN', () => {
    expect(parseManifest(null)).toEqual({ ok: false, problem: 'BUKAN_CADANGAN' });
    expect(parseManifest({ app: 'lain' })).toEqual({ ok: false, problem: 'BUKAN_CADANGAN' });
  });
  it('file Cuanku tetapi tidak lengkap / rusak → RUSAK', () => {
    expect(parseManifest({ ...manifest(), counts: undefined })).toEqual({ ok: false, problem: 'RUSAK' });
    expect(parseManifest({ ...manifest(), createdAt: 'bukan tanggal' })).toEqual({ ok: false, problem: 'RUSAK' });
    expect(parseManifest({ ...manifest(), photos: [{ name: 'a.jpg', bytes: -1 }] })).toEqual({ ok: false, problem: 'RUSAK' });
    expect(parseManifest({ ...manifest(), kind: 'lain' })).toEqual({ ok: false, problem: 'RUSAK' });
  });
});

describe('Versi file cadangan (Q-222 no.5)', () => {
  it('versi sama → boleh, tanpa migrasi', () => {
    expect(checkRestore({ dbVersion: 16, format: 1 }, { dbVersion: 16 })).toEqual({ ok: true, migrate: false });
  });
  it('dari versi aplikasi lebih lama → boleh, diperbarui dengan migrasi', () => {
    expect(checkRestore({ dbVersion: 12, format: 1 }, { dbVersion: 16 })).toEqual({ ok: true, migrate: true });
  });
  it('dari versi aplikasi lebih baru (database atau bentuk file) → ditolak dengan ajakan memperbarui', () => {
    const newerDb = checkRestore({ dbVersion: 17, format: 1 }, { dbVersion: 16 });
    const newerFormat = checkRestore({ dbVersion: 16, format: 2 }, { dbVersion: 16, format: 1 });
    expect(newerDb.ok).toBe(false);
    expect(newerFormat.ok).toBe(false);
    expect(!newerDb.ok && newerDb.message).toBe('Cadangan ini dari versi aplikasi yang lebih baru. Perbarui aplikasi dulu, lalu coba lagi.');
  });
});

describe('Pengingat di tile Dashboard (Q-222 no.3)', () => {
  const now = at(19, 9);
  it('belum pernah → peringatan', () => {
    expect(backupReminder(null, now)).toEqual({ text: 'Belum pernah dicadangkan', warning: true });
  });
  it('hari kalender, bukan 24 jam: semalam = kemarin', () => {
    expect(backupReminder(at(19, 7), now).text).toBe('Cadangan terakhir: hari ini');
    expect(backupReminder(at(18, 23, 50), now).text).toBe('Cadangan terakhir: kemarin');
    expect(backupReminder(at(16), now).text).toBe('Cadangan terakhir: 3 hari lalu');
  });
  it('hanya cadangan otomatis di HP (belum ke Drive): "Cadangan hanya di HP ini", tetap kuning', () => {
    expect(backupReminder(null, now, true)).toEqual({ text: 'Cadangan hanya di HP ini', warning: true });
    // Sudah ada cadangan di luar HP: tetap dihitung dari cadangan itu
    expect(backupReminder(at(18), now, true).text).toBe('Cadangan terakhir: kemarin');
  });
  it('kuning hanya bila LEBIH dari 7 hari', () => {
    expect(backupReminder(at(12), now).warning).toBe(false);
    expect(backupReminder(at(11), now)).toEqual({ text: 'Cadangan terakhir: 8 hari lalu', warning: true });
  });
});

describe('Cadangan otomatis harian (tahap 1)', () => {
  it('salinan pagi hanya bila salinan malam kemarin tidak ada (Log Q-421)', () => {
    expect(autoBackupDue(false, null, at(19))).toBe(false);
    // Belum pernah ada salinan → dibuat saat aplikasi dibuka
    expect(autoBackupDue(true, null, at(19))).toBe(true);
    // Salinan malam kemarin ada (pukul 20.55 ke atas) → pagi ini tidak dibuat
    expect(autoBackupDue(true, at(18, 20, 55), at(19, 8))).toBe(false);
    expect(autoBackupDue(true, at(18, 23), at(19, 0, 5))).toBe(false);
    // Salinan terakhir kemarin sebelum pukul 20.55 (malamnya terlewat) → dibuat pagi ini, sekali saja
    expect(autoBackupDue(true, at(18, 20, 54), at(19, 8))).toBe(true);
    expect(autoBackupDue(true, at(19, 8), at(19, 12))).toBe(false);
    // Mulai pukul 20.55 membuka aplikasi tidak membuat salinan (dibuat saat ditinggalkan / tugas latar)
    expect(autoBackupDue(true, at(17, 19), at(19, 21, 30))).toBe(false);
  });
  it('saat aplikasi ditinggalkan / tugas latar: mulai pukul 20.55, sekali saja per malam (Log Q-418–Q-422)', () => {
    // Sebelum pukul 20.55 tidak membuat apa-apa, walau hari ini belum ada salinan
    expect(autoBackupDue(true, at(18, 23), at(19, 20, 54), 'tinggal')).toBe(false);
    // Pukul 20.55 ke atas: salinan pagi diperbarui; belum ada salinan hari ini juga dibuat
    expect(autoBackupDue(true, at(19, 7), at(19, 20, 55), 'tinggal')).toBe(true);
    expect(autoBackupDue(true, at(18, 23), at(19, 22), 'tinggal')).toBe(true);
    // Salinan malam sudah ada (pukul 20.55 ke atas) → tidak dibuat lagi, berapa jam pun kemudian
    expect(autoBackupDue(true, at(19, 20, 55), at(19, 23, 50), 'tinggal')).toBe(false);
    // Salinan pukul 21.14 belum termasuk salinan malam
    expect(autoBackupDue(true, at(19, 20, 54), at(19, 21, 45), 'tinggal')).toBe(true);
    // Sakelar mati → tidak pernah
    expect(autoBackupDue(false, at(19, 7), at(19, 22), 'tinggal')).toBe(false);
  });
  it(`yang otomatis disimpan ${AUTO_BACKUP_KEEP} hari terbaru; manual & pengaman tidak pernah dibuang`, () => {
    const f = (name: string, d: number, kind: 'manual' | 'otomatis' | 'pengaman' = 'otomatis') => ({ name, createdAt: at(d).toISOString(), kind });
    const files = [f('a', 14), f('b', 18), f('m', 10, 'manual'), f('c', 16), f('d', 19), f('p', 9, 'pengaman'), f('e', 15)];
    expect(autoBackupsToRemove(files).map((x) => x.name)).toEqual(['e', 'a']);
  });
  it('satu salinan otomatis per hari: yang lebih lama di hari yang sama dibuang (Log Q-418)', () => {
    const f = (name: string, d: number, h: number) => ({ name, createdAt: at(d, h).toISOString(), kind: 'otomatis' as const });
    const files = [f('pagi19', 19, 7), f('malam19', 19, 21), f('malam19b', 19, 22), f('pagi18', 18, 7), f('pagi17', 17, 8), f('pagi16', 16, 8)];
    expect(autoBackupsToRemove(files).map((x) => x.name)).toEqual(['malam19', 'pagi19', 'pagi16']);
  });
});

describe('Nama file & dialog restore', () => {
  it('nama file: jenis + tanggal & jam, tanpa spasi / titik dua', () => {
    expect(backupFileName(at(19, 14, 30), 'manual')).toBe('Cuanku-Manual-2026-11-19-1430.cuanku');
    expect(backupFileName(at(3, 7, 5), 'otomatis')).toBe('Cuanku-Otomatis-2026-11-03-0705.cuanku');
    // Pengaman sampai detik: dua pemulihan dalam menit yang sama tidak saling menimpa (audit A7)
    expect(backupFileName(new Date(2026, 10, 19, 14, 30, 7), 'pengaman')).toBe('Cuanku-Pengaman-2026-11-19-143007.cuanku');
  });
  it('nama pengaman dengan detik dan nama lama tanpa detik sama-sama terbaca', () => {
    const now = new Date(2026, 10, 19, 14, 30, 7);
    expect(parseBackupFileName(backupFileName(now, 'pengaman'))?.createdAt).toBe(now.toISOString());
    expect(parseBackupFileName('Cuanku-Pengaman-2026-11-19-1430.cuanku')?.createdAt).toBe(at(19, 14, 30).toISOString());
  });
  it('jam HP pernah salah ke masa depan: backup otomatis tetap dibuat (audit B5)', () => {
    const future = new Date(2028, 0, 1, 21);
    expect(autoBackupDue(true, future, at(19, 21, 30), 'tinggal')).toBe(true);
    expect(autoBackupDue(true, future, at(19, 9), 'buka')).toBe(true);
  });
  it('nama file dibaca balik menjadi jenis + waktu; nama lain bukan cadangan', () => {
    expect(parseBackupFileName(backupFileName(at(3, 7, 5), 'otomatis'))).toEqual({
      name: 'Cuanku-Otomatis-2026-11-03-0705.cuanku',
      kind: 'otomatis',
      createdAt: at(3, 7, 5).toISOString(),
    });
    expect(parseBackupFileName('Cuanku-Manual-2026-11-19-1430 (1).cuanku')).toBeNull();
    expect(parseBackupFileName('foto.jpg')).toBeNull();
  });
  it('nama lama cadangan manual "Cuanku-Backup-…" tetap dikenali sebagai manual (Log Q-478)', () => {
    expect(parseBackupFileName('Cuanku-Backup-2026-11-19-1430.cuanku')).toEqual({
      name: 'Cuanku-Backup-2026-11-19-1430.cuanku',
      kind: 'manual',
      createdAt: at(19, 14, 30).toISOString(),
    });
    expect(parseBackupFileName(backupFileName(at(19, 14, 30), 'manual'))?.kind).toBe('manual');
  });
  it('dialog restore menyebut toko, tanggal, isi, dan cadangan pengaman', () => {
    const text = restoreConfirmText(manifest());
    expect(text).toContain('Toko Kelontong Pak Huri');
    expect(text).toContain(backupMoment(at(19, 14, 30)));
    expect(text).toContain('13 produk, 240 transaksi, 18 pelanggan');
    expect(text).toContain('cadangan pengaman');
    expect(text).not.toContain('Keranjang');
  });
  it('keranjang berisi → dialog restore menyebut keranjang ikut dikosongkan', () => {
    expect(restoreConfirmText(manifest(), { hasCart: true })).toContain('Keranjang yang belum dibayar ikut dikosongkan.');
  });
});

describe('Memori HP sebelum membuat cadangan / restore', () => {
  const MB = 1024 * 1024;
  it('cukup (termasuk sisa cadangan 100 MB) atau tidak terbaca → tidak dicegah', () => {
    expect(backupSpaceProblem('cadangan', 5 * MB, 200 * MB)).toBeNull();
    expect(backupSpaceProblem('cadangan', 5 * MB, null)).toBeNull();
  });
  it('kurang → dijelaskan: perlu berapa, sisa berapa, apa yang bisa dilakukan', () => {
    expect(backupSpaceProblem('cadangan', 5 * MB, 60 * MB)).toBe(
      'Memori HP tidak cukup untuk membuat cadangan (perlu sekitar 105 MB, sisa 60 MB). Kosongkan memori dulu, misalnya hapus video atau aplikasi yang tidak dipakai, lalu coba lagi.',
    );
    expect(backupSpaceProblem('restore', 300 * 1024, 100 * MB)).toContain('memulihkan cadangan ini (perlu sekitar 101 MB, sisa 100 MB)');
  });
});

describe('Cadangan pengaman disimpan 3 terbaru (Log Q-452)', () => {
  const at = (day: number, hour: number) => new Date(2026, 11, day, hour).toISOString();
  it('yang lebih lama dari 3 terbaru dibuang; otomatis & manual tidak ikut', () => {
    const files = [
      { name: 'p1', kind: 'pengaman' as const, createdAt: at(1, 9) },
      { name: 'p4', kind: 'pengaman' as const, createdAt: at(2, 20) },
      { name: 'o1', kind: 'otomatis' as const, createdAt: at(1, 8) },
      { name: 'p2', kind: 'pengaman' as const, createdAt: at(1, 22) },
      { name: 'p3', kind: 'pengaman' as const, createdAt: at(2, 14) },
      { name: 'p0', kind: 'pengaman' as const, createdAt: at(1, 7) },
      { name: 'm1', kind: 'manual' as const, createdAt: at(1, 6) },
    ];
    expect(safetyBackupsToRemove(files).map((f) => f.name)).toEqual(['p1', 'p0']);
  });
  it('3 atau kurang: tidak ada yang dibuang', () => {
    expect(safetyBackupsToRemove([{ kind: 'pengaman' as const, createdAt: at(1, 9) }])).toEqual([]);
  });
});
