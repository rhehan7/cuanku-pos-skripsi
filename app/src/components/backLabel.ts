/**
 * Nama tombol Kembali di header saat disebut dalam pesan ("tekan …"). Klasik: tombolnya bertuliskan "Kembali"; Modern: hanya
 * ikon ←, jadi disebut "← (kembali)" supaya user tahu tombol mana yang dimaksud (pemilik 04/11/2026). Disambung spasi
 * tak-terputus supaya tidak terpatah di dua baris.
 */
export const backLabel = (klasik: boolean) => (klasik ? '← Kembali' : '← (kembali)');
