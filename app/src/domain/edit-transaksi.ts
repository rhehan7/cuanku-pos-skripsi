/**
 * T-14 Edit Transaksi (Fitur 2 §2.10, Log Q-174). Murni tanpa UI dan database: dari transaksi tersimpan + draf edit
 * (bentuknya sama dengan draf keranjang) disusun angka baru, perubahan stok/HPP, pembayaran, dan daftar perubahan untuk
 * dialog konfirmasi. Lapisan database memanggilnya di dalam satu transaksi database (atomic) dengan stok terbaru.
 *
 * Aturan (§2.10, pemilik 09/11/2026):
 * - Item yang tidak diubah (jumlah, cara hitung, harga sendiri sama) tetap memakai angka aslinya: harga, harga normal,
 *   diskon item, HPP. Tidak ada gerakan stok.
 * - Item yang diubah atau baru dihitung dengan harga produk saat ini, memakai pembulatan transaksi itu (snapshot), jadi
 *   Subtotal/Total tetap satu aturan.
 * - HPP: unit yang sudah tercatat tetap memakai HPP aslinya; unit tambahan memakai Harga Modal saat edit (`takeOut`);
 *   unit yang dikembalikan masuk persediaan sebesar bagian HPP aslinya. Dengan begitu angka rupiah tetap "bersambung"
 *   tanpa selisih Rp1 (aturan Log Q-92), dan mengganti pelanggan saja tidak mengubah HPP/keuntungan transaksi lama.
 *   (Q-92 b dulu menulis "kembalikan semua item lama lalu hitung ulang"; diganti mengikuti §2.10, Log Q-174.)
 * - Tanggal, nomor, dan cara bayar tidak berubah. Tunai: Bayar tetap, Kembalian = Bayar − Total baru (Total baru > Bayar
 *   → Bayar = Total baru, Kembalian 0). QRIS: Biaya MDR dari Total baru. Hutang: sisa = Total baru − pembayaran sah;
 *   lebih kecil dari yang sudah dibayar → Lunas dan kelebihannya dikembalikan.
 */
import { itemPrice, transactionTotals, type ItemPrice } from './harga-item';
import type { CalcMode, PricePackage, PriceSettings } from './harga-paket';
import { formatQty, type CartDraft, type CartItem } from './keranjang';
import { returnOut, takeOut } from './nilai-persediaan';
import { mdrFee } from './pembayaran';
import type { ProductUnit } from './produk';
import { formatRupiah } from './rupiah';
import type { StockValue } from './stok-transaksi';
import type { TransactionItemRecord, TransactionRecord } from './transaksi';

/** Transaksi tersimpan yang diedit (bagian yang dibutuhkan). */
export interface EditOriginal {
  paymentMethod: 'TUNAI' | 'QRIS' | 'HUTANG';
  customerId: string | null;
  extraDiscount: number;
  roundingMode: PriceSettings['rounding'];
  roundingDirection: PriceSettings['direction'];
  total: number;
  cashReceived: number | null;
  paymentStatus: 'LUNAS' | 'BELUM_LUNAS';
  paidOffAt: Date | null;
  items: readonly TransactionItemRecord[];
  /** Σ DP + cicilan yang sah (transaksi Hutang). */
  paid: number;
}

/** Produk saat edit: harga & harga paket terbaru (untuk item yang diubah/baru) dan persediaannya. */
export interface EditProduct {
  id: string;
  name: string;
  unit: ProductUnit;
  price: number;
  pkgs: readonly PricePackage[];
  stock: StockValue;
}

/** Draf awal dari transaksi tersimpan: item dalam urutan aslinya, harga sendiri = harga akhir tersimpan. */
export function draftFromTransaction(tx: Pick<EditOriginal, 'items' | 'customerId' | 'extraDiscount'>, now: Date): CartDraft {
  return {
    items: tx.items.map((item) => ({ productId: item.productId, qty: item.qty, mode: item.calcMethod, ...(item.isCustomPrice ? { customPrice: item.finalPrice } : {}) })),
    ...(tx.extraDiscount ? { extraDiscount: tx.extraDiscount } : {}),
    ...(tx.customerId ? { customerId: tx.customerId } : {}),
    updatedAt: now.toISOString(),
  };
}

/** Item draf sama dengan item tersimpan (tidak diubah sama sekali)? */
export function sameAsOriginal(item: CartItem, orig: TransactionItemRecord): boolean {
  return item.qty === orig.qty && item.mode === orig.calcMethod && item.customPrice === (orig.isCustomPrice ? orig.finalPrice : undefined);
}

