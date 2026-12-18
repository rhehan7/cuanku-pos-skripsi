/**
 * Sesuaikan Stok (Fitur 1 §1.8, rumus E.1): satu-satunya jalan mengubah stok di luar penjualan. Logika murni tanpa UI:
 * daftar alasan, aturan isian, dan dampak penyesuaian ke stok, Nilai Persediaan, Harga Modal, dan Harga Beli Terakhir.
 *
 * Satuan: stok pcs / gram; harga per pcs / per kg (Rupiah); Nilai Persediaan dalam mili-rupiah (×1000) supaya Harga
 * Modal yang pecahan tetap tepat (model data F).
 */
import { formatAngka } from './jumlah';
import { formatStock, type ProductUnit } from './produk';

export type AdjustDirection = 'tambah' | 'kurang';

/** Alasan penyesuaian (model data F `stock_adjustments.reason`). STOK_AWAL hanya dari Tambah Produk / data lama. */
export type AdjustReason = 'BARANG_MASUK' | 'PEMBERIAN_SAMPEL' | 'KOREKSI_STOK' | 'LAINNYA' | 'BARANG_RUSAK' | 'BARANG_HILANG';

export const REASON_LABEL: Record<AdjustReason, string> = {
  BARANG_MASUK: 'Barang Masuk',
  PEMBERIAN_SAMPEL: 'Pemberian Sampel',
  KOREKSI_STOK: 'Koreksi Stok',
  LAINNYA: 'Lainnya',
  BARANG_RUSAK: 'Barang Rusak',
  BARANG_HILANG: 'Barang Hilang',
};

/** Pilihan alasan menyesuaikan Jenis (tabel "Perlakuan per alasan" §1.8). */
export const REASONS: Record<AdjustDirection, AdjustReason[]> = {
  tambah: ['BARANG_MASUK', 'PEMBERIAN_SAMPEL', 'KOREKSI_STOK', 'LAINNYA'],
  kurang: ['BARANG_RUSAK', 'BARANG_HILANG', 'KOREKSI_STOK', 'LAINNYA'],
};

/** Keterangan singkat tiap alasan di daftar pilihan (usulan teks, Log Q-75). */
export const REASON_HINT: Record<AdjustDirection, Partial<Record<AdjustReason, string>>> = {
  tambah: {
    BARANG_MASUK: 'Barang dibeli dari supplier. Dicatat sebagai uang keluar.',
    PEMBERIAN_SAMPEL: 'Barang gratis dari supplier, tanpa pembayaran.',
    KOREKSI_STOK: 'Hasil hitung ulang: barang ternyata lebih banyak.',
    LAINNYA: 'Alasan lain. Wajib diberi keterangan.',
  },
  kurang: {
    BARANG_RUSAK: 'Barang rusak atau kedaluwarsa, tidak bisa dijual.',
    BARANG_HILANG: 'Barang hilang atau tidak ditemukan.',
    KOREKSI_STOK: 'Hasil hitung ulang: barang ternyata lebih sedikit.',
    LAINNYA: 'Alasan lain. Wajib diberi keterangan.',
  },
};

/** Keadaan persediaan satu produk sebelum disesuaikan. */
export interface StockState {
  unit: ProductUnit;
  /** pcs / gram. */
  stock: number;
  /** Nilai Persediaan (mili-rupiah). */
  inventoryValue: number;
  /** Harga Beli Terakhir per pcs / per kg; null bila belum pernah ada stok masuk. */
  lastPurchasePrice: number | null;
}

/** Isian form Sesuaikan Stok. */
export interface AdjustDraft {
  direction: AdjustDirection;
  /** pcs / gram. */
  qty: number;
  reason: AdjustReason | null;
  /** Total Biaya Pembelian (Rupiah), hanya Barang Masuk. */
  totalCost: number;
  note: string;
}

/** Nilai (mili-rupiah) `qty` (pcs / gram) dengan harga per pcs / per kg: berat gram × harga per kg = mili-rupiah. */
export const valueOf = (unit: ProductUnit, qty: number, price: number) => (unit === 'kg' ? qty * price : qty * price * 1000);

/** Harga Modal (Rata-rata) per pcs / per kg, tepat (bisa pecahan); null bila stok 0. */
export function exactAverageCost(state: Pick<StockState, 'unit' | 'stock' | 'inventoryValue'>): number | null {
  if (state.stock <= 0) return null;
  return state.unit === 'kg' ? state.inventoryValue / state.stock : state.inventoryValue / state.stock / 1000;
}

/**
 * Alasan yang belum bisa dipilih + penjelasannya, atau null bila bisa (§1.8 "Koreksi Stok Tambah atau Lainnya Tambah
 * pada produk yang belum pernah punya Harga Modal tidak tersedia"): menilai barang dengan Harga Modal butuh stok yang
 * masih ada, jadi saat stok 0 user diarahkan memakai Barang Masuk.
 */
