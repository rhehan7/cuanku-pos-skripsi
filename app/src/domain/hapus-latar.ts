/**
 * Hapus latar foto produk (Log Q-274): kode hasil dari modul native `CuankuBackgroundRemoval` dan pesan untuk user.
 * Setiap kegagalan dijelaskan (aturan "jangan pernah diam"): apa yang terjadi + apa yang bisa dilakukan, dan foto asli
 * selalu tetap dipakai, jadi user tidak kehilangan fotonya.
 */

/** Kode kesalahan dari modul Kotlin (BackgroundRemovalException) + 'TIDAK_TERSEDIA' dari sisi JS. */
export type BackgroundRemovalErrorCode = 'TIDAK_TERSEDIA' | 'TIDAK_DIDUKUNG' | 'BELUM_SIAP' | 'TIDAK_ADA_BENDA' | 'GAGAL';

const MESSAGES: Record<BackgroundRemovalErrorCode, string> = {
  TIDAK_TERSEDIA: 'Hapus latar belum bisa dipakai di aplikasi versi ini. Foto asli tetap dipakai.',
  TIDAK_DIDUKUNG:
    'HP ini tidak punya layanan Google, jadi latar foto tidak bisa dihapus otomatis. Foto asli tetap dipakai. Supaya latarnya putih, foto produk di depan kertas atau dinding putih.',
  BELUM_SIAP: 'Alat hapus latar sedang diunduh (sekali saja, perlu internet). Coba lagi sebentar lagi. Foto asli tetap dipakai.',
  TIDAK_ADA_BENDA: 'Produk di foto tidak dikenali, jadi latarnya tidak dihapus. Foto asli tetap dipakai. Coba foto produk lebih dekat dan di tempat terang.',
  GAGAL: 'Latar foto gagal dihapus. Foto asli tetap dipakai. Coba lagi.',
};

/** Kode kesalahan dari error yang dilempar modul native; kode yang tidak dikenal dianggap GAGAL. */
export function backgroundRemovalErrorCode(error: unknown): BackgroundRemovalErrorCode {
  const code = typeof error === 'object' && error !== null && 'code' in error ? String((error as { code: unknown }).code) : '';
  return code in MESSAGES ? (code as BackgroundRemovalErrorCode) : 'GAGAL';
}

/** Pesan untuk user dari kode kesalahan. */
export function backgroundRemovalMessage(code: BackgroundRemovalErrorCode): string {
  return MESSAGES[code];
}
