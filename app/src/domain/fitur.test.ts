import { dashboardMenus } from './dashboard';
import { ALL_CMS_FEATURES, hiddenSettings, parseCmsFeatures, pesanFiturBerubah, settingsMenus, toDashboardFeatures } from './fitur';

describe('pesanFiturBerubah (U-04)', () => {
  const all = ALL_CMS_FEATURES;
  it('satu fitur dimatikan', () => {
    expect(pesanFiturBerubah(all, { ...all, laporan: false })).toBe('Pengaturan fitur diperbarui: Laporan tidak tersedia lagi.');
  });

  it('dua fitur, urut seperti di CMS', () => {
    const before = { ...all, qris: false };
    expect(pesanFiturBerubah(before, { ...all, laporan: false })).toBe(
      'Pengaturan fitur diperbarui: Laporan tidak tersedia lagi, Pembayaran QRIS sekarang tersedia.',
    );
  });

  it('lebih dari dua → jumlahnya saja', () => {
    expect(pesanFiturBerubah(all, { ...all, laporan: false, hutang: false, menu_tampilan: false })).toBe(
      'Pengaturan fitur diperbarui: 3 fitur berubah. Lihat menu yang tersedia di Dashboard.',
    );
  });

  it('versi baru tanpa perubahan fitur → pesan umum', () => {
    expect(pesanFiturBerubah(all, all)).toBe('Pengaturan fitur diperbarui.');
  });
});

describe('parseCmsFeatures', () => {
  it('kunci yang tidak dikirim dianggap aktif, kunci asing diabaikan', () => {
    const f = parseCmsFeatures({ laporan: false, fitur_baru: false });
    expect(f.laporan).toBe(false);
    expect(f.hutang).toBe(true);
    expect('fitur_baru' in f).toBe(false);
  });

  it('jawaban rusak → semua aktif', () => {
    expect(parseCmsFeatures(null)).toEqual(ALL_CMS_FEATURES);
    expect(parseCmsFeatures('x')).toEqual(ALL_CMS_FEATURES);
  });
});

describe('toDashboardFeatures', () => {
  it('Rencana Belanja dari rencana_belanja; Backup dan Pengaturan selalu ada', () => {
    const d = toDashboardFeatures({ ...ALL_CMS_FEATURES, rencana_belanja: false, laporan: false, menu_tampilan: false });
    expect(d).toEqual({ laporan: false, rencana: false, loyalitas: true, hutang: true, pesanan: true, backup: true, pengaturan: true });
  });

  it('Hutang dimatikan CMS tetapi masih ada hutang → menu Hutang tetap tampil (Peta CMS)', () => {
    const d = toDashboardFeatures({ ...ALL_CMS_FEATURES, hutang: false });
    expect(dashboardMenus(d, 15000)).toContain('hutang');
    expect(dashboardMenus(d, 0)).not.toContain('hutang');
  });
});

describe('settingsMenus / hiddenSettings', () => {
  it('semua aktif → semua bagian tampil, tidak ada yang dijelaskan', () => {
    expect(Object.values(settingsMenus(ALL_CMS_FEATURES)).every(Boolean)).toBe(true);
    expect(hiddenSettings(ALL_CMS_FEATURES)).toEqual([]);
  });

  it('menu yang dimatikan disebut namanya, urut seperti di layar', () => {
    const f = { ...ALL_CMS_FEATURES, qris: false, menu_tampilan: false, menu_pembulatan: false };
    expect(settingsMenus(f)).toMatchObject({ tampilan: false, pembulatan: false, grosir: true, notaPrinter: true, qris: false });
    expect(hiddenSettings(f)).toEqual(['Tampilan', 'Pembulatan harga', 'QRIS']);
  });
});
