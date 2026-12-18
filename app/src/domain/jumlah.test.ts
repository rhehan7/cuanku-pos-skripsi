import {
  applyKey,
  convertEntry,
  emptyEntry,
  entryToCount,
  entryToGram,
  equivalentText,
  formatAngka,
  formatBerat,
  gramToEntryText,
  isKeyEnabled,
  type JumlahEntry,
  type JumlahUnit,
  type KeypadKey,
} from './jumlah';

// Isi baru setelah satu tombol (dulu `pressKey` di jumlah.ts; hanya dipakai tes, Log Q-362)
const pressKey = (entry: JumlahEntry, key: KeypadKey, unit: JumlahUnit): JumlahEntry => applyKey(entry, key, unit).entry;

/** Tekan beberapa tombol berurutan, kembalikan isi field. */
function type(keys: KeypadKey[], unit: JumlahUnit, start: JumlahEntry = emptyEntry): string {
  return keys.reduce((e, k) => pressKey(e, k, unit), start).text;
}

describe('C.4 format tampilan berat (tabel spesifikasi)', () => {
  test.each([
    [4000, '4 kg'],
    [4250, '4¼ kg'],
    [4500, '4½ kg'],
    [4750, '4¾ kg'],
    [4200, '4 kg 200 gram'],
    [750, '¾ kg'],
    [500, '½ kg'],
    [250, '¼ kg'],
    [200, '200 gram'],
    [0, '0 kg'],
  ])('%i gram → %s', (gram, shown) => {
    expect(formatBerat(gram)).toBe(shown);
  });
});

describe('C.1 aturan input berat (kg)', () => {
  test('1 lalu ¼ = 1¼ (contoh spesifikasi)', () => {
    expect(type(['1', '¼'], 'kg')).toBe('1¼');
  });
  test('1, 0, ¼ = 10¼ (contoh Tambah Produk)', () => {
    expect(type(['1', '0', '¼'], 'kg')).toBe('10¼');
  });
  test('pecahan berdiri sendiri bila field kosong', () => {
    expect(type(['½'], 'kg')).toBe('½');
    expect(type(['0', '¾'], 'kg')).toBe('¾');
  });
  test('hanya satu pecahan per jumlah', () => {
    expect(type(['1', '¼', '½'], 'kg')).toBe('1¼');
  });
  test('setelah pecahan tidak bisa ditambah angka', () => {
    expect(type(['1', '¼', '5'], 'kg')).toBe('1¼');
  });
  test('koma dan pecahan tidak bisa dipakai bersamaan', () => {
    expect(type(['4', ',', '¼'], 'kg')).toBe('4,');
    expect(type(['4', '¼', ','], 'kg')).toBe('4¼');
  });
  test('koma maksimal 3 angka di belakang koma', () => {
    expect(type(['4', ',', '2', '5', '0', '1'], 'kg')).toBe('4,250');
  });
  test('koma di field kosong menjadi 0,', () => {
    expect(type([',', '6'], 'kg')).toBe('0,6');
  });
  test('hanya satu koma', () => {
    expect(type(['4', ',', ',', '5'], 'kg')).toBe('4,5');
  });
  test('0 di depan diganti angka berikutnya', () => {
    expect(type(['0', '0', '7'], 'kg')).toBe('7');
  });
  test('Hapus menghapus satu karakter, pecahan terhapus utuh', () => {
    expect(type(['1', '0', '¼', 'hapus'], 'kg')).toBe('10');
    expect(type(['4', ',', '5', 'hapus', 'hapus'], 'kg')).toBe('4');
  });
  test('Kosongkan mengosongkan field', () => {
    expect(type(['1', '0', '¼', 'kosongkan'], 'kg')).toBe('');
  });
});

describe('C.1 pilihan gram dan varian pcs', () => {
  test('koma dan pecahan nonaktif saat gram, aktif saat kg', () => {
    for (const k of [',', '¼', '½', '¾'] as const) {
      expect(isKeyEnabled(k, 'gram')).toBe(false);
      expect(isKeyEnabled(k, 'pcs')).toBe(false);
      expect(isKeyEnabled(k, 'kg')).toBe(true);
    }
  });
  test('gram hanya bilangan bulat', () => {
    expect(type(['6', ',', '0', '¼', '0'], 'gram')).toBe('600');
  });
  test('pcs hanya angka', () => {
    expect(type(['1', '3', '½'], 'pcs')).toBe('13');
    expect(entryToCount('13')).toBe(13);
    expect(entryToCount('')).toBe(0);
  });
});

