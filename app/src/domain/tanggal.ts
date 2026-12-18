/** Format tanggal Indonesia tanpa bergantung pada Intl (tidak lengkap di semua HP Android). */

const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

/** Angka dua digit untuk jam, menit, tanggal: 9 → "09". Satu fungsi untuk seluruh aplikasi (audit kode 01/12/2026). */
export const twoDigits = (value: number) => String(value).padStart(2, '0');

/** "Rabu, 28 Oktober 2026": nama hari dan bulan lengkap, lebih mudah dibaca user awam daripada singkatan. */
export function formatTanggalPanjang(date: Date): string {
  return `${HARI[date.getDay()]}, ${date.getDate()} ${BULAN[date.getMonth()]} ${date.getFullYear()}`;
}

/** "28/10/2026 10:15" (baris informasi, mis. pengaturan fitur terakhir diperbarui). */
export function formatTanggalJam(date: Date): string {
  return `${twoDigits(date.getDate())}/${twoDigits(date.getMonth() + 1)}/${date.getFullYear()} ${twoDigits(date.getHours())}:${twoDigits(date.getMinutes())}`;
}
