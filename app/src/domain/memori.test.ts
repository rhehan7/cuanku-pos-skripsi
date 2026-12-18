import { formatStorage, storageWarning } from './memori';

const MB = 1024 * 1024;

describe('Peringatan sisa memori HP (Log Q-101 f)', () => {
  it('format sisa memori', () => {
    expect([formatStorage(180 * MB), formatStorage(1.25 * 1024 * MB), formatStorage(-5)]).toEqual(['180 MB', '1,3 GB', '0 MB']);
  });

  it('cukup / tidak terbaca → tanpa peringatan', () => {
    expect(storageWarning(2 * 1024 * MB)).toBeNull();
    expect(storageWarning(300 * MB)).toBeNull();
    expect(storageWarning(null)).toBeNull();
  });

  it('hampir penuh (< 300 MB) kuning, sangat penuh (< 100 MB) merah', () => {
    expect(storageWarning(180 * MB)).toEqual({
      tone: 'warning',
      title: 'Memori HP hampir penuh',
      message: 'Sisa memori 180 MB. Data baru bisa gagal tersimpan. Hapus foto, video, atau aplikasi yang tidak dipakai.',
    });
    expect(storageWarning(60 * MB)?.tone).toBe('error');
    expect(storageWarning(60 * MB)?.message).toContain('Sisa memori 60 MB. Penyimpanan data bisa gagal.');
  });
});
