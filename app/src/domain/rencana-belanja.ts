/**
 * Rencana Belanja & Sedang Belanja (Fitur 4 §4.1–§4.5): angka yang aturannya sudah pasti di spesifikasi [D]. Murni tanpa
 * UI dan database. Jumlah pcs = bulat; berat = gram; Harga Beli Terakhir = Rupiah per pcs / per kg.
 * Yang masih terbuka (Log Q-206–Q-209: rumus Minimum Disarankan, ubah/hapus item, barang tidak didapat, Riwayat banyak
 * kegiatan) sengaja belum ada di sini.
 */
import { toRupiah } from './nilai-persediaan';
import type { ShoppingPlace } from './produk-hapus';
import { formatRupiah } from './rupiah';
import type { ProductUnit } from './produk';
import { applyAdjustment, unitCost, valueOf, type StockState } from './sesuaikan-stok';

/**
 * Estimasi biaya satu item = jumlah × Harga Beli Terakhir (§4.1), dibulatkan ke rupiah PER ITEM (setengah ke atas, sama
 * dengan aturan angka rupiah Log Q-92) supaya Estimasi Total = Σ angka baris yang tampil. null = tampil "—": Harga Beli
 * Terakhir belum ada, atau masih Rp1 (harga sampel produk baru, §4.1 [BARU]), sampai ada Barang Masuk pertama.
 */
export function estimatedCost(unit: ProductUnit, qty: number, lastPrice: number | null): number | null {
  if (lastPrice === null || lastPrice <= 1) return null;
  return toRupiah(valueOf(unit, qty, lastPrice));
}

/** Produk belum punya Harga Beli Terakhir yang bisa dipakai (kosong atau masih Rp1 sampel), §4.1. */
export const noLastPrice = (lastPrice: number | null) => lastPrice === null || lastPrice <= 1;

/**
 * Estimasi biaya satu item Rencana (pemilik 12/11/2026, Log Q-225): Harga Beli Terakhir bila ada; bila belum ada, Perkiraan
 * Harga Beli yang diisi user sendiri di Tambah/Edit Rencana (`guessed` = tampil "(perkiraan)"). Perkiraan hanya untuk
 * estimasi: begitu produk punya Harga Beli Terakhir, perkiraan tidak dipakai lagi. Sejak 20/11/2026 (pemilik, Log Q-324,
 * mengubah Q-225) perkiraan juga mengisi Total Biaya awal di Sedang Belanja (lihat `costPrice`).
 */
export function planEstimate(unit: ProductUnit, target: number, lastPrice: number | null, estimatedPrice: number | null): { cost: number | null; guessed: boolean } {
  if (!noLastPrice(lastPrice)) return { cost: estimatedCost(unit, target, lastPrice), guessed: false };
  if (estimatedPrice !== null && estimatedPrice > 0) return { cost: toRupiah(valueOf(unit, target, estimatedPrice)), guessed: true };
  return { cost: null, guessed: false };
}

/**
 * Estimasi Total Belanja = Σ estimasi item (§4.1). `unknown` = banyak item tanpa estimasi ("—"), supaya layar bisa
 * menjelaskan bahwa totalnya belum termasuk item itu (jangan pernah diam).
 */
export function estimatedTotal(items: readonly { cost: number | null }[]): { total: number; unknown: number } {
  let total = 0;
  let unknown = 0;
  for (const planItem of items) {
    if (planItem.cost === null) unknown++;
    else total += planItem.cost;
  }
  return { total, unknown };
}

/** Validasi lapis 1 (§4.4): Target disimpan di Tambah/Edit Rencana harus lebih dari 0. */
export function targetProblem(target: number | null): string | null {
  return target === null || target <= 0 ? 'Isi Target lebih dari 0.' : null;
}

/**
 * Produk yang dibawa ke satu kelompok belanja (pemilik 17/11/2026, Log Q-237): dari Rencana dan/atau barang [Tidak dapat]
 * yang dipindah dari kelompok lain. Satu produk hanya boleh sekali di satu kelompok berjalan, supaya Didapat, Total Biaya,
 * dan Barang Masuk-nya tidak terhitung dua kali. `inGroup` = produk yang sudah ada di kelompok tujuan (kosong = baru).
 */
