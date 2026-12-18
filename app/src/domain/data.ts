/**
 * Isi dua hasil baca data sama persis? Dipakai saat data halaman dibaca ulang (mis. setiap halaman tampil lagi): bila isinya
 * sama, data lama tetap dipakai supaya halaman tidak digambar ulang tanpa perlu (Log bagian 5, kinerja 31/10/2026).
 * Membandingkan lewat JSON: cukup cepat untuk ukuran data toko (ratusan baris) dan tidak perlu tahu bentuk datanya.
 */
export const sameData = (a: unknown, b: unknown): boolean => a === b || JSON.stringify(a) === JSON.stringify(b);
