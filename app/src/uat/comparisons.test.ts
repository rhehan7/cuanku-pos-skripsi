import type { UatChoices } from '@/components/UatChoices';
import { COMPARISONS, currentVersionIndex, hrefParts, isRouteComparison, versionShortLabel } from './comparisons';

// Pilihan bawaan (versi sekarang) semua kunci, sama dengan nilai pertama UAT_OPTIONS (tidak diimpor: modul itu memuat
// penyimpanan SQLite yang tidak ada di Jest)
const defaults: UatChoices = { kolom: 'rata', header: 'label', simpan: 'langsung', produk: 'daftar', hapus: 'keypad', hapusBarang: 'langsung', letakPesan: 'bawah' };
const find = (id: string) => COMPARISONS.find((item) => item.id === id)!;

describe('Bilah pembanding UAT di halaman (Log Q-390)', () => {
  it('pembanding lewat pilihan semua halaman: versi = pilihan yang tersimpan', () => {
    const kolom = find('K-01d');
    expect(isRouteComparison(kolom)).toBe(false);
    const route = { name: 'p04' };
    expect(currentVersionIndex(kolom, { choices: defaults, fontScale: 'normal', route })).toBe(0);
    expect(currentVersionIndex(kolom, { choices: { ...defaults, kolom: 'cekung' }, fontScale: 'normal', route })).toBe(1);
  });

  it('Ukuran huruf: versi = ukuran huruf sekarang', () => {
    const huruf = find('U-02');
    expect(currentVersionIndex(huruf, { choices: defaults, fontScale: 'besar', route: { name: 't01' } })).toBe(1);
    expect(currentVersionIndex(huruf, { choices: defaults, fontScale: 'sangat-besar', route: { name: 't01' } })).toBe(-1);
  });

  it('pembanding lewat alamat: parameter yang cocok diutamakan; halaman lain = tidak ada versi', () => {
    const riwayat = find('T-12');
    expect(isRouteComparison(riwayat)).toBe(true);
    expect(currentVersionIndex(riwayat, { choices: defaults, fontScale: 'normal', route: { name: 't12' } })).toBe(0);
    expect(currentVersionIndex(riwayat, { choices: defaults, fontScale: 'normal', route: { name: 't12', params: { versi: 'usulan' } } })).toBe(1);
    expect(currentVersionIndex(riwayat, { choices: defaults, fontScale: 'normal', route: { name: 't01' } })).toBe(-1);
  });

  it('pembanding dua halaman (R-02): versi = halaman yang dibuka', () => {
    const rencana = find('R-02');
    expect(currentVersionIndex(rencana, { choices: defaults, fontScale: 'normal', route: { name: 'r02-pilih' } })).toBe(0);
    expect(currentVersionIndex(rencana, { choices: defaults, fontScale: 'normal', route: { name: 'r02' } })).toBe(1);
  });

  it('alamat dan nama tombol segmen', () => {
    expect(hrefParts('/t13')).toEqual({ name: 't13', params: {} });
    expect(hrefParts({ pathname: '/t12', params: { versi: 'usulan' } })).toEqual({ name: 't12', params: { versi: 'usulan' } });
    expect([0, 1, 2].map(versionShortLabel)).toEqual(['Sekarang', 'Pembanding A', 'Pembanding B']);
  });

  it('setiap pembanding punya id unik dan minimal 2 versi', () => {
    expect(new Set(COMPARISONS.map((item) => item.id)).size).toBe(COMPARISONS.length);
    for (const item of COMPARISONS) expect(item.versions.length).toBeGreaterThanOrEqual(2);
  });
});
