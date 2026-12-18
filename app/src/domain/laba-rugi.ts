/**
 * Laba Rugi (Fitur 3 §3.4): Penjualan − HPP = Laba Kotor; Laba Kotor − Beban Operasional − Penyesuaian Persediaan
 * (bersih) = Laba Bersih. Murni tanpa UI dan database; Penjualan dan HPP dari `totalsSummary` (laporan.ts).
 *
 * Penyesuaian Persediaan dibaca dari riwayat Sesuaikan Stok (`stock_adjustments`) yang sudah tersimpan, memakai aturan
 * bersama Nilai Persediaan (nilai-persediaan.ts, Log Q-92): angka rupiah satu kejadian = nilai sebelum dibulatkan − nilai
 * sesudah dibulatkan. Jadi satu rumus berlaku untuk semua alasan:
 * - barang keluar (Rusak, Hilang, Koreksi/Lainnya Kurang): nilai turun → angka positif = **mengurangi laba**;
 * - barang bertambah tanpa dibeli (Koreksi/Lainnya Tambah, Pemberian Sampel): nilai naik → angka negatif = **menambah laba**.
 * Stok Awal dan Barang Masuk bukan penyesuaian (barang dibeli; Barang Masuk tercatat di Uang Keluar Arus Kas), dan
 * penyesuaian yang dibatalkan keluar dari Laporan (§3.0).
 * Biaya QRIS (MDR) termasuk Beban Operasional (pemilik 10/11/2026, Log Q-194 f): pemanggil menjumlahkannya ke
 * `operatingExpense`. Belum di sini (masih [?]): selisih Batalkan Pencatatan Barang Masuk.
 */
import { toRupiah } from './nilai-persediaan';
import { formatRupiah } from './rupiah';

/**
 * Alasan Sesuaikan Stok yang tersimpan (sama dengan CHECK kolom `reason` di tabel `stock_adjustments`), ditambah
 * selisih Batalkan Pencatatan Barang Masuk (tabel `purchase_cancellations`, Log Q-94 B) yang juga masuk Penyesuaian.
 */
export type AdjustmentReason =
  'STOK_AWAL' | 'BARANG_MASUK' | 'PEMBERIAN_SAMPEL' | 'KOREKSI_STOK' | 'LAINNYA' | 'BARANG_RUSAK' | 'BARANG_HILANG' | 'SELISIH_BATAL_BARANG_MASUK';

/** Satu baris riwayat Sesuaikan Stok yang dibaca Laporan (nilai dalam mili-rupiah, seperti di database). */
export interface AdjustmentRow {
  reason: AdjustmentReason;
  status: 'VALID' | 'DIBATALKAN';
  valueBefore: number;
  valueAfter: number;
}

/** Stok Awal dan Barang Masuk = barang dibeli, bukan penyesuaian (tidak masuk Laba Rugi). */
const NOT_ADJUSTMENT: readonly AdjustmentReason[] = ['STOK_AWAL', 'BARANG_MASUK'];

/** Angka rupiah satu penyesuaian: positif = mengurangi laba, negatif = menambah laba (aturan 1 Log Q-92). */
export function adjustmentRupiah(row: AdjustmentRow): number {
  return toRupiah(row.valueBefore) - toRupiah(row.valueAfter);
}

/** Baris yang masuk Rincian Penyesuaian (§3.4): penyesuaian sah selain Stok Awal / Barang Masuk. */
export const isAdjustment = (row: AdjustmentRow) => row.status === 'VALID' && !NOT_ADJUSTMENT.includes(row.reason);

/**
 * Penyesuaian Persediaan bersih periode = Σ angka rupiah baris (total = jumlah baris, tanpa selisih Rp1). Positif =
 * mengurangi laba, negatif = menambah laba. Cara menuliskannya ke user (kata "menambah/mengurangi laba", Log Q-94)
 * diputuskan saat halaman Laporan didesain.
 */
export function inventoryAdjustment(rows: readonly AdjustmentRow[]): number {
  return rows.filter(isAdjustment).reduce((sum, row) => sum + adjustmentRupiah(row), 0);
}