export function addToShoppingProblem(adding: readonly { productId: string; name: string; target: number }[], inGroup: ReadonlySet<string>): string | null {
  if (adding.length === 0) return 'Centang minimal satu produk yang dibeli kali ini.';
  const bad = adding.filter((item) => item.target <= 0).map((item) => item.name);
  if (bad.length) return `Target ${bad.join(', ')} belum diisi. Ubah Target menjadi lebih dari 0 dulu.`;
  const seen = new Set<string>();
  const twice = adding.filter((item) => {
    const dup = inGroup.has(item.productId) || seen.has(item.productId);
    seen.add(item.productId);
    return dup;
  });
  if (twice.length) return `${twice.map((item) => item.name).join(', ')} sudah ada di belanja itu. Hapus centangnya dulu.`;
  return null;
}

/** Nama kelompok belanja berjalan (Log Q-237): tempat belanja, atau "Toko belum ditulis" bila tidak diisi (permintaan pemilik). */
export const groupName = (place: string | null) => place ?? 'Toko belum ditulis';

/** Satu produk di Sedang Belanja (§4.5). `gotManual`/`costManual` = sudah diubah user, tidak ditimpa otomatis lagi. */
export interface ShoppingLine {
  unit: ProductUnit;
  /** Harga Beli Terakhir saat belanja dimulai (Rupiah per pcs / per kg). */
  lastPrice: number | null;
  /** Perkiraan Harga Beli dari item Rencana (Log Q-225/Q-324); dipakai hanya bila Harga Beli Terakhir belum ada. */
  estimatedPrice: number | null;
  target: number;
  got: number;
  /** Total Biaya Pembelian produk ini (Rupiah); null = belum bisa dihitung otomatis dan belum diisi. */
  cost: number | null;
  gotManual: boolean;
  costManual: boolean;
}

/**
 * Harga per pcs / per kg untuk Total Biaya otomatis: Harga Beli Terakhir; bila belum ada (kosong / Rp1 sampel), Perkiraan
 * Harga Beli yang diisi user di Rencana (pemilik 20/11/2026, Log Q-324); keduanya tidak ada → null (Total Biaya diisi sendiri).
 */
export function costPrice(lastPrice: number | null, estimatedPrice: number | null): number | null {
  if (!noLastPrice(lastPrice)) return lastPrice;
  return estimatedPrice !== null && estimatedPrice > 0 ? estimatedPrice : null;
}

/** Awal Sedang Belanja: Didapat = Target, Total Biaya = Didapat × Harga Beli Terakhir, atau × Perkiraan Harga Beli (§4.5, Q-324). */
export function startLine(unit: ProductUnit, target: number, lastPrice: number | null, estimatedPrice: number | null = null): ShoppingLine {
  const cost = estimatedCost(unit, target, costPrice(lastPrice, estimatedPrice));
  return { unit, lastPrice, estimatedPrice, target, got: target, cost, gotManual: false, costManual: false };
}

/** [Simpan] satu kartu aktif hanya bila Target > 0 dan Didapat > 0 (§4.5); pesan untuk menjelaskan bila ditolak. */
export function lineSaveProblem(line: Pick<ShoppingLine, 'target' | 'got'>): string | null {
  if (line.target <= 0) return 'Isi Target lebih dari 0.';
  if (line.got <= 0) return 'Isi Didapat lebih dari 0.';
  return null;
}

// ---------------------------------------------------------------------------------------------------------------------
// Selesaikan Belanja, barang tidak didapat, Riwayat Belanja, Masukkan semua ke stok (pemilik 12/11/2026, Log Q-207–Q-219)
// ---------------------------------------------------------------------------------------------------------------------

/** Kartu Sedang Belanja untuk aturan Selesaikan: `notObtained` = ditandai [Tidak dapat] (Log Q-208). */
export interface FinishLine {
  cost: number | null;
  notObtained: boolean;
}