/** Tanda kecil di baris Edit Transaksi (Log Q-174): barang baru, barang yang diubah, atau tanpa tanda. */
export function lineTag(item: CartItem, orig: TransactionItemRecord | undefined): 'Baru' | 'Diubah' | null {
  if (!orig) return 'Baru';
  return sameAsOriginal(item, orig) ? null : 'Diubah';
}

/** Harga item tersimpan dalam bentuk hitungan harga (angka aslinya, tidak dihitung ulang). */
const storedPrice = (transactionItemRecord: TransactionItemRecord): ItemPrice => ({ calc: transactionItemRecord.calcPrice, final: transactionItemRecord.finalPrice, discount: transactionItemRecord.itemDiscount, normal: transactionItemRecord.normalPrice, saving: 0, rounding: transactionItemRecord.roundingDiff });

export interface EditMoney {
  /** Tunai: Bayar & Kembalian baru. Lainnya null. */
  cashReceived: number | null;
  changeAmount: number | null;
  mdrFee: number;
  paymentStatus: 'LUNAS' | 'BELUM_LUNAS';
  paidOffAt: Date | null;
}

export type ComposedEdit =
  | { ok: true; record: TransactionRecord; stockAfter: Map<string, StockValue>; money: EditMoney; prices: ItemPrice[] }
  /** Transaksi harus berisi minimal satu barang (membatalkan seluruhnya lewat Batalkan Transaksi). */
  | { ok: false; reason: 'empty' }
  /** Hutang wajib punya pelanggan (§2.4). */
  | { ok: false; reason: 'customer' }
  /** Produk item yang diubah/baru sudah dihapus dari Kelola Produk & Stok. */
  | { ok: false; reason: 'missing'; productId: string }
  /** Tambahan jumlah melebihi stok saat ini (§2.10: aturan sama dengan Isi Jumlah). */
  | { ok: false; reason: 'stock'; productId: string };

/**
 * Susun transaksi hasil edit. `find`: produk aktif terbaru (null = sudah dihapus); `stock`: persediaan terbaru semua
 * produk yang terlibat (item lama dan baru). Item draf yang produknya sudah dihapus hanya boleh bila tidak diubah.
 */
export function composeEdit(args: { original: EditOriginal; cart: CartDraft; find: (productId: string) => EditProduct | null; stock: ReadonlyMap<string, StockValue>; mdrPercent: number; now: Date }): ComposedEdit {
  const { original, cart, find, mdrPercent, now } = args;
  if (!cart.items.length) return { ok: false, reason: 'empty' };
  if (original.paymentMethod === 'HUTANG' && !cart.customerId) return { ok: false, reason: 'customer' };
  const settings: PriceSettings = { rounding: original.roundingMode, direction: original.roundingDirection, defaultMode: 'sisa' };
  const byProduct = new Map(original.items.map((item) => [item.productId, item]));
  const states = new Map(args.stock);
  const at = (id: string) => states.get(id) ?? { stock: 0, value: 0 };

  const items: TransactionItemRecord[] = [];
  const prices: ItemPrice[] = [];
  for (const item of cart.items) {
    const orig = byProduct.get(item.productId);
    if (orig && sameAsOriginal(item, orig)) {
      items.push({ ...orig });
      prices.push(storedPrice(orig));
      continue;
    }
    const product = find(item.productId);
    if (!product) return { ok: false, reason: 'missing', productId: item.productId };
    const price = itemPrice(item, product.unit, product.price, product.pkgs, settings);
    const stockState = at(product.id);
    let hpp: number;
    if (!orig || item.qty > orig.qty) {
      // Unit tambahan (atau item baru): keluar dari persediaan dengan Harga Modal saat ini
      const extra = item.qty - (orig?.qty ?? 0);
      if (extra > stockState.stock) return { ok: false, reason: 'stock', productId: product.id };
      const out = takeOut(stockState.value, stockState.stock, extra);
      states.set(product.id, { stock: stockState.stock - extra, value: out.valueAfter });
      hpp = (orig?.hpp ?? 0) + out.rupiah;
    } else if (item.qty < orig.qty) {
      // Unit dikembalikan: bagian HPP aslinya yang sebanding (dibulatkan) kembali ke persediaan; sisanya tetap di item
      const kept = Math.round((orig.hpp * item.qty) / orig.qty);
      states.set(product.id, { stock: stockState.stock + (orig.qty - item.qty), value: returnOut(stockState.value, orig.hpp - kept) });
      hpp = kept;
    } else {
      // Jumlah sama, hanya cara hitung / harga sendiri yang berubah: stok dan HPP tetap
      hpp = orig.hpp;
    }
    items.push({
      productId: product.id,
      productName: product.name,
      unit: product.unit,
      qty: item.qty,
      calcMethod: item.mode as CalcMode,
      isCustomPrice: item.customPrice !== undefined,
      normalPrice: price.normal,
      calcPrice: price.calc,
      finalPrice: price.final,
      itemDiscount: price.discount,
      roundingDiff: price.rounding,
      hpp,
    });
    prices.push(price);
  }
  // Item lama yang dihapus dari transaksi: seluruh unit kembali sebesar HPP tercatatnya (sama dengan Batalkan)
  const kept = new Set(cart.items.map((i) => i.productId));
  for (const orig of original.items) {
    if (kept.has(orig.productId)) continue;
    const stockState = at(orig.productId);
    states.set(orig.productId, { stock: stockState.stock + orig.qty, value: returnOut(stockState.value, orig.hpp) });
  }

  const totals = transactionTotals(prices, cart.extraDiscount ?? 0, settings);
  const totalHpp = items.reduce((sum, item) => sum + item.hpp, 0);
  const record: TransactionRecord = {
    items,
    roundingMode: settings.rounding,
    roundingDirection: settings.direction,
    subtotal: totals.subtotal,
    extraDiscount: totals.extraDiscount,
    totalRounding: totals.totalRounding,
    total: totals.total,
    discount: totals.itemDiscount + totals.extraDiscount,
    totalHpp,
    profit: totals.sales - totalHpp,
  };
  // Hanya produk yang benar-benar bergerak yang ditulis ulang
  const stockAfter = new Map([...states].filter(([id, state]) => {
    const before = args.stock.get(id);
    return !before || before.stock !== state.stock || before.value !== state.value;
  }));
  return { ok: true, record, stockAfter, money: editMoney(original, totals.total, mdrPercent, now), prices };
}

