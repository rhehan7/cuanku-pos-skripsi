import { ALL_CMS_FEATURES } from './fitur';
import { isKodeError, pesanHasilCek, readActivation, readSettings, RETRY_AFTER_FAIL_MS, shouldAutoCheck } from './sinkron';

const STORE = { id: 's1', name: 'Warung Kopi Mbak Rini', status: 'aktif' };

describe('readActivation', () => {
  it('berhasil → token, toko, fitur, versi', () => {
    const r = readActivation(200, { token: 'tok', store: STORE, features: { ...ALL_CMS_FEATURES, qris: false }, featureVersion: 4 });
    expect(r).toEqual({ ok: true, token: 'tok', storeId: 's1', storeName: STORE.name, features: { ...ALL_CMS_FEATURES, qris: false }, version: 4, supportWhatsapp: null });
  });

  it('nomor WhatsApp dukungan langsung ikut saat aktivasi (Log Q-366)', () => {
    expect(readActivation(200, { token: 'tok', store: STORE, featureVersion: 1, support: { whatsapp: '+6281234567890' } })).toMatchObject({ ok: true, supportWhatsapp: '+6281234567890' });
  });

  it.each(['kode_tidak_dikenal', 'kode_tidak_berlaku', 'kuota_penuh', 'toko_nonaktif', 'terlalu_sering'])('%s → pesan dari server', (error) => {
    expect(readActivation(409, { error, message: 'Pesan server.' })).toEqual({ ok: false, error, message: 'Pesan server.' });
  });

  it('jawaban tak dikenal / bukan JSON → gangguan server', () => {
    expect(readActivation(500, null)).toMatchObject({ ok: false, error: 'gangguan_server' });
    expect(readActivation(400, { error: 'data_salah', message: 'x' })).toMatchObject({ ok: false, error: 'gangguan_server' });
    expect(readActivation(200, {})).toMatchObject({ ok: false, error: 'gangguan_server' });
  });

  it('kesalahan isi kode ditampilkan di kolom kode', () => {
    expect(isKodeError('kode_tidak_dikenal')).toBe(true);
    expect(isKodeError('kuota_penuh')).toBe(false);
  });
});

describe('readSettings', () => {
  it('versi sama → sama', () => {
    expect(readSettings(200, { store: STORE, changed: false, featureVersion: 3 })).toEqual({ kind: 'sama', storeName: STORE.name, pinResetAt: null, supportWhatsapp: null });
  });

  it('versi baru → fitur baru', () => {
    expect(readSettings(200, { store: STORE, changed: true, features: { laporan: false }, featureVersion: 5 })).toEqual({
      kind: 'baru',
      storeName: STORE.name,
      features: { ...ALL_CMS_FEATURES, laporan: false },
      version: 5,
      pinResetAt: null,
      supportWhatsapp: null,
    });
  });

  it('penanda atur ulang PIN dari CMS ikut dibaca (juga saat toko nonaktif)', () => {
    const at = '2026-11-09T10:00:00.000Z';
    expect(readSettings(200, { store: { ...STORE, pinResetAt: at }, changed: false })).toEqual({ kind: 'sama', storeName: STORE.name, pinResetAt: at, supportWhatsapp: null });
    expect(readSettings(200, { store: { ...STORE, status: 'nonaktif', pinResetAt: at }, changed: false })).toEqual({ kind: 'nonaktif', storeName: STORE.name, pinResetAt: at, supportWhatsapp: null });
  });

  it('nomor WhatsApp dukungan dari CMS (Log Q-366): hanya nomor angka, selain itu null', () => {
    const read = (support: unknown) => readSettings(200, { store: STORE, changed: false, support });
    expect(read({ whatsapp: '+6281234567890' })).toMatchObject({ kind: 'sama', supportWhatsapp: '+6281234567890' });
    expect(read({ whatsapp: null })).toMatchObject({ supportWhatsapp: null });
    expect(read({ whatsapp: 'javascript:alert(1)' })).toMatchObject({ supportWhatsapp: null });
    expect(read(undefined)).toMatchObject({ supportWhatsapp: null });
    expect(readSettings(200, { store: { ...STORE, status: 'nonaktif' }, support: { whatsapp: '6281234567890' } })).toMatchObject({ kind: 'nonaktif', supportWhatsapp: '6281234567890' });
  });

  it('toko nonaktif / HP dicabut / gagal', () => {
    expect(readSettings(200, { store: { ...STORE, status: 'nonaktif' }, changed: false })).toEqual({ kind: 'nonaktif', storeName: STORE.name, pinResetAt: null, supportWhatsapp: null });
    expect(readSettings(401, { error: 'hp_dicabut' })).toEqual({ kind: 'dicabut' });
    expect(readSettings(401, { error: 'token_tidak_dikenal' })).toEqual({ kind: 'dicabut' });
    expect(readSettings(500, null)).toEqual({ kind: 'gagal' });
  });
});