/**
 * [Selesaikan Belanja] ditolak bila semua produk ditandai tidak didapat (Log Q-208); pesan untuk user, atau null bila boleh.
 * Daftar kosong tidak mungkin (Sedang Belanja selalu berisi), tetapi dijelaskan juga supaya tidak pernah diam.
 */
export function finishProblem(lines: readonly FinishLine[]): string | null {
  if (!lines.some((line) => !line.notObtained)) return 'Belum ada barang yang didapat. Pakai Batalkan Belanja untuk mengembalikan semuanya ke Rencana.';
  return null;
}

/** Total Biaya Pembelian Kegiatan: hanya produk yang didapat (yang [Tidak dapat] tidak ikut, Log Q-208). */
export function obtainedTotal(lines: readonly FinishLine[]): { total: number; unknown: number; count: number } {
  const got = lines.filter((line) => !line.notObtained);
  return { ...estimatedTotal(got), count: got.length };
}

/** Isi dialog Selesaikan Belanja (Log Q-207). */
export function finishDialogText(count: number, total: number, unknown: number): string {
  const biaya = unknown ? `Total Biaya ${formatRupiah(total)} (${unknown} produk belum diisi biayanya)` : `Total Biaya ${formatRupiah(total)}`;
  return `${count} produk, ${biaya}. Stok belum bertambah: masukkan ke stok lewat Riwayat Belanja.`;
}

/** Pesan setelah [Selesaikan] (teks pemilik 12/11/2026, Log Q-223 c): hasil belanja + langkah berikutnya. */
export function finishToastText(count: number, total: number): string {
  return `Belanja selesai: ${count} produk, ${formatRupiah(total)}. Selanjutnya, masukkan ke stok.`;
}

