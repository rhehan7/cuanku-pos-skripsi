import { customerListHint, customerNameError, formatPhone, normalizePhone, phoneError, searchCustomers, showCustomerSearch, standardName } from './pelanggan';

describe('Pelanggan (§2.4)', () => {
  it('nama distandarkan: huruf pertama setiap kata besar, spasi dirapikan', () => {
    expect(standardName('budi santoso')).toBe('Budi Santoso');
    expect(standardName('  budi   santoso ')).toBe('Budi Santoso');
    // Singkatan yang sengaja ditulis besar tetap; huruf setelah "(" juga dibesarkan
    expect(standardName('budi santoso (RT 03)')).toBe('Budi Santoso (RT 03)');
    expect(standardName('budi (rt 03)')).toBe('Budi (Rt 03)');
    expect(standardName('siti-aminah')).toBe('Siti-Aminah');
  });

  it('nama wajib, unik tanpa membedakan huruf besar/kecil', () => {
    const taken = new Set(['budi santoso']);
    expect(customerNameError('  ', taken)).toBe('Isi nama pelanggan.');
    expect(customerNameError('BUDI  santoso', taken)).toContain('sudah tersedia');
    expect(customerNameError('Budi Santoso (RT 03)', taken)).toBeNull();
  });

  it('nama dengan karakter yang tidak bisa dicetak di nota ditolak', () => {
    expect(customerNameError('Budi 😀', new Set())).not.toBeNull();
  });

  it('cari: setiap kata ada di nama, tanpa membedakan huruf besar/kecil', () => {
    const list = [{ name: 'Budi Santoso' }, { name: 'Budi Santoso (RT 03)' }, { name: 'Budi Rahman' }, { name: 'Siti Aminah' }];
    expect(searchCustomers(list, 'budi').map((c) => c.name)).toEqual(['Budi Santoso', 'Budi Santoso (RT 03)', 'Budi Rahman']);
    expect(searchCustomers(list, 'SANTOSO rt').map((c) => c.name)).toEqual(['Budi Santoso (RT 03)']);
    expect(searchCustomers(list, 'joko')).toEqual([]);
    expect(searchCustomers(list, '  ')).toHaveLength(4);
  });

  it('keterangan daftar dipotong hanya tanpa ketikan', () => {
    expect(customerListHint(30, 120, '')).toBe('Menampilkan 30 dari 120 pelanggan. Ketik nama untuk mencari yang lain.');
    expect(customerListHint(12, 12, '')).toBe('');
    expect(customerListHint(3, 120, 'budi')).toBe('');
  });

  it('No. HP: dirapikan ke awalan 08; opsional; tidak sah ditolak (T-07)', () => {
    expect(normalizePhone('')).toBe('');
    expect(normalizePhone('  ')).toBe('');
    expect(normalizePhone('0812 3456 7890')).toBe('081234567890');
    expect(normalizePhone('0812-3456-789')).toBe('08123456789');
    expect(normalizePhone('+62 812 3456 7890')).toBe('081234567890');
    expect(normalizePhone('6281234567890')).toBe('081234567890');
    // Bukan nomor HP: telepon rumah, terlalu pendek/panjang, berisi huruf
    expect(normalizePhone('0215551234')).toBeNull();
    expect(normalizePhone('0812345')).toBeNull();
    expect(normalizePhone('08123456789012')).toBeNull();
    expect(normalizePhone('0812abc4567')).toBeNull();
    expect(phoneError('0812')).toBe('No. HP diawali 08 dan berisi 10–13 angka, misalnya 0812 3456 7890.');
    expect(phoneError('')).toBeNull();
  });

  it('No. HP ditampilkan per 4 angka', () => {
    expect(formatPhone('081234567890')).toBe('0812 3456 7890');
    expect(formatPhone('08123456789')).toBe('0812 3456 789');
  });

  it('Kelola Pelanggan: kolom cari bila pelanggan lebih dari 8 atau sedang mencari (T-20)', () => {
    expect(showCustomerSearch(8, '')).toBe(false);
    expect(showCustomerSearch(9, '')).toBe(true);
    expect(showCustomerSearch(3, 'bu')).toBe(true);
  });
});