export interface ProfitLoss {
  sales: number;
  hpp: number;
  /** Penjualan − HPP. */
  grossProfit: number;
  operatingExpense: number;
  /** Bersih: positif mengurangi laba, negatif menambah laba. */
  inventoryAdjustment: number;
  /** Laba Kotor − Beban Operasional − Penyesuaian Persediaan; bisa minus (rugi). */
  netProfit: number;
}

/**
 * Susunan Laba Rugi §3.4. `operatingExpense` = Σ Catat Pengeluaran periode (Beban Operasional; dibuat bersama halaman
 * Catat Pengeluaran). Semua angka rupiah bulat, jadi Laba Bersih selalu tepat sama dengan hitungan barisnya.
 */
export function profitLoss(input: { sales: number; hpp: number; operatingExpense: number; adjustments: readonly AdjustmentRow[] }): ProfitLoss {
  const grossProfit = input.sales - input.hpp;
  const adjustment = inventoryAdjustment(input.adjustments);
  return {
    sales: input.sales,
    hpp: input.hpp,
    grossProfit,
    operatingExpense: input.operatingExpense,
    inventoryAdjustment: adjustment,
    netProfit: grossProfit - input.operatingExpense - adjustment,
  };
}

/** Satu baris Laba Rugi untuk ditampilkan. `detail`: baris dengan [Lihat Rincian] dan halaman tujuannya (§3.7). */
export interface ProfitLossRow {
  label: string;
  /** Istilah resmi, hanya Klasik, ditulis di baris bawah label (mis. "(beban operasional)") supaya label tidak berdesakan dengan angka. */
  official?: string;
  /** Sudah diformat, bertanda sesuai pengaruhnya ke laba, mis. "−Rp3.000.000", "+Rp10.000". */
  amount: string;
  /** Penjelas di bawah angka (kedua mode): "(mengurangi laba)" / "(menambah laba)". */
  note?: string;
  /** Hasil (Laba Kotor, Laba Bersih): ditebalkan. */
  strong?: boolean;
  /** Warna angka hasil: hijau untung, merah rugi. */
  tone?: 'success' | 'error';
  detail?: 'hpp' | 'beban' | 'penyesuaian';
}

/** Minus tipografi (−), sama dengan baris Diskon di nota, supaya jelas terbaca sebagai pengurangan. */
const MINUS = '−';

/**
 * Baris Laba Rugi §3.4 dengan aturan tanda pemilik (10/11/2026, Log Q-194 g): tanda = pengaruh ke laba. HPP dan Beban
 * Operasional selalu "−"; Penyesuaian Persediaan "−" bila mengurangi laba, "+" bila menambah; angka 0 tanpa tanda.
 * Keterangan di bawah angka Penyesuaian Persediaan di KEDUA mode (Log Q-199): "(mengurangi laba)" / "(menambah laba)";
 * angka 0 tanpa keterangan. Klasik memakai istilah sehari-hari dengan istilah resminya dalam kurung di baris bawahnya,
 * supaya user awam paham dan istilah Laporan tetap dikenali.
 * Hasil (kotor/bersih): nama TETAP (Klasik "Untung / rugi …", Modern "Laba …"), angka bertanda − dan merah bila minus,
 * hijau bila plus, dengan keterangan "(untung)" / "(rugi)" di bawahnya (pemilik 11/11/2026, Log Q-202). Nama yang
 * berganti "Rugi …" (Q-200) dibatalkan: baris yang berganti nama sulit dicari dan tetap tidak menjelaskan penyebabnya;
 * penyebabnya ditulis di Ringkasan (`lossReason`).
 */
