/**
 * Angka rupiah dari Nilai Persediaan tanpa selisih (spesifikasi E.1 "Angka rupiah dari Nilai Persediaan", Log Q-91,
 * Q-92). Murni tanpa UI dan database.
 *
 * Nilai Persediaan disimpan teliti dalam mili-rupiah (×1000), sedangkan yang dicatat di transaksi dan Laporan selalu
 * rupiah bulat. Aturan bersama untuk semua angka itu (HPP item, nilai Penyesuaian Persediaan, pembatalan):
 * 1. Angka rupiah sebuah kejadian = nilai sebelum dibulatkan − nilai sesudah dibulatkan (bukan jumlah × Harga Modal yang
 *    dibulatkan). Karena itu angka-angka rupiah "bersambung": Σ angka masuk − Σ angka keluar = nilai sekarang dibulatkan,
 *    persis, dalam urutan kejadian apa pun.
 * 2. Barang keluar mengurangi nilai sebanding jumlahnya; barang terakhir mengambil seluruh sisa nilai (stok 0 → nilai 0).
 * 3. Pembatalan mengembalikan nilai **tepat sebesar angka rupiah yang dulu dicatat** (× 1000), tidak menghitung ulang
 *    dari Harga Modal saat ini. Dengan begitu kejadian yang dibatalkan keluar dari Laporan tanpa meninggalkan Rp1.
 * Bukti: tes acak di nilai-persediaan.test.ts (ribuan urutan masuk, jual, rusak, batal).
 */

/**
 * Rupiah bulat terdekat dari mili-rupiah, setengah ke atas. Satu-satunya cara membulatkan Nilai Persediaan, supaya angka
 * di semua halaman sama. Hitungan bilangan bulat (tanpa pecahan desimal komputer); nilai persediaan tidak pernah minus.
 */
export function toRupiah(mili: number): number {
  return Math.floor((mili + 500) / 1000);
}

/** Nilai (mili-rupiah) yang keluar bersama `qty` dari `stock`: sebanding jumlahnya; seluruh stok → seluruh nilai. */
export function valueOut(value: number, stock: number, qty: number): number {
  if (qty >= stock) return value;
  return Math.round((value * qty) / stock);
}

/** Akibat barang keluar (dijual, rusak, hilang, koreksi kurang): angka rupiahnya dan nilai sesudahnya. */
export interface OutResult {
  /** Rupiah bulat yang dicatat: HPP item, atau nilai kerugian di Penyesuaian Persediaan. */
  rupiah: number;
  /** Nilai Persediaan sesudahnya (mili-rupiah). */
  valueAfter: number;
}

/**
 * Barang keluar. HPP item yang disimpan saat transaksi (E.4) = `rupiah`. Contoh: 3 pcs senilai Rp10.000 dijual satu per
 * satu → 3.333, 3.334, 3.333 (jumlah tepat Rp10.000, bukan 3 × 3.333 = 9.999).
 * Pemanggil membaca `value` dan `stock` terbaru di dalam transaksi database yang sama dengan penyimpanannya.
 */
export function takeOut(value: number, stock: number, qty: number): OutResult {
  if (stock <= 0 || qty <= 0) return { rupiah: 0, valueAfter: value };
  const valueAfter = value - valueOut(value, stock, qty);
  return { rupiah: toRupiah(value) - toRupiah(valueAfter), valueAfter };
}

/**
 * Pembatalan barang keluar (Batalkan / Edit Transaksi): nilai kembali tepat sebesar angka rupiah yang tercatat, sehingga
 * nilai dibulatkan naik tepat sebesar itu (tanpa Rp1 tersisa).
 */
export function returnOut(value: number, rupiah: number): number {
  return value + rupiah * 1000;
}
