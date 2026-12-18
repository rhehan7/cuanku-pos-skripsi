/**
 * Pesan penjelasan Keypad Jumlah (K-02 v3). Contoh di dalam pesan dibuat dari angka yang sedang
 * diketik user, supaya user langsung tahu cara yang benar (umpan balik pemilik 28/10/2026).
 * Kalimat: apa yang terjadi + apa yang bisa dilakukan.
 */
import {
  FRACTIONS,
  formatAngka,
  type FractionKey,
  type JumlahEntry,
  type JumlahUnit,
  type KeypadKey,
  type RejectReason,
} from './jumlah';

const DECIMAL: Record<FractionKey, string> = { '¼': '25', '½': '5', '¾': '75' };

const isFraction = (char: string): char is FractionKey => char in FRACTIONS;

/** Angka bulat di depan isian ("10,5" → "10", "1¼" → "1", "" → ""). */
function wholePart(text: string): string {
  return text.split(',')[0].replace(/[¼½¾]/g, '');
}

/** Pecahan di isian, bila ada. */
function fractionIn(text: string): FractionKey | undefined {
  return [...text].find(isFraction);
}

/** "10" + ¼ → "10¼"; "" atau "0" + ¼ → "¼". */
function withFraction(whole: string, fraction: FractionKey): string {
  return whole === '' || whole === '0' ? fraction : `${whole}${fraction}`;
}

/** "10" + ¼ → "10,25"; "" + ¼ → "0,25". */
function withDecimal(whole: string, fraction: FractionKey): string {
  return `${whole === '' ? '0' : whole},${DECIMAL[fraction]}`;
}

/**
 * Pesan untuk tombol `key` yang ditolak saat isian `entry` (satuan `unit`).
 * Contoh: isian "10," lalu ¼ → "… Pilih salah satu: 10¼ atau 10,25. …"
 */
export function rejectMessage(reason: RejectReason, entry: JumlahEntry, key: KeypadKey, unit: JumlahUnit): string {
  const text = entry.text;
  const whole = wholePart(text);
  const existing = fractionIn(text);

  switch (reason) {
    case 'hanyaKg': {
      if (isFraction(key)) {
        const fractionInfo = FRACTIONS[key];
        return `Pecahan hanya untuk kg. Saat memakai gram, ketik angka bulat: ${key} kg = ${fractionInfo} gram, jadi ketik ${fractionInfo}. Atau ganti pilihan ke kg.`;
      }
      return 'Koma hanya untuk kg. Saat memakai gram, ketik angka bulat, misalnya 600 untuk 600 gram. Atau ganti pilihan ke kg.';
    }

    case 'komaDanPecahan': {
      if (isFraction(key)) {
        // Sudah ada koma, lalu menekan pecahan
        return `Koma dan pecahan tidak bisa dipakai bersamaan. Pilih salah satu: ${withFraction(whole, key)} atau ${withDecimal(whole, key)}. Untuk ${withFraction(whole, key)}, tekan Hapus sampai koma hilang, lalu tekan ${key}.`;
      }
      // Sudah ada pecahan, lalu menekan koma
      const fraction = existing ?? '¼';
      return `Koma dan pecahan tidak bisa dipakai bersamaan. Sekarang tertulis ${withFraction(whole, fraction)}, sama dengan ${withDecimal(whole, fraction)}. Kalau mau memakai koma, tekan Hapus dulu untuk membuang ${fraction}.`;
    }

    case 'satuPecahan': {
      const now = withFraction(whole, existing ?? '¼');
      const want = isFraction(key) ? withFraction(whole, key) : now;
      return `Hanya boleh satu pecahan. Sekarang tertulis ${now}. Kalau maksudnya ${want}, tekan Hapus dulu, lalu tekan ${key}.`;
    }

    case 'angkaSetelahPecahan': {
      const fraction = existing ?? '¼';
      const want = `${whole === '0' ? '' : whole}${key}${fraction}`;
      return `Angka harus diketik sebelum pecahan. Kalau maksudnya ${want}, tekan Hapus, ketik ${key}, lalu tekan ${fraction} lagi.`;
    }

    case 'komaSudahAda':
      return `Koma sudah ada (${text}). Satu jumlah hanya boleh punya satu koma.`;

    case 'maksDesimal':
      return `Paling banyak 3 angka di belakang koma. Sekarang tertulis ${text} kg. Untuk ukuran yang lebih kecil, pakai pilihan gram.`;

    case 'maksDigit': {
      const max = unit === 'gram' ? 9_999_999 : 999_999;
      return `Jumlah paling banyak ${formatAngka(max)} ${unit}. Angka tidak bisa ditambah lagi.`;
    }
  }
}

/** Pemberitahuan setelah satuan diganti (K-02 v3): isian ikut dikonversi, jadi harus dijelaskan. */
export function unitChangeMessage(from: 'kg' | 'gram', to: 'kg' | 'gram', before: string, after: string): string {
  const name = to === 'kg' ? 'kilogram (kg)' : 'gram';
  before = before.replace(/,$/, ''); // "10," yang belum selesai ditulis "10"
  if (before === '' || before === '0') return `Satuan diganti ke ${name}.`;
  return `Satuan diganti ke ${name}. ${before} ${from} menjadi ${after} ${to}.`;
}
