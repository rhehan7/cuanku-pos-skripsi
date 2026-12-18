/**
 * Kolom kode aktivasi toko (U-03, spesifikasi CMS "Menghubungkan HP ke toko"). Kode: 3 + 4 huruf besar/angka
 * dengan strip, misalnya KHR-7Q4M, tanpa karakter yang mirip (O/0, I/1, L). Murni tanpa UI.
 */

const VALID = /^[A-HJKMNP-Z2-9]$/;
/** Huruf/angka yang memang tidak pernah dipakai kode, supaya tidak tertukar saat dibaca. */
const CONFUSING: Record<string, string> = { O: 'huruf O', I: 'huruf I', L: 'huruf L', '0': 'angka 0', '1': 'angka 1' };
export const KODE_LENGTH = 7;

export interface KodeInput {
  /** Teks yang ditampilkan: huruf besar, strip ditambahkan sendiri setelah 3 karakter. */
  text: string;
  /** Karakter yang tidak dipakai kode dan dibuang (O, 0, I, 1, L, atau tanda baca), untuk dijelaskan. */
  rejected: string[];
  /** Ketikan lebih dari 7 huruf/angka (kelebihannya dibuang). */
  tooLong: boolean;
}

/** Rapikan ketikan user: huruf kecil jadi besar, spasi dan strip ketikan diabaikan, strip ditambahkan sendiri. */
export function formatKode(raw: string): KodeInput {
  const chars: string[] = [];
  const rejected: string[] = [];
  let tooLong = false;
  for (const char of raw.toUpperCase()) {
    if (char === '-' || /\s/.test(char)) continue;
    if (!VALID.test(char)) {
      if (!rejected.includes(char)) rejected.push(char);
      continue;
    }
    if (chars.length === KODE_LENGTH) {
      tooLong = true;
      continue;
    }
    chars.push(char);
  }
  // Strip baru ditulis saat karakter ke-4 diketik: menghapus mundur tidak tersangkut di strip
  const text = chars.length > 3 ? `${chars.slice(0, 3).join('')}-${chars.slice(3).join('')}` : chars.join('');
  return { text, rejected, tooLong };
}

/** Jumlah huruf/angka yang sudah diketik (tanpa strip). */
export const kodeCount = (text: string) => text.replace(/-/g, '').length;

export const kodeLengkap = (text: string) => kodeCount(text) === KODE_LENGTH;

/** Penjelasan karakter yang dibuang ("jangan pernah diam"). */
export function pesanKodeDitolak(rejected: string[]): string {
  const known = rejected.filter((char) => CONFUSING[char]).map((char) => CONFUSING[char]);
  if (known.length === rejected.length && known.length > 0) {
    return `Kode tidak memakai ${daftar(known)}, supaya tidak tertukar. Periksa lagi kodenya.`;
  }
  return 'Kode hanya berisi huruf dan angka. Periksa lagi kodenya.';
}

function daftar(items: string[]): string {
  return items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} atau ${items.at(-1)}`;
}
