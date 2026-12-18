/**
 * Logika Keypad Jumlah dan format jumlah berat (spesifikasi C.1, C.2, C.4; Fitur 2 §2.2).
 * Murni tanpa UI. Berat selalu disimpan dalam gram (bilangan bulat).
 */

/** Satuan isian: pcs (bilangan bulat), kg (boleh koma/pecahan), gram (bilangan bulat). */
export type JumlahUnit = 'pcs' | 'kg' | 'gram';

export type FractionKey = '¼' | '½' | '¾';
export type DigitKey = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9';
export type KeypadKey = DigitKey | ',' | FractionKey | 'hapus' | 'kosongkan';

export const FRACTIONS: Record<FractionKey, number> = { '¼': 250, '½': 500, '¾': 750 };
const FRACTION_BY_GRAM: Record<number, FractionKey> = { 250: '¼', 500: '½', 750: '¾' };

/** Batas digit angka bulat supaya nilai tetap masuk akal (999.999 pcs/kg; 9.999.999 gram). */
const MAX_INT_DIGITS: Record<JumlahUnit, number> = { pcs: 6, kg: 6, gram: 7 };
/** Koma maksimal 3 angka di belakang koma (C.1). */
const MAX_DECIMALS = 3;

/**
 * Isi field jumlah seperti yang diketik, misalnya "10¼", "4,25", "600".
 * `''` berarti kosong (nilainya 0, C.1 "Default nilai jumlah = 0").
 * `replace` = angka lama tersorot (mode ubah): ketikan pertama menggantikannya (§2.2).
 */
export interface JumlahEntry {
  text: string;
  replace: boolean;
}

export const emptyEntry: JumlahEntry = { text: '', replace: false };

const isFraction = (char: string): char is FractionKey => char in FRACTIONS;
const hasFraction = (t: string) => [...t].some(isFraction);

/** Tombol koma dan pecahan hanya aktif untuk kg; nonaktif (tetap terlihat) saat gram (C.1). */
export function isKeyEnabled(key: KeypadKey, unit: JumlahUnit): boolean {
  if (key === ',' || isFraction(key)) return unit === 'kg';
  return true;
}

/**
 * Alasan tombol tidak berpengaruh. Setiap penolakan wajib dijelaskan ke user
 * (keputusan pemilik 28/10/2026, Q-06); teks pesannya ada di komponen keypad.
 */
export type RejectReason =
  | 'hanyaKg' // koma/pecahan saat gram
  | 'satuPecahan' // pecahan kedua
  | 'angkaSetelahPecahan'
  | 'komaDanPecahan' // koma + pecahan dalam satu jumlah
  | 'komaSudahAda'
  | 'maksDesimal' // lebih dari 3 angka di belakang koma
  | 'maksDigit';

export interface KeyResult {
  entry: JumlahEntry;
  /** Ada → tombol ditolak, isi tidak berubah. */
  rejected?: RejectReason;
}

const ok = (text: string): KeyResult => ({ entry: { text, replace: false } });
const reject = (entry: JumlahEntry, rejected: RejectReason): KeyResult => ({ entry, rejected });

/** Proses satu tekanan tombol keypad. Tombol yang tidak berlaku ditolak beserta alasannya. */
export function applyKey(entry: JumlahEntry, key: KeypadKey, unit: JumlahUnit): KeyResult {
  if (key === 'kosongkan') return { entry: emptyEntry };
  if (!isKeyEnabled(key, unit)) return reject(entry, 'hanyaKg');
  // Angka lama tersorot: Hapus mengosongkan, tombol lain mulai dari kosong
  if (entry.replace) {
    if (key === 'hapus') return { entry: emptyEntry };
    return applyKey(emptyEntry, key, unit);
  }

  const t = entry.text;
  if (key === 'hapus') return ok([...t].slice(0, -1).join(''));

  if (key === ',') {
    if (hasFraction(t)) return reject(entry, 'komaDanPecahan');
    if (t.includes(',')) return reject(entry, 'komaSudahAda');
    return ok((t === '' ? '0' : t) + ',');
  }

  if (isFraction(key)) {
    // Satu pecahan saja, tidak bisa bersama koma; berdiri sendiri bila kosong/0
    if (t.includes(',')) return reject(entry, 'komaDanPecahan');
    if (hasFraction(t)) return reject(entry, 'satuPecahan');
    return ok((t === '' || t === '0' ? '' : t) + key);
  }

  // Angka
  if (hasFraction(t)) return reject(entry, 'angkaSetelahPecahan');
  const [intPart, decPart] = t.split(',');
  if (decPart !== undefined) {
    if (decPart.length >= MAX_DECIMALS) return reject(entry, 'maksDesimal');
    return ok(t + key);
  }
  if (t === '0') return ok(key); // 0 di depan diganti
  if (intPart.length >= MAX_INT_DIGITS[unit]) return reject(entry, 'maksDigit');
  return ok(t + key);
}

