/**
 * Aturan harga jual vs harga beli/modal (keputusan pemilik 28/10/2026, K-04): bila harga beli lebih mahal
 * dari harga jual, kolom diberi error merah dan saat disimpan diminta konfirmasi; tetap boleh disimpan
 * (jual rugi yang disengaja). Berlaku untuk semua kasus serupa (spesifikasi C.5). Murni tanpa UI.
 */
import { formatRupiah } from './rupiah';

/** Harga beli/modal lebih mahal dari harga jual. Harga yang belum diisi (0) tidak dibandingkan. */
export function isBelowCost(sellPrice: number, costPrice: number): boolean {
  return sellPrice > 0 && costPrice > 0 && costPrice > sellPrice;
}

/**
 * Kapan pesan "dijual rugi" ditampilkan di kolom harga jual (C.5, pemilik 04/11/2026, Log Q-96). Selama harga jual masih
 * diketik (keypad kolom itu terbuka), pesan baru tampil bila jumlah digit harga jual sudah sama atau lebih banyak dari
 * harga pembandingnya; dengan digit yang lebih sedikit, angkanya hampir pasti belum selesai diketik (mis. "3" dari
 * 30.500), jadi user tidak dikejutkan pesan merah saat baru mulai mengisi. Begitu keypad ditutup, pesan selalu tampil.
 */
export function showBelowCost(sellPrice: number, costPrice: number, typing: boolean): boolean {
  if (!isBelowCost(sellPrice, costPrice)) return false;
  return !typing || digitsReached(sellPrice, costPrice);
}

/**
 * Aturan umum pesan perbandingan di kolom angka yang sedang diketik (Log Q-96, dipakai juga Uang Diterima Q-132): angka
 * yang diketik dianggap "sudah selesai" bila jumlah digitnya sudah sama atau lebih banyak dari angka pembandingnya.
 */
export function digitsReached(typed: number, reference: number): boolean {
  return String(typed).length >= String(Math.round(reference)).length;
}

/**
 * Pesan error di kolom harga beli (Tambah Produk), mis. "Harga beli Rp26.000/kg lebih mahal dari harga jual Rp20.000/kg.
 * Produk ini dijual rugi. Periksa lagi angkanya!" (C.5). Kalimat diawali angka di kolom yang sedang diisi. Kalimat kedua
 * tanpa angka selisih: kedua harga sudah tertulis di kalimat pertama, jadi pesan lebih pendek (pemilik 04/11/2026).
 */
export function belowCostMessage(sellPrice: number, costPrice: number, per = ''): string {
  return (
    `Harga beli ${formatRupiah(costPrice)}${per} lebih mahal dari harga jual ${formatRupiah(sellPrice)}${per}. ` +
    'Produk ini dijual rugi. Periksa lagi angkanya!'
  );
}

/**
 * Pesan error di kolom harga jual yang dibandingkan dengan Harga Modal (C.5): Edit Produk ("Harga jual …") dan harga
 * sendiri di Isi Jumlah T-03 ("Harga yang dimasukkan yaitu …"). Kalimat diawali angka yang dimasukkan user, supaya
 * langsung jelas angka mana yang bermasalah (pemilik 04/11/2026), mis. "Harga yang dimasukkan yaitu Rp2.300 lebih murah
 * dari harga modal Rp20.800. Produk ini dijual rugi. Periksa lagi angkanya!"
 */
export function sellBelowCostMessage(sellPrice: number, costPrice: number, per = '', subject = 'Harga jual'): string {
  return (
    `${subject} ${formatRupiah(sellPrice)}${per} lebih murah dari harga modal ${formatRupiah(costPrice)}${per}. ` +
    'Produk ini dijual rugi. Periksa lagi angkanya!'
  );
}

/**
 * Pesan error harga paket di bawah modal (C.5, kasus Pengaturan Harga; terlewat saat P-05 dibuat, ditemukan pemilik
 * 04/11/2026). Dibandingkan per paket utuh supaya mudah dicek: harga paket vs harga modal untuk ukuran paket itu, mis.
 * "Harga paket 5 pcs Rp20.000 lebih murah dari harga modalnya Rp100.000. Produk ini dijual rugi. Periksa lagi angkanya!"
 */
export function packageBelowCostMessage(sizeText: string, pkgPrice: number, cost: number): string {
  return `Harga paket ${sizeText} ${formatRupiah(pkgPrice)} lebih murah dari harga modalnya ${formatRupiah(cost)}. Produk ini dijual rugi. Periksa lagi angkanya!`;
}

/**
 * Harga baru yang berubah jauh dari harga lama (10 kali lipat atau lebih, naik maupun turun) hampir selalu salah ketik
 * angka nol (pengaman vital, pemilik setuju 05/11/2026, Log Q-101 e). Dipakai Edit Produk: dikonfirmasi dulu sebelum
 * disimpan, tetap boleh disimpan. null = perubahan wajar (atau salah satu harga belum diisi).
 */
/** Dua angka yang berbeda 10 kali lipat atau lebih: 'naik' / 'turun' dari `base`; null = wajar atau belum diisi. */
export function farApart(base: number, value: number): 'naik' | 'turun' | null {
  if (base <= 0 || value <= 0) return null;
  if (value >= base * 10) return 'naik';
  if (value * 10 <= base) return 'turun';
  return null;
}

/**
 * Barang Masuk: Harga Beli/Satuan jauh berbeda dari Harga Beli Terakhir (Log Q-101 e), mis. Total Biaya atau Jumlah
 * kelebihan/kurang angka nol. Harga per satuan sudah dibulatkan ke rupiah.
 */
export function extremeBuyPrice(lastPrice: number | null, unitPrice: number, per = ''): string | null {
  if (lastPrice === null || !farApart(lastPrice, unitPrice)) return null;
  return `Harga beli ${formatRupiah(unitPrice)}${per} jauh berbeda dari harga beli terakhir ${formatRupiah(lastPrice)}${per}. Mungkin ada angka nol yang kelebihan atau kurang di Jumlah atau Total Biaya.`;
}

/** Isi Jumlah: harga yang ditentukan sendiri jauh berbeda dari harga hitungan (Log Q-101 e). */
export function extremeCustomPrice(calcPrice: number, customPrice: number): string | null {
  if (!farApart(calcPrice, customPrice)) return null;
  return `Harga yang dimasukkan ${formatRupiah(customPrice)} jauh berbeda dari harga hitungan ${formatRupiah(calcPrice)}. Mungkin ada angka nol yang kelebihan atau kurang.`;
}

export function extremePriceChange(oldPrice: number, newPrice: number, per = ''): string | null {
  if (oldPrice <= 0 || newPrice <= 0) return null;
  if (newPrice >= oldPrice * 10) {
    return `Harga Jual baru ${formatRupiah(newPrice)}${per} jauh lebih mahal dari sebelumnya ${formatRupiah(oldPrice)}${per} (${Math.round(newPrice / oldPrice)} kali lipat). Mungkin ada angka nol yang kelebihan.`;
  }
  if (newPrice * 10 <= oldPrice) {
    return `Harga Jual baru ${formatRupiah(newPrice)}${per} jauh lebih murah dari sebelumnya ${formatRupiah(oldPrice)}${per}. Mungkin ada angka nol yang kurang.`;
  }
  return null;
}

