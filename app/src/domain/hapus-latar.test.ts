import { backgroundRemovalErrorCode, backgroundRemovalMessage, type BackgroundRemovalErrorCode } from './hapus-latar';

describe('Hapus latar foto (Log Q-274)', () => {
  it('kode dari modul native dikenali; yang lain = GAGAL', () => {
    expect(backgroundRemovalErrorCode({ code: 'BELUM_SIAP', message: 'x' })).toBe('BELUM_SIAP');
    expect(backgroundRemovalErrorCode({ code: 'TIDAK_ADA_BENDA' })).toBe('TIDAK_ADA_BENDA');
    expect(backgroundRemovalErrorCode({ code: 'ERR_LAIN' })).toBe('GAGAL');
    expect(backgroundRemovalErrorCode(new Error('tanpa kode'))).toBe('GAGAL');
    expect(backgroundRemovalErrorCode(null)).toBe('GAGAL');
  });

  it('setiap pesan menjelaskan dan menyatakan foto asli tetap dipakai (jangan pernah diam)', () => {
    const codes: BackgroundRemovalErrorCode[] = ['TIDAK_TERSEDIA', 'TIDAK_DIDUKUNG', 'BELUM_SIAP', 'TIDAK_ADA_BENDA', 'GAGAL'];
    for (const code of codes) {
      expect(backgroundRemovalMessage(code)).toContain('Foto asli tetap dipakai.');
    }
    expect(backgroundRemovalMessage('BELUM_SIAP')).toContain('perlu internet');
    expect(backgroundRemovalMessage('TIDAK_DIDUKUNG')).toContain('layanan Google');
  });
});
