import {
  isBackedUpSetting,
  parseBackupSettings,
  photoEntryName,
  photoFileName,
  photoNameFromEntry,
  photosToBackup,
  pickBackupSettings,
  relocatePhotoUri,
  settingsRestorePlan,
  sqliteForMemory,
  unusedPhotos,
} from './backup-isi';

const OLD = 'file:///data/user/0/host.exp.exponent/files/foto';
const NEW = 'file:///data/user/0/com.cuanku.pos/files/foto/';
const A = '3f2b9c1e-1111-4a2b-9c3d-000000000001.webp';
const B = '3f2b9c1e-2222-4a2b-9c3d-000000000002.webp';
const qris = (uri: string) => JSON.stringify({ kind: 'foto', uri });

describe('Pengaturan yang ikut dicadangkan (Fitur 6.1 "Isi file")', () => {
  it('pengaturan toko, tampilan, dan printer ikut; aktivasi CMS, printer tersambung, PIN, keranjang, pratinjau tidak', () => {
    for (const key of ['setting.tampilan', 'setting.ukuran-huruf', 'setting.getar', 'setting.nota', 'setting.harga', 'setting.qris', 'printer.kertas'])
      expect(isBackedUpSetting(key)).toBe(true);
    for (const key of ['cms.token', 'cms.installation-id', 'printer.terakhir', 'pin.hash', 'transaksi.keranjang', 'pratinjau.latar', 'uat.letakPesan', 'hint.x.seen', 'log.galat', 'db.products'])
      expect(isBackedUpSetting(key)).toBe(false);
  });
  it('dari semua isi penyimpanan hanya yang ikut diambil', () => {
    expect(pickBackupSettings([['setting.tampilan', 'klasik'], ['cms.token', 'rahasia'], ['setting.getar', null]])).toEqual({ 'setting.tampilan': 'klasik' });
  });
});

describe('Foto di dalam cadangan', () => {
  it('nama file foto aplikasi dari alamat lengkap; alamat lain bukan foto aplikasi', () => {
    expect(photoFileName(`${OLD}/${A}`)).toBe(A);
    expect(photoFileName('file:///cache/ImagePicker/x.jpg')).toBeNull();
    expect(photoFileName(`${OLD}/../rahasia.db`)).toBeNull();
    expect(photoFileName(null)).toBeNull();
  });
  it('nama berkas di cadangan bolak-balik', () => {
    expect(photoNameFromEntry(photoEntryName(A))).toBe(A);
    expect(photoNameFromEntry('database.sqlite')).toBeNull();
    expect(photoNameFromEntry('foto/../x.webp')).toBeNull();
  });
  it('foto produk (termasuk ganda) + foto QRIS dikemas sekali masing-masing', () => {
    expect(photosToBackup([`${OLD}/${A}`, null, `${OLD}/${A}`], { 'setting.qris': qris(`${OLD}/${B}`) })).toEqual([A, B]);
    expect(photosToBackup([], { 'setting.qris': JSON.stringify({ kind: 'contoh' }) })).toEqual([]);
  });
  it('dipulihkan di HP lain / versi build: alamat foto memakai folder foto HP tujuan; foto yang hilang → tanpa foto', () => {
    const restored = new Set([A]);
    expect(relocatePhotoUri(`${OLD}/${A}`, NEW, restored)).toBe(`${NEW}${A}`);
    expect(relocatePhotoUri(`${OLD}/${B}`, NEW, restored)).toBeNull();
    expect(relocatePhotoUri(null, NEW, restored)).toBeNull();
  });
});

describe('Foto yang tidak dipakai lagi setelah restore dibersihkan (Q-323 f)', () => {
  it('foto toko sebelum restore yang tidak dirujuk produk/QRIS dibuang; yang dipakai dan file lain tetap', () => {
    const folder = [A, B, 'catatan.txt', 'c0ffee00-0000-4000-8000-000000000003.webp'];
    const unused = unusedPhotos(folder, [`${NEW}${A}`], { 'setting.qris': qris(`${NEW}c0ffee00-0000-4000-8000-000000000003.webp`) });
    expect(unused).toEqual([B]);
  });
  it('restore berulang tidak menumpuk: setelah dibersihkan hanya foto yang dipakai yang tersisa', () => {
    // Folder = foto toko lama (A) + foto dari cadangan (B); data hasil restore hanya memakai B
    expect(unusedPhotos([A, B], [`${NEW}${B}`], {})).toEqual([A]);
  });
});

describe('Menulis pengaturan saat restore: sama persis dengan saat dicadangkan', () => {
  const backup = { 'setting.tampilan': 'modern', 'setting.qris': qris(`${OLD}/${A}`) };
  it('nilai cadangan dipakai, alamat QRIS disesuaikan; pengaturan sekarang yang tidak ada di cadangan dihapus', () => {
    const plan = settingsRestorePlan({ 'setting.tampilan': 'klasik', 'setting.getar': 'kuat' }, backup, NEW, new Set([A]));
    expect(plan.set).toEqual({ 'setting.tampilan': 'modern', 'setting.qris': qris(`${NEW}${A}`) });
    expect(plan.remove).toEqual(['setting.getar']);
  });
  it('foto QRIS tidak ada di cadangan → QRIS tidak diatur (terkunci & dijelaskan), bukan gambar rusak', () => {
    const plan = settingsRestorePlan({ 'setting.qris': qris(`${NEW}x.webp`) }, backup, NEW, new Set());
    expect(plan.set['setting.qris']).toBeUndefined();
    expect(plan.remove).toEqual(['setting.qris']);
  });
  it('pengaturan milik HP tujuan (aktivasi CMS dll.) tidak disentuh, walau ada di file cadangan', () => {
    const plan = settingsRestorePlan({ 'cms.token': 'baru' }, { 'cms.token': 'lama' }, NEW, new Set());
    expect(plan).toEqual({ set: {}, remove: [] });
  });
  it('database dari HP (mode WAL) disiapkan untuk dibuka di memori; bukan database → null', () => {
    const header = new Uint8Array(100);
    header.set(new TextEncoder().encode('SQLite format 3\u0000'));
    header[18] = 2;
    header[19] = 2;
    const ready = sqliteForMemory(header);
    expect(ready && [ready[18], ready[19]]).toEqual([1, 1]);
    expect(header[18]).toBe(2);
    expect(sqliteForMemory(new Uint8Array(100))).toBeNull();
    expect(sqliteForMemory(new Uint8Array(10))).toBeNull();
  });
  it('isi pengaturan.json rusak → null', () => {
    expect(parseBackupSettings('{"setting.tampilan":"klasik"}')).toEqual({ 'setting.tampilan': 'klasik' });
    expect(parseBackupSettings('[1]')).toBeNull();
    expect(parseBackupSettings('{"a":1}')).toBeNull();
    expect(parseBackupSettings('bukan json')).toBeNull();
  });
});
