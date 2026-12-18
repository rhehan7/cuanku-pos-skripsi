/**
 * Tambah Produk (Fitur 1 §1.4): aturan isian dan nilai awal persediaan (E.1). Murni tanpa UI dan database.
 * Stok pcs = jumlah bulat, stok berat = gram; harga = Rupiah bulat per pcs / per kg; nilai persediaan dalam mili-rupiah.
 */
import { validatePackages, type PricePackage } from './harga-paket';
import type { ProductUnit } from './produk';

/** Nama ditampilkan apa adanya, tetapi spasi berlebih dirapikan. */
export const cleanName = (text: string) => text.trim().replace(/\s+/g, ' ');

/** Kunci keunikan nama (produk, kategori): tanpa membedakan huruf besar/kecil dan spasi berlebih (§1.4). */
export const nameKey = (text: string) => cleanName(text).toLowerCase();

/**
 * Karakter yang boleh dipakai di nama (Log Q-57, pemilik 31/10/2026): huruf Latin A–Z, angka, spasi, dan tanda baca
 * umum . , - / & ( ) ' " % + : #. Nama produk/kategori nanti dicetak di nota printer thermal 58 mm, yang umumnya hanya
 * bisa mencetak karakter itu; emoji dan simbol lain akan tercetak rusak atau kosong.
 */