/**
 * Harga setiap baris + total untuk tampilan halaman Edit (sebelum disimpan), dengan aturan harga yang sama dengan
 * `composeEdit` tetapi tanpa stok: item tidak diubah = angka asli; diubah/baru = harga produk saat ini dengan pembulatan
 * transaksi itu. Produk yang sudah dihapus dan itemnya diubah memakai angka aslinya (penyimpanan akan menolaknya).
 */
export function editPrices(original: Pick<EditOriginal, 'items' | 'roundingMode' | 'roundingDirection'>, cart: CartDraft, find: (productId: string) => EditProduct | null) {
  const settings: PriceSettings = { rounding: original.roundingMode, direction: original.roundingDirection, defaultMode: 'sisa' };
  const byProduct = new Map(original.items.map((item) => [item.productId, item]));
  const prices = cart.items.map((item) => {
    const orig = byProduct.get(item.productId);
    const product = orig && sameAsOriginal(item, orig) ? null : find(item.productId);
    if (product) return itemPrice(item, product.unit, product.price, product.pkgs, settings);
    return orig ? storedPrice(orig) : { calc: 0, final: 0, discount: 0, normal: 0, saving: 0, rounding: 0 };
  });
  return { prices, totals: transactionTotals(prices, cart.extraDiscount ?? 0, settings) };
}

/** Ada yang diubah dibanding transaksi tersimpan (barang, jumlah, harga, pelanggan, diskon)? */
export function cartChanged(original: Pick<EditOriginal, 'items' | 'customerId' | 'extraDiscount'>, cart: CartDraft): boolean {
  if (cart.items.length !== original.items.length) return true;
  if ((cart.customerId ?? null) !== original.customerId || (cart.extraDiscount ?? 0) !== original.extraDiscount) return true;
  const byProduct = new Map(original.items.map((item) => [item.productId, item]));
  return cart.items.some((item) => {
    const orig = byProduct.get(item.productId);
    return !orig || !sameAsOriginal(item, orig);
  });
}

