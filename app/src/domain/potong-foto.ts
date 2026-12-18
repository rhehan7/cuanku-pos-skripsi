/**
 * Hitungan layar potong foto produk sendiri (pemilik 27/11/2026, Log Q-385): foto digeser / diperbesar di bawah kotak persegi
 * yang tetap; yang terlihat di kotak = yang disimpan. Murni tanpa UI, satuan: titik layar untuk tampilan, piksel untuk foto.
 *
 * Perbesaran terkecil = foto terlihat utuh di kotak (temuan pemilik 27/11/2026, Log Q-387: foto tegak dari kamera dulu selalu
 * terpotong atas-bawah karena paling kecil "menutupi kotak", sehingga botol yang tinggi tidak bisa masuk utuh). Sisi kotak yang
 * tidak tertutup foto = latar putih kartu produk, dan bagian itu tidak ikut disimpan (foto boleh tidak persegi: kartu produk
 * menampilkan foto utuh).
 */

export interface ImageSize {
  width: number;
  height: number;
}

/** Keadaan tampilan: perbesaran (1 = foto pas menutupi kotak) dan letak sudut kiri atas foto terhadap kotak. */
export interface CropView {
  zoom: number;
  x: number;
  y: number;
}

/** Batas perbesaran terbesar (terhadap "menutupi kotak"): cukup untuk produk kecil di foto besar. */
export const MAX_ZOOM = 4;
/** Satu ketukan [Perbesar] / [Perkecil]. */
export const ZOOM_STEP = 1.25;

/** Skala supaya foto menutupi kotak `box` penuh (sisi terpendek foto = sisi kotak). */
export const coverScale = (image: ImageSize, box: number) => Math.max(box / image.width, box / image.height);

/** Perbesaran terkecil: seluruh foto terlihat di kotak (sisi terpanjang foto = sisi kotak). Foto persegi = 1. */
export const minZoom = (image: ImageSize) => Math.min(image.width, image.height) / Math.max(image.width, image.height);

/** Ukuran foto di layar pada perbesaran `zoom`. */
export function displayedSize(image: ImageSize, box: number, zoom: number): ImageSize {
  const scale = coverScale(image, box) * zoom;
  return { width: image.width * scale, height: image.height * scale };
}

/**
 * Letak dibatasi: sisi foto yang lebih besar dari kotak tidak boleh menyisakan celah (foto tetap menutupi sisi itu); sisi yang
 * lebih kecil dari kotak diletakkan di tengah (foto tidak bisa "lari" keluar kotak).
 */
export function clampView(view: CropView, image: ImageSize, box: number): CropView {
  const zoom = Math.min(MAX_ZOOM, Math.max(minZoom(image), view.zoom));
  const size = displayedSize(image, box, zoom);
  // Selisih pecahan sangat kecil (mis. 300,00000000000006) dianggap sama dengan kotak
  const place = (value: number, length: number) => (length <= box + 0.01 ? (box - length) / 2 : Math.min(0, Math.max(box - length, value)));
  return { zoom, x: place(view.x, size.width), y: place(view.y, size.height) };
}

/** Tampilan awal: seluruh foto terlihat, di tengah kotak (tidak ada bagian foto yang terpotong sebelum user mengaturnya). */
export function centeredView(image: ImageSize, box: number): CropView {
  return clampView({ zoom: minZoom(image), x: 0, y: 0 }, image, box);
}

/**
 * Perbesaran baru dengan titik tengah kotak tetap di tempat (yang sedang dilihat tidak "lari"): titik foto di tengah kotak
 * dihitung sebagai bagian dari ukuran foto, lalu diletakkan lagi di tengah setelah ukurannya berubah.
 */
export function zoomAtCenter(view: CropView, nextZoom: number, image: ImageSize, box: number): CropView {
  const before = displayedSize(image, box, view.zoom);
  const centerX = (box / 2 - view.x) / before.width;
  const centerY = (box / 2 - view.y) / before.height;
  const zoom = Math.min(MAX_ZOOM, Math.max(minZoom(image), nextZoom));
  const after = displayedSize(image, box, zoom);
  return clampView({ zoom, x: box / 2 - centerX * after.width, y: box / 2 - centerY * after.height }, image, box);
}

/**
 * Bagian foto (piksel asli, bilangan bulat, di dalam foto) yang terlihat di kotak = yang disimpan. Bila foto lebih kecil dari
 * kotak di satu sisi, sisi itu disimpan utuh (hasilnya tidak persegi).
 */
export function cropRect(view: CropView, image: ImageSize, box: number): { originX: number; originY: number; width: number; height: number } {
  const scale = coverScale(image, box) * view.zoom;
  const left = Math.max(0, Math.round(-view.x / scale));
  const top = Math.max(0, Math.round(-view.y / scale));
  const right = Math.min(image.width, Math.round((box - view.x) / scale));
  const bottom = Math.min(image.height, Math.round((box - view.y) / scale));
  return { originX: left, originY: top, width: Math.max(1, right - left), height: Math.max(1, bottom - top) };
}