export function reasonBlocked(state: StockState, direction: AdjustDirection, reason: AdjustReason): string | null {
  if (direction === 'tambah' && (reason === 'KOREKSI_STOK' || reason === 'LAINNYA') && exactAverageCost(state) === null) {
    // Harga Modal = Nilai Persediaan ÷ stok, jadi tidak ada selama stok 0 (pemilik 03/11/2026: sebut juga penyebab dan kedua pilihan yang tersisa)
    return 'Belum ada Harga Modal karena stok saat ini 0, jadi gunakan Barang Masuk atau Pemberian Sampel.';
  }
  return null;
}

export type AdjustErrors = Partial<Record<'qty' | 'reason' | 'totalCost' | 'note', string>>;

/** Kolom yang belum benar (aturan field §1.8). Kosong = boleh disimpan. */
export function adjustErrors(state: StockState, draft: AdjustDraft): AdjustErrors {
  const errors: AdjustErrors = {};
  if (draft.qty <= 0) errors.qty = 'Isi jumlah yang ditambah atau dikurangi.';
  // Pengurangan tidak boleh melebihi stok (stok tidak boleh minus)
  else if (draft.direction === 'kurang' && draft.qty > state.stock) {
    errors.qty = state.stock > 0 ? `Jumlah melebihi stok saat ini (${formatStock(state)}).` : 'Stok saat ini 0, jadi tidak ada yang bisa dikurangi.';
  }
  if (!draft.reason) errors.reason = 'Pilih alasan.';
  else {
    const blocked = reasonBlocked(state, draft.direction, draft.reason);
    if (blocked) errors.reason = blocked;
  }
  if (draft.reason === 'BARANG_MASUK' && draft.direction === 'tambah' && draft.totalCost <= 0) errors.totalCost = 'Isi total biaya pembelian.';
  if (draft.reason === 'LAINNYA' && !draft.note.trim()) errors.note = 'Isi keterangan untuk alasan Lainnya.';
  return errors;
}

/** Harga Beli/Satuan Barang Masuk = Total Biaya ÷ Jumlah, per pcs / per kg (bisa pecahan); null bila belum lengkap. */
export function unitCost(unit: ProductUnit, qty: number, totalCost: number): number | null {
  if (qty <= 0 || totalCost <= 0) return null;
  return unit === 'kg' ? (totalCost * 1000) / qty : totalCost / qty;
}

/** Hasil penyesuaian: angka sesudahnya dan perubahan nilai (untuk riwayat dan Laporan). */
export interface AdjustResult {
  stockAfter: number;
  /** Mili-rupiah. */
  valueAfter: number;
  /** Mili-rupiah, bertanda: + bertambah, − berkurang. */
  valueDelta: number;
  /** Harga Beli Terakhir sesudahnya (Rupiah per pcs / per kg, dibulatkan). */
  lastPriceAfter: number | null;
  /** Uang Keluar (Rupiah): hanya Barang Masuk. */
  cashOut: number;
}

/**
 * Dampak satu penyesuaian (tabel "Perlakuan per alasan" §1.8, E.1). Harga Modal tidak disimpan terpisah: selalu
 * Nilai Persediaan ÷ stok, jadi "Harga Modal tetap" berarti nilai dikurangi/ditambah sebanding dengan jumlahnya.
 * - Barang Masuk: nilai + Total Biaya; Harga Modal dihitung ulang (rata-rata tertimbang); Harga Beli Terakhir = Total
 *   Biaya ÷ Jumlah; Uang Keluar = Total Biaya.
 * - Pemberian Sampel: nilai + jumlah × dasar sampel (Harga Beli Terakhir, bila kosong Rp1); tanpa Uang Keluar.
 * - Koreksi / Lainnya Tambah: nilai + jumlah × Harga Modal (Harga Modal tetap).
 * - Semua Kurang: nilai − jumlah × Harga Modal (Harga Modal tetap); bila seluruh stok dikurangi, nilai jadi 0.
 * Pemanggil memastikan isian sudah benar (adjustErrors kosong).
 */
export function applyAdjustment(state: StockState, draft: AdjustDraft): AdjustResult {
  let valueDelta: number;
  let lastPriceAfter = state.lastPurchasePrice;
  let cashOut = 0;
  if (draft.direction === 'kurang') {
    // Sebanding dengan bagian stok yang dikurangi (bukan Harga Modal yang dibulatkan), jadi sisa nilainya tepat
    valueDelta = draft.qty >= state.stock ? -state.inventoryValue : -Math.round((state.inventoryValue * draft.qty) / state.stock);
  } else if (draft.reason === 'BARANG_MASUK') {
    valueDelta = draft.totalCost * 1000;
    lastPriceAfter = Math.round(unitCost(state.unit, draft.qty, draft.totalCost) ?? 0);
    cashOut = draft.totalCost;
  } else if (draft.reason === 'PEMBERIAN_SAMPEL') {
    valueDelta = valueOf(state.unit, draft.qty, state.lastPurchasePrice ?? 1);
  } else {
    valueDelta = Math.round((state.inventoryValue * draft.qty) / state.stock);
  }
  const stockAfter = state.stock + (draft.direction === 'tambah' ? draft.qty : -draft.qty);
  return { stockAfter, valueAfter: state.inventoryValue + valueDelta, valueDelta, lastPriceAfter, cashOut };
}

