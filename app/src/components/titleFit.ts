/**
 * Lebar satu huruf judul (Plus Jakarta Sans tebal) dibanding ukuran hurufnya, dibulatkan ke atas. Diukur 23/11/2026 dari
 * semua kata judul halaman: paling lebar ±0,64 ("Ubah", "Tambah"); 0,66 memberi sedikit cadangan untuk Android.
 */
const TITLE_CHAR_WIDTH = 0.66;
/** Judul tidak dikecilkan di bawah ukuran teks isi Modern (16): lebih kecil dari itu tidak lagi terbaca sebagai judul. */
const TITLE_MIN_SIZE = 16;

/**
 * Ukuran huruf judul header supaya kata terpanjangnya muat satu baris (tahap responsif, Log Q-370). Di HP 320 dp atau
 * dengan huruf Sangat besar, ruang di antara tombol kiri-kanan bisa lebih sempit dari satu kata ("Keranjang",
 * "Transaksi") sehingga kata itu patah menjadi "Keranja / ng". Judul tetap boleh turun ke baris kedua di antara kata
 * (Log Q-80 a); hanya bila satu kata tidak muat, huruf judul dikecilkan secukupnya. `systemScale` = pembesaran huruf
 * sistem Android yang benar-benar dipakai (sudah dibatasi `fontLimit`), karena ukuran tampil = fontSize × pembesaran itu.
 */
export function fitTitleSize(title: string, availableWidth: number, baseSize: number, systemScale: number): number {
  if (availableWidth <= 0) return baseSize;
  const longestWord = Math.max(...title.split(/\s+/).map((word) => word.length));
  const fitting = Math.floor(availableWidth / (longestWord * TITLE_CHAR_WIDTH * systemScale));
  return fitting >= baseSize ? baseSize : Math.max(TITLE_MIN_SIZE, fitting);
}