const PRINTABLE = /^[A-Za-z0-9 .,\-/&()'"%+:#]$/;

/** Karakter di nama yang tidak bisa dicetak di nota (masing-masing sekali, urut kemunculan); kosong = boleh. */
export function unprintableChars(text: string): string[] {
  // [...s] memecah per karakter Unicode, jadi emoji dihitung satu karakter (bukan dua potongan)
  return [...new Set([...cleanName(text)].filter((char) => !PRINTABLE.test(char)))];
}

/** Pesan untuk karakter yang tidak bisa dicetak, menyebut karakternya supaya user tahu yang harus dihapus. */
export const unprintableMessage = (chars: string[]) => `Karakter ${chars.map((char) => `“${char}”`).join(' ')} tidak bisa dicetak di nota. Hapus karakter itu.`;

/** Pesan bila nama berisi karakter yang tidak bisa dicetak di nota; null = boleh. */
export function nameCharError(name: string): string | null {
  const bad = unprintableChars(name);
  return bad.length ? unprintableMessage(bad) : null;
}

/**
 * Dua barcode sama? UPC-A (12 angka, umum di produk impor) bisa terbaca sebagai EAN-13 dengan tambahan "0" di depan, dan
 * sebaliknya; keduanya barcode yang sama. Selain itu harus persis sama.
 */
export function sameBarcode(a: string, b: string): boolean {
  if (a === b) return true;
  const [long, short] = a.length > b.length ? [a, b] : [b, a];
  return long.length === 13 && short.length === 12 && long === `0${short}`;
}

/**
 * Nama produk lain yang memakai barcode ini (juga bila ditulis versi 12/13 angkanya), atau undefined. Dulu hanya dicek persis
 * sama, sehingga "012345678905" dan "12345678905" bisa dipakai dua produk dan scan selalu menemukan produk yang pertama
 * (audit menyeluruh 10/12/2026).
 */
export function barcodeOwner(taken: TakenValues, barcode: string): string | undefined {
  if (!barcode) return undefined;
  const exact = taken.barcodes.get(barcode);
  if (exact !== undefined) return exact;
  for (const [code, owner] of taken.barcodes) if (sameBarcode(code, barcode)) return owner;
  return undefined;
}

/** Barcode hanya angka (EAN/UPC di kemasan); null = boleh (termasuk kosong, karena opsional). */
export const barcodeError = (barcode: string): string | null =>
  barcode && !/^[0-9]+$/.test(barcode) ? 'Barcode hanya berisi angka. Hapus huruf atau simbolnya.' : null;

export interface NewProductDraft {
  name: string;
  categoryId: string | null;
  unit: ProductUnit;
  /** Harga Jual per pcs / per kg (Rupiah). */
  price: number;
  /** Stok Saat Ini: pcs, atau gram. */
  stock: number;
  /** null = belum diisi (wajib, boleh 0). */
  minStock: number | null;
  /** Harga Beli Stok Saat Ini per pcs / per kg; wajib bila Stok Saat Ini > 0. */
  cost: number;
  barcode: string;
  /** Harga paket (Pengaturan Harga P-05), tersimpan bersama produk. Kosong / tidak ada = tanpa harga paket. */
  packages?: PricePackage[];
}

/** Nama dan barcode yang sudah dipakai produk lain (yang belum diarsip). */
export interface TakenValues {
  nameKeys: ReadonlySet<string>;
  /** barcode → nama produk pemiliknya. */
  barcodes: ReadonlyMap<string, string>;
}

/** Alasan kolom Harga Beli Stok Saat Ini terkunci (Log Q-55; kalimat dari pemilik 31/10/2026): harga beli hanya dipakai bila ada stok. */
export const COST_LOCKED_MESSAGE = 'Isi Stok Saat Ini dulu untuk bisa mengisi Harga beli.';

export type DraftField = 'name' | 'category' | 'price' | 'minStock' | 'cost' | 'barcode' | 'packages';
export type DraftErrors = Partial<Record<DraftField, string>>;

/** Pesan per kolom yang belum benar ("jangan pernah diam": selalu menyebut apa yang harus dilakukan). */
export function validateNewProduct(draft: NewProductDraft, taken: TakenValues): DraftErrors {
  const errors: DraftErrors = {};
  const name = cleanName(draft.name);
  const badChars = nameCharError(name);
  if (!name) errors.name = 'Isi nama produk.';
  else if (badChars) errors.name = badChars;
  else if (taken.nameKeys.has(nameKey(name))) errors.name = 'Nama ini sudah dipakai produk lain. Pakai nama lain.';
  if (!draft.categoryId) errors.category = 'Pilih kategori produk.';
  if (draft.price <= 0) errors.price = `Isi harga jual per ${draft.unit}.`;
  if (draft.minStock === null) errors.minStock = 'Isi stok minimum (boleh 0). Dipakai untuk pengingat Stok Menipis.';
  if (draft.stock > 0 && draft.cost <= 0) errors.cost = `Isi harga beli per ${draft.unit}, karena Stok Saat Ini lebih dari 0.`;
  const barcode = draft.barcode.trim();
  const owner = barcodeOwner(taken, barcode);
  const barcodeBad = barcodeError(barcode);
  if (barcodeBad) errors.barcode = barcodeBad;
  else if (owner) errors.barcode = `Barcode ini sudah dipakai produk ${owner}.`;
  // Harga paket sudah diperiksa di P-05; diperiksa ulang di sini supaya data yang tidak lengkap tidak pernah tersimpan
  if (validatePackages(draft.unit, draft.packages ?? []).some((packageError) => packageError.size || packageError.price)) errors.packages = 'Ada harga paket yang belum benar. Tekan Atur harga paket untuk memperbaikinya.';
  return errors;
}

/**
 * Pengecekan langsung saat mengetik (pemilik 31/10/2026, Log Q-59): hanya kesalahan yang sudah pasti salah begitu
 * diketik, yaitu karakter nama yang tidak bisa dicetak dan barcode yang berisi selain angka. Kolom wajib yang masih
 * kosong dan nama ganda tetap baru ditandai setelah [Simpan], supaya user tidak disambut tulisan merah saat belum selesai.
 */
export function liveDraftErrors(draft: Pick<NewProductDraft, 'name' | 'barcode'>): DraftErrors {
  const errors: DraftErrors = {};
  const name = nameCharError(draft.name);
  if (name) errors.name = name;
  const barcode = barcodeError(draft.barcode.trim());
  if (barcode) errors.barcode = barcode;
  return errors;
}

/**
 * Nilai awal saat disimpan (§1.4 Dampak saat disimpan, E.1): Stok = Stok Saat Ini; Nilai Persediaan = Stok Saat Ini ×
 * Harga Beli Stok Saat Ini; Harga Beli Terakhir = Harga Beli Stok Saat Ini (kosong bila Stok Saat Ini 0). Produk berat: harga
 * per kg dan stok gram → nilai (mili-rupiah) = gram × harga per kg.
 */
export function initialStockValues(unit: ProductUnit, stock: number, cost: number): { stockQty: number; inventoryValue: number; lastPurchasePrice: number | null } {
  if (stock <= 0) return { stockQty: 0, inventoryValue: 0, lastPurchasePrice: null };
  return { stockQty: stock, inventoryValue: unit === 'kg' ? stock * cost : stock * cost * 1000, lastPurchasePrice: cost };
}

/**
 * Kategori baru. null = boleh disimpan. `where`: dari bottom sheet Pilih kategori (nama yang sudah ada tinggal dipilih
 * dari daftar) atau dari Kelola Kategori P-12 (daftarnya sudah terlihat di halaman itu).
 */
export function newCategoryError(name: string, existingKeys: ReadonlySet<string>, where: 'pilih' | 'kelola' = 'pilih'): string | null {
  if (!cleanName(name)) return 'Isi nama kategori.';
  const badChars = nameCharError(name);
  if (badChars) return badChars;
  if (existingKeys.has(nameKey(name))) return where === 'pilih' ? 'Kategori ini sudah ada. Pilih dari daftar.' : 'Kategori ini sudah ada di daftar.';
  return null;
}

/** Kategori bawaan toko baru (Log Q-36, disetujui pemilik): bisa ditambah sendiri lewat Tambah kategori baru. */
export const DEFAULT_CATEGORIES = ['Sembako', 'Minuman', 'Makanan Ringan', 'Rokok', 'Kebutuhan Rumah'];

/** Nama yang belum dipakai produk lain: nama itu sendiri, atau ditambah "(2)", "(3)", … bila sudah dipakai. */
export function freeProductName(name: string, takenKeys: ReadonlySet<string>): string {
  if (!takenKeys.has(nameKey(name))) return name;
  let number = 2;
  while (takenKeys.has(nameKey(`${name} (${number})`))) number++;
  return `${name} (${number})`;
}