/** Isi field (kg/gram) → gram. Isi yang belum selesai seperti "4," dibaca 4 kg. */
export function entryToGram(text: string, unit: 'kg' | 'gram'): number {
  if (text === '') return 0;
  if (unit === 'gram') return parseInt(text, 10) || 0;

  const last = [...text].at(-1) ?? '';
  if (isFraction(last)) {
    const whole = text.slice(0, -last.length);
    return (whole === '' ? 0 : parseInt(whole, 10)) * 1000 + FRACTIONS[last];
  }
  const [intPart, decPart = ''] = text.split(',');
  const grams = decPart.padEnd(3, '0').slice(0, 3);
  return (parseInt(intPart || '0', 10) || 0) * 1000 + (parseInt(grams, 10) || 0);
}

/** Isi field pcs → jumlah (bilangan bulat). */
export function entryToCount(text: string): number {
  return text === '' ? 0 : parseInt(text, 10) || 0;
}

/**
 * Gram → isi field. Dalam kg, sisa 250/500/750 gram ditulis pecahan (0,25 → ¼, 1,25 → 1¼, C.2);
 * sisa lain memakai koma (4200 → "4,2").
 */
export function gramToEntryText(gram: number, unit: 'kg' | 'gram'): string {
  if (unit === 'gram') return String(gram);
  const whole = Math.floor(gram / 1000);
  const rest = gram % 1000;
  if (rest === 0) return String(whole);
  const fraction = FRACTION_BY_GRAM[rest];
  if (fraction) return whole === 0 ? fraction : `${whole}${fraction}`;
  const dec = String(rest).padStart(3, '0').replace(/0+$/, '');
  return `${whole},${dec}`;
}

/** Ganti pilihan kg ↔ gram: angka yang sudah diketik dikonversi (4,5 kg ↔ 4500 gram, C.2). */
export function convertEntry(entry: JumlahEntry, from: 'kg' | 'gram', to: 'kg' | 'gram'): JumlahEntry {
  if (from === to || entry.text === '') return entry;
  return { text: gramToEntryText(entryToGram(entry.text, from), to), replace: entry.replace };
}

/**
 * Format tampilan stok/jumlah berat (C.4): kg utuh, lalu sisa ¼/½/¾ kg bila pas, selain itu gram.
 * 4250 → "4¼ kg", 4200 → "4 kg 200 gram", 750 → "¾ kg", 200 → "200 gram", 0 → "0 kg".
 */
export function formatBerat(gram: number): string {
  const whole = Math.floor(gram / 1000);
  const rest = gram % 1000;
  if (rest === 0) return `${whole} kg`;
  const fraction = FRACTION_BY_GRAM[rest];
  // Pecahan menempel pada angka seperti label timbangan ("4½ kg"), sisa lain dalam gram tanpa "+" (pemilik 03/11/2026)
  if (fraction) return whole === 0 ? `${fraction} kg` : `${whole}${fraction} kg`;
  return whole === 0 ? `${rest} gram` : `${whole} kg ${rest} gram`;
}

/** Angka dengan titik ribuan (10250 → "10.250"), tanpa bergantung pada Intl. */
export function formatAngka(value: number): string {
  return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/**
 * Keterangan "Sama dengan …" di bawah kolom berat (usulan K-02 v2, Q-10): menunjukkan isian dalam
 * satuan lain supaya user yakin angkanya terbaca benar. kg → gram ("10.250 gram"), gram → kg ("1¼ kg").
 * Kosong/0 → null (tidak ditampilkan).
 */
export function equivalentText(text: string, unit: 'kg' | 'gram'): string | null {
  const gramValue = entryToGram(text, unit);
  if (gramValue === 0) return null;
  return unit === 'kg' ? `${formatAngka(gramValue)} gram` : `${gramToEntryText(gramValue, 'kg')} kg`;
}
