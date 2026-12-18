import { applyKey, emptyEntry, type JumlahEntry, type JumlahUnit, type KeypadKey } from './jumlah';
import { rejectMessage, unitChangeMessage } from './jumlah-pesan';

// Isi baru setelah satu tombol (dulu `pressKey` di jumlah.ts; hanya dipakai tes, Log Q-362)
const pressKey = (entry: JumlahEntry, key: KeypadKey, unit: JumlahUnit): JumlahEntry => applyKey(entry, key, unit).entry;

/** Ketik `keys`, lalu tekan `key` yang ditolak; kembalikan pesannya. */
function messageAfter(keys: KeypadKey[], key: KeypadKey, unit: JumlahUnit): string {
  const entry: JumlahEntry = keys.reduce((e, k) => pressKey(e, k, unit), emptyEntry);
  const r = applyKey(entry, key, unit);
  if (!r.rejected) throw new Error(`tombol ${key} tidak ditolak`);
  return rejectMessage(r.rejected, entry, key, unit);
}

describe('contoh di pesan mengikuti isian user', () => {
  test('10, lalu ¼ → 10¼ atau 10,25 (contoh pemilik)', () => {
    const m = messageAfter(['1', '0', ','], '¼', 'kg');
    expect(m).toContain('10¼ atau 10,25');
    expect(m).toContain('tekan Hapus sampai koma hilang, lalu tekan ¼');
  });
  test(', lalu ½ di isian kosong → ½ atau 0,5', () => {
    expect(messageAfter([','], '½', 'kg')).toContain('½ atau 0,5');
  });
  test('4¾ lalu koma → sama dengan 4,75', () => {
    const m = messageAfter(['4', '¾'], ',', 'kg');
    expect(m).toContain('Sekarang tertulis 4¾, sama dengan 4,75');
    expect(m).toContain('membuang ¾');
  });
  test('1¼ lalu ½ → kalau maksudnya 1½', () => {
    expect(messageAfter(['1', '¼'], '½', 'kg')).toContain('Sekarang tertulis 1¼. Kalau maksudnya 1½');
  });
  test('1¼ lalu 5 → kalau maksudnya 15¼', () => {
    expect(messageAfter(['1', '¼'], '5', 'kg')).toContain('Kalau maksudnya 15¼, tekan Hapus, ketik 5, lalu tekan ¼ lagi');
  });
  test('¾ lalu 2 → kalau maksudnya 2¾', () => {
    expect(messageAfter(['¾'], '2', 'kg')).toContain('Kalau maksudnya 2¾');
  });
  test('koma kedua menyebut isian sekarang', () => {
    expect(messageAfter(['4', ',', '5'], ',', 'kg')).toBe('Koma sudah ada (4,5). Satu jumlah hanya boleh punya satu koma.');
  });
  test('desimal keempat menyebut isian sekarang', () => {
    expect(messageAfter(['4', ',', '2', '5', '0'], '1', 'kg')).toContain('Sekarang tertulis 4,250 kg');
  });
  test('pecahan saat gram → ¼ kg = 250 gram', () => {
    expect(messageAfter([], '¼', 'gram')).toContain('¼ kg = 250 gram, jadi ketik 250');
    expect(messageAfter(['6'], '¾', 'gram')).toContain('¾ kg = 750 gram, jadi ketik 750');
  });
  test('koma saat gram', () => {
    expect(messageAfter([], ',', 'gram')).toContain('Koma hanya untuk kg');
  });
  test('batas digit sesuai satuan', () => {
    expect(messageAfter(['9', '9', '9', '9', '9', '9'], '1', 'pcs')).toContain('999.999 pcs');
    expect(messageAfter(['9', '9', '9', '9', '9', '9', '9'], '1', 'gram')).toContain('9.999.999 gram');
  });
});

describe('pemberitahuan ganti satuan', () => {
  test('dengan isian', () => {
    expect(unitChangeMessage('kg', 'gram', '10¼', '10250')).toBe('Satuan diganti ke gram. 10¼ kg menjadi 10250 gram.');
    expect(unitChangeMessage('gram', 'kg', '600', '0,6')).toBe('Satuan diganti ke kilogram (kg). 600 gram menjadi 0,6 kg.');
  });
  test('koma di akhir yang belum diisi tidak ikut ditulis', () => {
    expect(unitChangeMessage('kg', 'gram', '10,', '10000')).toBe('Satuan diganti ke gram. 10 kg menjadi 10000 gram.');
  });
  test('isian kosong', () => {
    expect(unitChangeMessage('kg', 'gram', '', '')).toBe('Satuan diganti ke gram.');
  });
});