describe('pesanHasilCek', () => {
  it('sama → info; nonaktif/dicabut/gagal → error yang menjelaskan pengaturan terakhir tetap dipakai', () => {
    expect(pesanHasilCek('sama')).toEqual({ text: 'Pengaturan fitur sudah yang terbaru.', error: false });
    for (const k of ['nonaktif', 'dicabut', 'gagal'] as const) {
      expect(pesanHasilCek(k)).toMatchObject({ error: true, text: expect.stringContaining('Pengaturan terakhir tetap dipakai.') });
    }
  });

  it('baru (sudah diberi tahu U-04) dan belum diaktifkan → tanpa pesan', () => {
    expect(pesanHasilCek('baru')).toBeNull();
    expect(pesanHasilCek('belum')).toBeNull();
  });
});

describe('shouldAutoCheck (sekali sehari, Log Q-185)', () => {
  // Tanggal lokal HP (jam lokal), bukan UTC
  const at = (d: number, h: number, m = 0) => new Date(2026, 10, d, h, m).getTime();

  it('sudah berhasil dicek hari ini → tidak dicek lagi, termasuk saat aplikasi dibuka ulang', () => {
    expect(shouldAutoCheck('aktif', at(9, 7), null, at(9, 7, 1))).toBe(false);
    expect(shouldAutoCheck('aktif', at(9, 0, 1), null, at(9, 23, 59))).toBe(false);
    expect(shouldAutoCheck('nonaktif', at(9, 7), at(9, 7), at(9, 21))).toBe(false);
  });

  it('tanggal HP berganti → dicek (pemakaian pertama tiap hari), walau belum 24 jam', () => {
    expect(shouldAutoCheck('aktif', at(8, 23, 59), null, at(9, 0, 1))).toBe(true);
    expect(shouldAutoCheck('nonaktif', at(1, 9), null, at(9, 9))).toBe(true);
  });

  it('belum pernah berhasil dicek → dicek', () => {
    expect(shouldAutoCheck('aktif', null, null, at(9, 9))).toBe(true);
  });

  it('jam HP dimundurkan (cek terakhir di depan sekarang) → dianggap hari lain, dicek', () => {
    expect(shouldAutoCheck('aktif', at(9, 12), null, at(9, 10))).toBe(true);
  });

  it('percobaan gagal → dicoba lagi paling cepat 15 menit kemudian', () => {
    const tried = at(9, 8);
    expect(shouldAutoCheck('aktif', at(8, 8), tried, tried + RETRY_AFTER_FAIL_MS - 1)).toBe(false);
    expect(shouldAutoCheck('aktif', at(8, 8), tried, tried + RETRY_AFTER_FAIL_MS)).toBe(true);
  });

  it('HP dicabut tidak dicek lagi', () => {
    expect(shouldAutoCheck('dicabut', null, null, at(9, 9))).toBe(false);
    expect(shouldAutoCheck('dicabut', at(1, 9), null, at(9, 9))).toBe(false);
  });
});
