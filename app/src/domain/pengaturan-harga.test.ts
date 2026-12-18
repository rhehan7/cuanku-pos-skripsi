import { DEFAULT_PRICE_SETTINGS } from './harga-paket';
import { parsePriceSettings, roundingCaption, roundingExamples } from './pengaturan-harga';

describe('Pengaturan harga toko (Log Q-100)', () => {
  it('belum pernah diatur / rusak → bawaan spesifikasi (Per item, Ke atas, Harga paket + sisanya eceran)', () => {
    expect(parsePriceSettings(null)).toEqual(DEFAULT_PRICE_SETTINGS);
    expect(parsePriceSettings('bukan json')).toEqual(DEFAULT_PRICE_SETTINGS);
    expect(parsePriceSettings('[1,2]')).toEqual(DEFAULT_PRICE_SETTINGS);
  });

  it('pilihan tersimpan dibaca kembali; nilai tak dikenal per kolom → bawaan kolom itu', () => {
    expect(parsePriceSettings('{"rounding":"total","direction":"terdekat","defaultMode":"semua"}')).toEqual({ rounding: 'total', direction: 'terdekat', defaultMode: 'semua' });
    expect(parsePriceSettings('{"rounding":"mati","direction":"ke samping"}')).toEqual({ rounding: 'mati', direction: 'atas', defaultMode: 'sisa' });
  });

  it('keterangan pembulatan di Coba Hitung mengikuti pengaturan', () => {
    expect(roundingCaption(DEFAULT_PRICE_SETTINGS)).toBe('Dibulatkan per item, ke atas (Pengaturan Toko).');
    expect(roundingCaption({ ...DEFAULT_PRICE_SETTINGS, rounding: 'mati' })).toBe('Pembulatan dimatikan (Pengaturan Toko).');
  });
});

describe('Contoh pembulatan di Pengaturan Toko (Log Q-71, rumus E.3)', () => {
  it('Ke atas: …100 → 500, …600 → ribuan berikutnya, …000 dan …500 tetap', () => {
    expect(roundingExamples(5000, 'atas')).toBe('5.100 jadi 5.500; 5.600 jadi 6.000; 5.000 dan 5.500 tetap');
  });

  it('Ke terdekat: …200 turun, …250 dan …700 → 500, …750 naik (titik tengah ke atas)', () => {
    expect(roundingExamples(5000, 'terdekat')).toBe('5.200 jadi 5.000; 5.250 jadi 5.500; 5.700 jadi 5.500; 5.750 jadi 6.000; 5.000 dan 5.500 tetap');
  });

  it('nilai dasar lain (contoh harga barang dan total transaksi) memakai rumus yang sama', () => {
    expect(roundingExamples(18000, 'atas')).toBe('18.100 jadi 18.500; 18.600 jadi 19.000; 18.000 dan 18.500 tetap');
    expect(roundingExamples(167000, 'terdekat')).toBe('167.200 jadi 167.000; 167.250 jadi 167.500; 167.700 jadi 167.500; 167.750 jadi 168.000; 167.000 dan 167.500 tetap');
  });
});