export function profitLossRows(report: ProfitLoss, klasik: boolean): ProfitLossRow[] {
  // Klasik: istilah sehari-hari + istilah resmi (huruf kecil, dalam kurung) di baris bawah; sama → tanpa baris bawah
  // `modern`: nama Modern bila berbeda dari istilah resmi, mis. "HPP (modal)" (pemilik 11/11/2026, Log Q-202)
  const name = (plain: string, official: string, modern = official) =>
    klasik ? { label: plain, ...(plain.toLowerCase() !== official.toLowerCase() ? { official: `(${official.toLowerCase()})` } : {}) } : { label: modern };
  // HPP dan Beban Operasional tanpa "(mengurangi laba)": keduanya biaya wajar menjalankan toko, bukan kerugian, dan
  // keterangan itu membingungkan user awam (HPP: Log Q-201; Beban: pemilik 17/11/2026, Log Q-233); tanda − sudah cukup
  const reduces = (label: { label: string; official?: string }, value: number, detail: ProfitLossRow['detail']): ProfitLossRow => ({
    ...label,
    amount: value === 0 ? formatRupiah(0) : `${MINUS}${formatRupiah(value)}`,
    detail,
  });
  const adj = report.inventoryAdjustment;
  const adjustment: ProfitLossRow = {
    ...name('Barang rusak, hilang, koreksi, dll.', 'Penyesuaian Persediaan'),
    // Positif = nilai barang turun (rusak/hilang) = mengurangi laba; negatif = menambah laba
    amount: adj > 0 ? `${MINUS}${formatRupiah(adj)}` : adj < 0 ? `+${formatRupiah(-adj)}` : formatRupiah(0),
    detail: 'penyesuaian',
    ...(adj !== 0 ? { note: adj > 0 ? '(mengurangi laba)' : '(menambah laba)' } : {}),
  };
  // Nama tetap; minus → "−Rp…" merah + "(rugi)", plus → hijau + "(untung)", 0 → tanpa warna dan keterangan
  const total = (label: { label: string; official?: string }, value: number): ProfitLossRow => ({
    ...label,
    amount: value < 0 ? `${MINUS}${formatRupiah(-value)}` : formatRupiah(value),
    strong: true,
    ...(value !== 0 ? { tone: value > 0 ? ('success' as const) : ('error' as const), note: value > 0 ? '(untung)' : '(rugi)' } : {}),
  });
  return [
    { label: 'Penjualan', amount: formatRupiah(report.sales) },
    reduces(name('Modal barang terjual', 'HPP', 'HPP (modal)'), report.hpp, 'hpp'),
    total(name('Untung / rugi kotor', 'Laba Kotor'), report.grossProfit),
    reduces(name('Biaya yang dikeluarkan toko', 'Beban Operasional'), report.operatingExpense, 'beban'),
    adjustment,
    total(name('Untung / rugi bersih', 'Laba Bersih'), report.netProfit),
  ];
}

/**
 * Alasan singkat bila Laba Bersih minus (Log Q-201, Q-202), ditulis di bawah angka Ringkasan dengan ikon ⓘ. Yang membingungkan user awam
 * bukan namanya, tetapi "kok bisa rugi padahal penjualannya besar?", jadi penyebabnya disebut dengan angkanya:
 * - Laba Kotor minus → barang dijual lebih murah dari modalnya;
 * - selain itu → biaya toko (dan barang rusak/hilang) lebih besar dari untung penjualan (Laba Kotor).
 * Untung atau impas → null (tidak perlu penjelasan).
 */
export function lossReason(report: ProfitLoss): string | null {
  if (report.netProfit >= 0) return null;
  if (report.grossProfit < 0) return `Rugi karena barang dijual lebih murah dari modalnya: penjualan ${formatRupiah(report.sales)}, modal ${formatRupiah(report.hpp)}.`;
  // Angka dalam kurung supaya kalimatnya tetap terbaca utuh tanpa angka (pemilik: "ringkas tapi tetap jelas")
  const costs = [
    ...(report.operatingExpense > 0 ? [`biaya pengeluaran toko (${formatRupiah(report.operatingExpense)})`] : []),
    ...(report.inventoryAdjustment > 0 ? [`barang rusak/hilang (${formatRupiah(report.inventoryAdjustment)})`] : []),
  ];
  return `Rugi karena ${costs.join(' dan ')} lebih besar dari untung penjualan (${formatRupiah(report.grossProfit)}).`;
}