describe('C.2 nilai tersimpan (gram) dan konversi kg ↔ gram', () => {
  test.each([
    ['4,5', 4500],
    ['4,25', 4250],
    ['4,250', 4250],
    ['1¼', 1250],
    ['10¼', 10250],
    ['¾', 750],
    ['0,6', 600],
    ['4,', 4000],
    ['', 0],
  ])('kg "%s" → %i gram', (text, gram) => {
    expect(entryToGram(text, 'kg')).toBe(gram);
  });

  test('isi kg menampilkan pecahan: 0,25 → ¼, 0,5 → ½, 0,75 → ¾, 1,25 → 1¼', () => {
    expect(gramToEntryText(250, 'kg')).toBe('¼');
    expect(gramToEntryText(500, 'kg')).toBe('½');
    expect(gramToEntryText(750, 'kg')).toBe('¾');
    expect(gramToEntryText(1250, 'kg')).toBe('1¼');
    expect(gramToEntryText(4200, 'kg')).toBe('4,2');
    expect(gramToEntryText(1050, 'kg')).toBe('1,05');
  });

  test('4,5 kg ↔ 4500 gram', () => {
    expect(convertEntry({ text: '4,5', replace: false }, 'kg', 'gram').text).toBe('4500');
    expect(convertEntry({ text: '4500', replace: false }, 'gram', 'kg').text).toBe('4½');
  });
  test('1¼ kg ↔ 1250 gram', () => {
    expect(convertEntry({ text: '1¼', replace: false }, 'kg', 'gram').text).toBe('1250');
    expect(convertEntry({ text: '1250', replace: false }, 'gram', 'kg').text).toBe('1¼');
  });
  test('600 gram → 0,6 kg (contoh Telur Ayam)', () => {
    expect(convertEntry({ text: '600', replace: false }, 'gram', 'kg').text).toBe('0,6');
  });
});

describe('§2.2 mode ubah: angka lama tersorot', () => {
  const lama: JumlahEntry = { text: '13', replace: true };
  test('angka pertama menggantikan angka lama', () => {
    expect(type(['5'], 'pcs', lama)).toBe('5');
  });
  test('Hapus mengosongkan angka yang tersorot', () => {
    expect(type(['hapus'], 'pcs', lama)).toBe('');
  });
  test('setelah ketikan pertama, kembali normal', () => {
    expect(type(['5', '2'], 'pcs', lama)).toBe('52');
  });
});

describe('batas panjang angka', () => {
  test('pcs maksimal 6 digit', () => {
    expect(type(['9', '9', '9', '9', '9', '9', '9'], 'pcs')).toBe('999999');
  });
  test('gram maksimal 7 digit', () => {
    expect(type(['1', '2', '3', '4', '5', '6', '7', '8'], 'gram')).toBe('1234567');
  });
});

describe('alasan penolakan (setiap penolakan dijelaskan ke user, Q-06)', () => {
  const after = (keys: KeypadKey[], unit: JumlahUnit) => keys.reduce((e, k) => pressKey(e, k, unit), emptyEntry);
  test.each<[KeypadKey[], KeypadKey, JumlahUnit, string]>([
    [[], '¼', 'gram', 'hanyaKg'],
    [[], ',', 'gram', 'hanyaKg'],
    [['1', '¼'], '½', 'kg', 'satuPecahan'],
    [['1', '¼'], '5', 'kg', 'angkaSetelahPecahan'],
    [['4', ','], '¼', 'kg', 'komaDanPecahan'],
    [['4', '¼'], ',', 'kg', 'komaDanPecahan'],
    [['4', ','], ',', 'kg', 'komaSudahAda'],
    [['4', ',', '2', '5', '0'], '1', 'kg', 'maksDesimal'],
    [['9', '9', '9', '9', '9', '9'], '9', 'pcs', 'maksDigit'],
  ])('%j lalu %s (%s) → %s', (keys, key, unit, reason) => {
    const before = after(keys, unit);
    const r = applyKey(before, key, unit);
    expect(r.rejected).toBe(reason);
    expect(r.entry).toEqual(before);
  });
  test('tombol yang berlaku tidak punya alasan', () => {
    expect(applyKey(emptyEntry, '1', 'kg').rejected).toBeUndefined();
    expect(applyKey({ text: '1', replace: false }, '¼', 'kg').rejected).toBeUndefined();
  });
});

describe('keterangan "Sama dengan …" (Q-10)', () => {
  test('kg → gram dengan titik ribuan', () => {
    expect(equivalentText('10¼', 'kg')).toBe('10.250 gram');
    expect(equivalentText('0,6', 'kg')).toBe('600 gram');
  });
  test('gram → kg dengan pecahan bila pas', () => {
    expect(equivalentText('1250', 'gram')).toBe('1¼ kg');
    expect(equivalentText('600', 'gram')).toBe('0,6 kg');
  });
  test('kosong atau 0 tidak ditampilkan', () => {
    expect(equivalentText('', 'kg')).toBeNull();
    expect(equivalentText('0', 'gram')).toBeNull();
  });
  test('formatAngka', () => {
    expect(formatAngka(0)).toBe('0');
    expect(formatAngka(999)).toBe('999');
    expect(formatAngka(1000)).toBe('1.000');
    expect(formatAngka(9999999)).toBe('9.999.999');
  });
});