/** Kolom pembayaran setelah edit (cara bayar tetap). */
export function editMoney(original: Pick<EditOriginal, 'paymentMethod' | 'cashReceived' | 'total' | 'paid' | 'paymentStatus' | 'paidOffAt'>, total: number, mdrPercent: number, now: Date): EditMoney {
  if (original.paymentMethod === 'TUNAI') {
    const received = original.cashReceived ?? original.total;
    // Bayar tetap; Total baru melebihi Bayar → selisihnya ditagih, jadi Bayar = Total baru dan Kembalian 0
    return total <= received
      ? { cashReceived: received, changeAmount: received - total, mdrFee: 0, paymentStatus: 'LUNAS', paidOffAt: null }
      : { cashReceived: total, changeAmount: 0, mdrFee: 0, paymentStatus: 'LUNAS', paidOffAt: null };
  }
  if (original.paymentMethod === 'QRIS') return { cashReceived: null, changeAmount: null, mdrFee: mdrFee(total, mdrPercent), paymentStatus: 'LUNAS', paidOffAt: null };
  const lunas = original.paid >= total;
  // Lunas sebelumnya → tanggal lunas tetap; baru lunas karena edit → sekarang; kembali belum lunas → kosong
  const paidOffAt = lunas ? (original.paymentStatus === 'LUNAS' ? original.paidOffAt : now) : null;
  return { cashReceived: null, changeAmount: null, mdrFee: 0, paymentStatus: lunas ? 'LUNAS' : 'BELUM_LUNAS', paidOffAt };
}

/** Bagian uang di dialog konfirmasi: kembalikan / tagih / tetap (Tunai, QRIS) atau sisa hutang (Hutang). */
export function moneyLines(original: Pick<EditOriginal, 'paymentMethod' | 'total' | 'paid'>, total: number): { label: string; value: string; strong?: boolean }[] {
  if (original.paymentMethod === 'HUTANG') {
    const before = Math.max(0, original.total - original.paid);
    const after = Math.max(0, total - original.paid);
    const lines = [{ label: 'Sisa hutang', value: `${formatRupiah(before)} → ${formatRupiah(after)}`, strong: true }];
    if (original.paid > total) lines.push({ label: 'Kembalikan ke pembeli', value: formatRupiah(original.paid - total), strong: true });
    return lines;
  }
  const diff = original.total - total;
  const via = original.paymentMethod === 'QRIS' ? ' (lewat aplikasi merchant QRIS)' : '';
  if (diff > 0) return [{ label: `Kembalikan ke pembeli${via}`, value: formatRupiah(diff), strong: true }];
  if (diff < 0) return [{ label: 'Tagih ke pembeli', value: formatRupiah(-diff), strong: true }];
  return [];
}

/**
 * Daftar perubahan di dialog konfirmasi (§2.10): selalu tampil, termasuk bila total tidak berubah. `names`: nama produk
 * untuk item baru; `customerName`: nama pelanggan (null = Pembeli Tanpa Nama).
 */
export function editChanges(
  original: Pick<EditOriginal, 'items' | 'customerId' | 'extraDiscount'>,
  cart: CartDraft,
  after: readonly TransactionItemRecord[],
  customerName: (id: string | null) => string,
): string[] {
  const lines: string[] = [];
  const byProduct = new Map(after.map((item) => [item.productId, item]));
  const qty = (item: Pick<TransactionItemRecord, 'unit' | 'qty'>) => formatQty({ unit: item.unit }, item.qty);
  for (const orig of original.items) {
    const now = byProduct.get(orig.productId);
    if (!now) lines.push(`${orig.productName} ${qty(orig)} dihapus`);
    else if (now.qty !== orig.qty) lines.push(`${orig.productName}: ${qty(orig)} → ${qty(now)}`);
    else if (now.finalPrice !== orig.finalPrice) lines.push(`${orig.productName}: harga ${formatRupiah(orig.finalPrice)} → ${formatRupiah(now.finalPrice)}`);
    else if (now.calcMethod !== orig.calcMethod) lines.push(`${orig.productName}: cara hitung diganti`);
  }
  const had = new Set(original.items.map((item) => item.productId));
  for (const addedItem of after) if (!had.has(addedItem.productId)) lines.push(`${addedItem.productName} ${qty(addedItem)} ditambahkan`);
  if ((cart.customerId ?? null) !== original.customerId) lines.push(`Pelanggan: ${customerName(original.customerId)} → ${customerName(cart.customerId ?? null)}`);
  if ((cart.extraDiscount ?? 0) !== original.extraDiscount) lines.push(`Diskon tambahan: ${formatRupiah(original.extraDiscount)} → ${formatRupiah(cart.extraDiscount ?? 0)}`);
  return lines;
}

/** Transaksi dari hari sebelumnya: Laporan tanggal itu ikut berubah (peringatan di dialog, Log Q-174). */
export function earlierDay(createdAt: Date, now: Date): boolean {
  return createdAt.getFullYear() !== now.getFullYear() || createdAt.getMonth() !== now.getMonth() || createdAt.getDate() !== now.getDate();
}
