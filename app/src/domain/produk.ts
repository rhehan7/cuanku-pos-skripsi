/**
 * Daftar produk Kelola Produk & Stok (Fitur 1 §1.1–1.2): status stok, teks stok dan harga, pencarian, urutan.
 * Murni tanpa UI. Stok pcs = jumlah bulat; stok berat = gram (bilangan bulat); harga = Rupiah bulat per pcs / per kg.
 */
import { formatAngka, formatBerat } from './jumlah';
import { formatRupiah } from './rupiah';

export type ProductUnit = 'pcs' | 'kg';
export type StockStatus = 'available' | 'low' | 'out';

export interface Product {
  id: string;
  name: string;
  category: string;
  unit: ProductUnit;
  /** Harga jual dasar per pcs / per kg (Rupiah). */
  price: number;
  /** Stok saat ini: pcs, atau gram untuk produk berat. */
  stock: number;
  /** Stok minimum, satuan sama dengan `stock`. */
  minStock: number;
  barcode?: string;
  /** Foto produk (alamat file di HP / data URI di pratinjau web), bila sudah diisi (Log Q-104). */
  photo?: string;
}

/** Status dihitung dari stok dan stok minimum (§1.1): Habis = 0; Menipis = 0 < stok ≤ minimum; selebihnya Tersedia. */
export function stockStatus(product: Pick<Product, 'stock' | 'minStock'>): StockStatus {
  if (product.stock <= 0) return 'out';
  return product.stock <= product.minStock ? 'low' : 'available';
}

/** "25 pcs" / "4¼ kg" / "4 kg 200 gram" (format stok berat C.4, pemilik 03/11/2026). */
export function formatStock(product: Pick<Product, 'unit' | 'stock'>): string {
  return product.unit === 'kg' ? formatBerat(product.stock) : `${formatAngka(product.stock)} pcs`;
}

/** Harga dengan satuannya: "Rp2.000/pcs", "Rp17.000/kg". */
export function formatPrice(product: Pick<Product, 'unit' | 'price'>): string {
  return `${formatRupiah(product.price)}/${product.unit}`;
}

/** Huruf kecil tanpa tanda aksen, untuk mencocokkan ketikan. */
/**
 * Huruf kecil tanpa tanda aksen, untuk mencari dan mengurutkan. Hasilnya disimpan per teks: nama produk/kategori yang sama
 * dinormalkan sekali saja, bukan ulang di setiap ketikan pencarian (500 produk × setiap huruf, Log Q-439). Batas ukuran
 * supaya memori tidak terus bertambah.
 */
const normCache = new Map<string, string>();
const NORM_CACHE_LIMIT = 5000;
const norm = (text: string) => {
  let key = normCache.get(text);
  if (key === undefined) {
    key = text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    if (normCache.size >= NORM_CACHE_LIMIT) normCache.clear();
    normCache.set(text, key);
  }
  return key;
};

/**
 * Pencarian (§1.1): mencocokkan nama produk dan barcode, tidak peka huruf besar/kecil. Setiap kata ketikan harus
 * ada di nama, atau seluruh ketikan ada di barcode. Ketikan kosong → semua produk.
 */
export function searchProducts<T extends Pick<Product, 'name' | 'barcode'>>(products: T[], query: string): T[] {
  const normalizedQuery = norm(query.trim());
  if (!normalizedQuery) return products;
  const words = normalizedQuery.split(/\s+/);
  return products.filter((product) => words.every((word) => norm(product.name).includes(word)) || (!!product.barcode && product.barcode.includes(normalizedQuery.replace(/\s+/g, ''))));
}

/**
 * Pencarian produk di Catat Transaksi dan Kelola Produk & Stok (pemilik 21/11/2026, Log Q-355): seperti `searchProducts`,
 * ditambah nama kategori, supaya "lihat per kategori" cukup lewat kolom cari tanpa tombol filter (mis. "rokok" → semua
 * produk berkategori Rokok walau namanya tanpa kata "rokok"). Setiap kata ketikan boleh cocok dengan nama ATAU kategori.
 * Urutan: yang cocok nama/barcode dulu (hasil pencarian lama tidak bergeser), lalu yang baru cocok karena kategorinya;
 * di dalam tiap kelompok urutan masukan dipertahankan.
 */