/** Satu baris Ringkasan Perubahan: sebelum → sesudah (sudah ditulis untuk dibaca). */
export interface SummaryRow {
  label: string;
  before: string;
  after: string;
  changed: boolean;
}

/** Rupiah dari mili-rupiah, dibulatkan ke rupiah terdekat. */
const rupiahOf = (mili: number) => Math.round(mili / 1000);
const rupiahText = (amount: number) => `Rp${formatAngka(amount)}`;

/**
 * Ringkasan Perubahan (§1.8): Stok, Nilai Persediaan, Harga Modal (Rata-rata), Harga Beli Terakhir, sebelum → sesudah.
 * Harga per kg / per pcs; "—" bila belum ada (stok 0 / belum pernah ada stok masuk). Isian belum lengkap → sesudah = sebelum.
 */
export function adjustSummary(state: StockState, draft: AdjustDraft): SummaryRow[] {
  const per = `/${state.unit}`;
  const after = adjustedState(state, draft);
  const avg = (stockState: StockState) => {
    const a = exactAverageCost(stockState);
    return a === null ? '—' : `${rupiahText(Math.round(a))}${per}`;
  };
  const last = (stockState: StockState) => (stockState.lastPurchasePrice === null ? '—' : `${rupiahText(stockState.lastPurchasePrice)}${per}`);
  const rows: [string, string, string][] = [
    ['Stok', formatStock(state), formatStock(after)],
    ['Nilai Persediaan', rupiahText(rupiahOf(state.inventoryValue)), rupiahText(rupiahOf(after.inventoryValue))],
    ['Harga Modal (Rata-rata)', avg(state), avg(after)],
    ['Harga Beli Terakhir', last(state), last(after)],
  ];
  return rows.map(([label, before, a]) => ({ label, before, after: a, changed: before !== a }));
}

/**
 * Keadaan stok sesudah penyesuaian, untuk Ringkasan Perubahan dan keterangan pembulatannya (Log Q-334). Isian belum
 * lengkap / belum sah → keadaan sebelum (Keterangan wajib tidak menghalangi pratinjau angka).
 */
export function adjustedState(state: StockState, draft: AdjustDraft): StockState {
  const ready = Object.keys(adjustErrors(state, { ...draft, note: draft.note || 'x' })).length === 0;
  const result = ready ? applyAdjustment(state, draft) : null;
  return result ? { unit: state.unit, stock: result.stockAfter, inventoryValue: result.valueAfter, lastPurchasePrice: result.lastPriceAfter } : state;
}

/**
 * Contoh isian kolom Keterangan, sesuai alasan yang dipilih (pemilik 20/11/2026, Log Q-345): sebelumnya selalu "dari Toko
 * Makmur" (hanya cocok untuk Barang Masuk), membingungkan untuk alasan lain. Lainnya wajib diisi, alasan lain tidak wajib.
 */
export const NOTE_EXAMPLE: Record<AdjustDirection, Record<AdjustReason, string>> = {
  tambah: {
    BARANG_MASUK: 'Opsional, contoh: dari Toko Makmur',
    PEMBERIAN_SAMPEL: 'Opsional, contoh: sampel dari sales',
    KOREKSI_STOK: 'Opsional, contoh: hasil hitung stok akhir bulan',
    LAINNYA: 'Wajib diisi, contoh: barang titipan',
    BARANG_RUSAK: '',
    BARANG_HILANG: '',
  },
  kurang: {
    BARANG_RUSAK: 'Opsional, contoh: kemasan sobek',
    BARANG_HILANG: 'Opsional, contoh: tidak ada saat hitung stok',
    KOREKSI_STOK: 'Opsional, contoh: salah catat jumlah sebelumnya',
    LAINNYA: 'Wajib diisi, contoh: dipakai sendiri',
    BARANG_MASUK: '',
    PEMBERIAN_SAMPEL: '',
  },
};

/** Contoh Keterangan untuk Jenis + alasan; alasan belum dipilih → ajakan umum. */
export function notePlaceholder(direction: AdjustDirection, reason: AdjustReason | null): string {
  return (reason && NOTE_EXAMPLE[direction][reason]) || 'Opsional, catatan untuk diingat nanti';
}

/** Belanja yang belum dimasukkan ke stok (Riwayat Belanja, Fitur 4), untuk Dialog Input Data dan mode Riwayat. */
export interface PendingPurchase {
  id: string;
  /** Tanggal Selesaikan Belanja (ISO), juga tanggal Uang Keluar di mode Riwayat. */
  date: string;
  /** Jumlah Didapat: pcs / gram. */
  qty: number;
  totalCost: number;
  /** Tempat belanja kelompoknya (Log Q-230); null/tidak ada = tidak diisi. Mengisi Keterangan Barang Masuk (Log Q-262). */
  place?: string | null;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

/** "05 Okt" (§1.8 mockup): tanggal belanja singkat. */
export function shortDate(iso: string): string {
  const parsedDate = new Date(iso);
  return `${String(parsedDate.getDate()).padStart(2, '0')} ${MONTHS[parsedDate.getMonth()]}`;
}