const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const dayKeyOf = (date: Date) => `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;

/** Kegiatan belanja di Riwayat (sudah diselesaikan). `pending` = banyak produk yang belum masuk stok. */
export interface HistorySession {
  id: string;
  finishedAt: Date;
  total: number;
  pending: number;
  /** Tempat belanja yang diisi saat Mulai Belanja (pratinjau Log Q-230); null = tidak diisi. */
  place?: string | null;
}

/** Tempat belanja yang disimpan: spasi berlebih dibuang, kosong = null, paling banyak 40 huruf (pratinjau Log Q-230). */
export const PLACE_MAX = 40;
export const cleanPlace = (text: string): string | null => text.replace(/\s+/g, ' ').trim().slice(0, PLACE_MAX) || null;

/**
 * Judul pita kegiatan Riwayat Belanja (Log Q-209): "Belanja 5 Okt 2026 · Rp86.000", atau dengan tempat belanja "Pasar
 * Induk · 5 Okt 2026 · Rp86.000" (pratinjau Log Q-230). Dua kegiatan atau lebih di hari DAN tempat yang sama diberi
 * nomor urut menurut waktu selesai, "(2)", supaya bisa dibedakan. Urutan hasil = urutan masukan.
 */
export function historyTitles(sessions: readonly HistorySession[]): Map<string, string> {
  const groupOf = (historySession: HistorySession) => `${dayKeyOf(historySession.finishedAt)}|${historySession.place ?? ''}`;
  const groups = new Map<string, HistorySession[]>();
  for (const shoppingSession of sessions) groups.set(groupOf(shoppingSession), [...(groups.get(groupOf(shoppingSession)) ?? []), shoppingSession]);
  const out = new Map<string, string>();
  for (const shoppingSession of sessions) {
    const same = [...(groups.get(groupOf(shoppingSession)) ?? [])].sort((a, b) => a.finishedAt.getTime() - b.finishedAt.getTime());
    const nth = same.length > 1 ? ` (${same.indexOf(shoppingSession) + 1})` : '';
    const finished = shoppingSession.finishedAt;
    const date = `${finished.getDate()} ${BULAN[finished.getMonth()]} ${finished.getFullYear()}`;
    out.set(shoppingSession.id, `${shoppingSession.place ? `${shoppingSession.place} · ${date}` : `Belanja ${date}`}${nth} · ${formatRupiah(shoppingSession.total)}`);
  }
  return out;
}

/** Saringan Riwayat Belanja (Log Q-209): bawaan hanya kegiatan yang masih punya produk belum masuk stok. */
export const historyVisible = (session: Pick<HistorySession, 'pending'>, filter: 'belum' | 'semua') => filter === 'semua' || session.pending > 0;

/** Baris pratinjau [Masukkan semua ke stok] (Log Q-219): keadaan produk sebelum → sesudah Barang Masuk ini. */
export interface BulkPreviewRow {
  stockBefore: number;
  stockAfter: number;
  /** Harga Modal (rata-rata, Rupiah per pcs / per kg) sebelum dan sesudah; null = belum ada stok. */
  costBefore: number | null;
  costAfter: number | null;
  /** Harga Beli/Satuan di atas Harga Jual (⚠, sama dengan peringatan Sesuaikan Stok mode Manual, C.5). */
  aboveSellPrice: boolean;
}

/**
 * Pratinjau satu produk untuk [Masukkan semua ke stok]: memakai rumus yang sama dengan Sesuaikan Stok (`applyAdjustment`,
 * Barang Masuk), jadi angka "sesudah" di pratinjau sama persis dengan yang nanti tersimpan.
 */
export function bulkPreviewRow(product: StockState & { price: number }, qty: number, totalCost: number): BulkPreviewRow {
  const after = applyAdjustment(product, { direction: 'tambah', qty, reason: 'BARANG_MASUK', totalCost, note: '' });
  const avg = (stock: number, value: number) => (stock <= 0 ? null : Math.round(product.unit === 'kg' ? value / stock : value / stock / 1000));
  const perUnit = unitCost(product.unit, qty, totalCost);
  return {
    stockBefore: product.stock,
    stockAfter: after.stockAfter,
    costBefore: avg(product.stock, product.inventoryValue),
    costAfter: avg(after.stockAfter, after.valueAfter),
    aboveSellPrice: perUnit !== null && perUnit > product.price,
  };
}

/**
 * Pratinjau [Masukkan semua ke stok] beberapa baris sekaligus (Log Q-241: bisa dari beberapa kelompok belanja). Produk
 * yang sama di beberapa baris (mis. Gula dibeli di toko A dan toko B) berantai: baris berikutnya mulai dari keadaan
 * sesudah baris sebelumnya yang dicentang, sama dengan urutan penyimpanannya. Baris tanpa Total Biaya / produk = null.
 */
export function chainBulkPreviews<P extends StockState & { price: number }>(
  rows: readonly { productId: string; qty: number; cost: number | null; picked: boolean }[],
  productOf: (id: string) => P | null,
): (BulkPreviewRow | null)[] {
  const state = new Map<string, P>();
  return rows.map((row) => {
    const product = state.get(row.productId) ?? productOf(row.productId);
    if (!product || row.cost === null) return null;
    const preview = bulkPreviewRow(product, row.qty, row.cost);
    if (row.picked) {
      const after = applyAdjustment(product, { direction: 'tambah', qty: row.qty, reason: 'BARANG_MASUK', totalCost: row.cost, note: '' });
      state.set(row.productId, { ...product, stock: after.stockAfter, inventoryValue: after.valueAfter, lastPurchasePrice: after.lastPriceAfter });
    }
    return preview;
  });
}

/**
 * Produk yang sudah diurus di alur belanja tidak bisa dimasukkan ke Rencana lagi (anti-duplikasi §4.1, diperluas pemilik
 * 19/11/2026, Log Q-305): masih di Rencana, sedang dibelanjakan, atau sudah dibeli tetapi belum masuk stok. Dulu hanya
 * Rencana yang dicegah, jadi produk yang sedang/sudah dibeli bisa direncanakan dan terbeli dua kali. Hasil = label tanda
 * dan alasan yang dijelaskan saat ditekan; null = boleh dimasukkan. Urutan: tempat yang paling dekat dengan langkah
 * berikutnya user (Rencana → Sedang Belanja → belum masuk stok).
 */
export type PlanBlockBadge = 'inPlan' | 'shopping' | 'boughtPending';
export function planBlock(places: readonly ShoppingPlace[]): { badge: PlanBlockBadge; reason: string } | null {
  if (places.includes('rencana')) return { badge: 'inPlan', reason: 'Sudah ada di Rencana Belanja. Ubah Target-nya lewat Ubah di tab Rencana.' };
  if (places.includes('sedang')) return { badge: 'shopping', reason: 'Sedang dibelanjakan. Lihat di Rencana Belanja, tab Sedang Belanja.' };
  if (places.includes('riwayat'))
    return { badge: 'boughtPending', reason: 'Sudah dibeli, tetapi belum masuk stok. Masukkan ke stok lewat Rencana Belanja, tab Riwayat.' };
  return null;
}

/**
 * Cari di Riwayat Belanja "Semua" (pemilik 19/11/2026, Log Q-306): produk yang namanya, atau nama toko belanjanya, memuat
 * kata yang diketik (tanpa membedakan huruf besar/kecil, spasi berlebih diabaikan). Nama toko cocok → semua produk belanja
 * itu. Hasil tetap per belanja dalam urutan masukan (terbaru dulu); belanja tanpa produk yang cocok dilewati. Kosong = [].
 */
export function searchShoppingHistory<S extends { place: string | null; items: readonly { name: string }[] }>(
  sessions: readonly S[],
  query: string,
): { session: S; items: S['items'][number][] }[] {
  // Spasi berlebih diabaikan: kata dipisah lalu disambung satu spasi (tanpa regex)
  const normalizedQuery = query.trim().split(' ').filter(Boolean).join(' ').toLowerCase();
  if (!normalizedQuery) return [];
  const out: { session: S; items: S['items'][number][] }[] = [];
  for (const session of sessions) {
    const placeHit = (session.place ?? '').toLowerCase().includes(normalizedQuery);
    const items = placeHit ? [...session.items] : session.items.filter((i) => i.name.toLowerCase().includes(normalizedQuery));
    if (items.length) out.push({ session, items });
  }
  return out;
}

/**
 * Pintu B ([Tambah] Rencana, pemilik 19/11/2026, Log Q-312 B): produk yang sedang dibelanjakan / sudah dibeli tetapi belum
 * masuk stok BOLEH ditambahkan (mis. dipesan ke sales, tetapi perlu juga dari pasar hari ini), setelah user menjawab dialog
 * ini; Stok Menipis (memilih banyak sekaligus, rawan tidak sengaja) tetap mencegah. Sudah di Rencana tetap dicegah. null =
 * tidak perlu ditanya. `groups` = nama belanja (null = tempat tidak diisi).
 */
export function addAgainQuestion(
  name: string,
  groups: { sedang: readonly (string | null)[]; riwayat: readonly (string | null)[] },
): { title: string; body: string } | null {
  const names = (list: readonly (string | null)[]) => list.map((groupId) => groupName(groupId)).join(', ');
  if (groups.sedang.length)
    return {
      title: `${name} sedang dibelanjakan`,
      body: `${name} sedang dibelanjakan di ${names(groups.sedang)}. Tetap tambahkan ke Rencana, misalnya untuk dibeli juga di toko lain?`,
    };
  if (groups.riwayat.length)
    return {
      title: `${name} belum masuk stok`,
      body: `${name} sudah dibeli di ${names(groups.riwayat)}, tetapi belum dimasukkan ke stok. Sebaiknya masukkan ke stok dulu lewat tab Riwayat. Tetap tambahkan ke Rencana?`,
    };
  return null;
}

/** Total biaya satu belanja: jumlah biaya semua item; item yang belum diisi biayanya dihitung 0. */
export function shoppingCost(items: readonly { cost: number | null }[]): number {
  return items.reduce((sum, item) => sum + (item.cost ?? 0), 0);
}