export function searchProductsOrCategory<T extends Pick<Product, 'name' | 'barcode' | 'category'>>(products: T[], query: string): T[] {
  const normalizedQuery = norm(query.trim());
  if (!normalizedQuery) return products;
  const byName = searchProducts(products, query);
  const found = new Set(byName);
  const words = normalizedQuery.split(/\s+/);
  const byCategory = products.filter((product) => !found.has(product) && words.every((word) => norm(product.name).includes(word) || norm(product.category).includes(word)));
  return [...byName, ...byCategory];
}

/**
 * Pembanding nama untuk semua urutan alfabetis (produk, pelanggan, produk terjual): huruf kecil, tanpa tanda aksen, tanpa
 * Intl (tidak lengkap di semua HP Android). Juga jauh lebih cepat: `localeCompare(…, 'id')` di HP membangun ulang aturan
 * urutan bahasa setiap kali dipanggil; dengan data banyak (200 pelanggan, 500 produk) pengurutan Loyalitas memakan ±1–3
 * detik (diukur 01/12/2026, Log Q-439). `nameKeys` menyimpan kunci tiap nama selama satu pengurutan.
 */
export function nameComparer(): (a: string, b: string) => number {
  const nameKeys = new Map<string, string>();
  const keyOf = (name: string) => {
    let key = nameKeys.get(name);
    if (key === undefined) {
      key = norm(name);
      nameKeys.set(name, key);
    }
    return key;
  };
  return (a, b) => {
    const keyA = keyOf(a);
    const keyB = keyOf(b);
    return keyA < keyB ? -1 : keyA > keyB ? 1 : 0;
  };
}

/** Urutan Semua Produk (§1.1): alfabetis berdasarkan nama (tanpa Intl, yang tidak lengkap di semua HP Android). */
export function sortByName<T extends Pick<Product, 'name'>>(products: T[]): T[] {
  const compareNames = nameComparer();
  return [...products].sort((a, b) => compareNames(a.name, b.name));
}

/**
 * Peringatan stok di Dashboard, dipisah (pemilik 19/11/2026, Log Q-302): `out` = produk Habis (stok 0 atau kurang), `low` =
 * produk Menipis saja (masih ada, tetapi di bawah/sama dengan stok minimum). Keduanya ada di tab Stok Menipis.
 */
export function stockAlertCounts(products: Pick<Product, 'stock' | 'minStock'>[]): { out: number; low: number } {
  let out = 0;
  let low = 0;
  for (const product of products) {
    const status = stockStatus(product);
    if (status === 'out') out++;
    else if (status === 'low') low++;
  }
  return { out, low };
}

/**
 * Isi tab Stok Menipis (§1.3) dengan urutannya (§1.1 Urutan card): produk Habis di atas (urut nama), lalu Menipis
 * dari rasio stok / stok minimum terkecil (yang paling mendesak dulu; rasio sama → urut nama).
 */
export function lowStockProducts<T extends Product>(products: T[]): T[] {
  const out = sortByName(products.filter((product) => stockStatus(product) === 'out'));
  const low = sortByName(products.filter((product) => stockStatus(product) === 'low'));
  // sort stabil: urut nama dari sortByName tetap untuk rasio yang sama
  low.sort((a, b) => a.stock / a.minStock - b.stock / b.minStock);
  return [...out, ...low];
}

/**
 * Target otomatis saat masuk Rencana Belanja = Minimum Disarankan (§4.2, pemilik 12/11/2026, Log Q-206 A): isi sampai
 * 2 × stok minimum, yaitu 2 × minimum − stok saat ini. Rumus lama "minimum − stok" membuat stok tepat = minimum
 * setelah dibeli, sehingga produk langsung masuk Stok Menipis lagi (Stok Menipis = stok ≤ minimum).
 * Produk berat dibulatkan ke atas per ¼ kg (250 gram) supaya mudah dibeli; minimal 1 satuan (1 pcs / 1 kg).
 * Tetap bisa diubah user di Tambah/Edit Rencana.
 */
export function suggestedTarget(product: Pick<Product, 'unit' | 'stock' | 'minStock'>): number {
  const need = 2 * product.minStock - product.stock;
  if (product.unit === 'kg') return Math.max(1000, Math.ceil(need / 250) * 250);
  return Math.max(1, Math.ceil(need));
}

export type SelectAllState = 'none' | 'some' | 'all';

/** Keadaan centang [Pilih Semua]: dari produk yang bisa dipilih di daftar yang sedang tampil (ikut pencarian). */
export function selectAllState(selectable: string[], checked: ReadonlySet<string>): SelectAllState {
  const checkedCount = selectable.filter((id) => checked.has(id)).length;
  return checkedCount === 0 ? 'none' : checkedCount === selectable.length ? 'all' : 'some';
}
