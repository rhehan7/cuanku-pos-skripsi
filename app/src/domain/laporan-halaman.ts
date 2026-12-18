/**
 * Penyusun halaman Laporan (L-01, Fitur 3 §3.1–§3.5): periode → semua angka Penjualan, Laba Rugi, dan Arus Kas dari data
 * sumber yang sudah tersimpan. Murni tanpa UI dan database; rumus tiap bagian di laporan.ts, laba-rugi.ts, arus-kas.ts,
 * arus-kas-keluar.ts, catatan-kas.ts. Keputusan pemilik 10/11/2026 (Log Q-194–Q-196).
 */
import { cashIn, type CashIn, type CashPayment, type CashTransaction } from './arus-kas';
import type { PurchaseRow } from './arus-kas-keluar';
import { cashFlow, operatingExpense, type CashEntry, type CashFlowInput } from './catatan-kas';
import { profitLoss, type AdjustmentRow, type ProfitLoss } from './laba-rugi';
import { totalsPerDay, totalsProducts, totalsSummary, type ProductSold, type SalesSummary, type SalesTotals } from './laporan';
import { shortRange } from './kalender';
import { periodRange } from './riwayat';
import { formatTanggalPanjang, twoDigits as two } from './tanggal';

/**
 * Periode Laporan (§3.2); bawaan Hari Ini (Q-194 j). `periode-aktif` = periode Loyalitas yang Aktif (Log Q-236), hanya
 * tersedia bila ada periode Aktif (tidak ada di REPORT_PERIODS; ditambahkan oleh pilihan periode).
 */
export type ReportPeriod = 'hari-ini' | 'minggu-ini' | 'bulan-ini' | 'periode-aktif' | 'pilih';

export const REPORT_PERIODS: readonly { value: ReportPeriod; label: string }[] = [
  { value: 'hari-ini', label: 'Hari ini' },
  { value: 'minggu-ini', label: 'Minggu ini' },
  { value: 'bulan-ini', label: 'Bulan ini' },
  // "Pilih sendiri" (pemilik 18/11/2026, Log Q-281; sebelumnya "Pilih periode"): jelas beda dari pilihan periode lain
  { value: 'pilih', label: 'Pilih sendiri' },
];

/** Tanggal ↔ teks alamat halaman "YYYY-MM-DD" (periode pilihan tersimpan di alamat, jadi Kembali tetap di periode itu). */
export const dayKey = (date: Date) => `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
export function parseDayKey(key: string | undefined): Date | null {
  const match = key ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(key) : null;
  if (!match) return null;
  const parsedDate = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return dayKey(parsedDate) === key ? parsedDate : null;
}

/**
 * Rentang [from, to) periode. "Pilih periode" memakai `custom` (Tanggal Mulai … Tanggal Akhir, `to` = awal hari setelah
 * Tanggal Akhir); tanpa `custom` yang sah → Hari Ini. Minggu Ini mulai Senin (sama dengan Riwayat Transaksi). Periode aktif
 * = Tanggal Mulai sampai Tanggal Selesai periode Loyalitas yang Aktif (`active`, Log Q-236); tanpa periode Aktif → Hari Ini.
 */
export function reportRange(
  period: ReportPeriod,
  now: Date,
  custom?: { start: Date; end: Date } | null,
  active?: { start: Date; end: Date } | null,
): { from: Date; to: Date } {
  const range = period === 'pilih' ? custom : period === 'periode-aktif' ? active : null;
  if (range) return { from: range.start, to: new Date(range.end.getFullYear(), range.end.getMonth(), range.end.getDate() + 1) };
  return periodRange(period === 'pilih' || period === 'periode-aktif' ? 'hari-ini' : period, now);
}

const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

/**
 * Keterangan rentang di bawah pilihan periode, supaya user tahu tanggal yang dihitung: "10 November 2026",
 * "9–10 November 2026", "28 Oktober – 10 November 2026", "30 Desember 2026 – 2 Januari 2027".
 */
export function rangeText(from: Date, to: Date): string {
  const last = new Date(to.getFullYear(), to.getMonth(), to.getDate() - 1);
  const full = (date: Date) => `${date.getDate()} ${BULAN[date.getMonth()]} ${date.getFullYear()}`;
  if (dayKey(from) === dayKey(last)) return full(from);
  if (from.getFullYear() !== last.getFullYear()) return `${full(from)} – ${full(last)}`;
  if (from.getMonth() !== last.getMonth()) return `${from.getDate()} ${BULAN[from.getMonth()]} – ${full(last)}`;
  return `${from.getDate()}–${full(last)}`;
}

/**
 * Satu baris periode di halaman rincian Laporan (pemilik 17/11/2026, Log Q-267 d): nama pilihan + rentang tanggal, mis.
 * "Hari ini · 17 November 2026", "Bulan ini · 1–17 November 2026"; periode pilihan cukup rentangnya.
 */
export function periodLine(period: ReportPeriod, from: Date, to: Date): string {
  const label = period === 'periode-aktif' ? 'Periode aktif' : period === 'pilih' ? null : REPORT_PERIODS.find((periodOption) => periodOption.value === period)?.label;
  return label ? `${label} · ${rangeText(from, to)}` : rangeText(from, to);
}

/** Periode [from, to) hanya satu hari? */
export const isSingleDay = (from: Date, to: Date) => dayKey(from) === dayKey(new Date(to.getFullYear(), to.getMonth(), to.getDate() - 1));

/**
 * Keterangan periode di bawah pilihan periode (Laporan, halaman rincian, Riwayat; pemilik 11/11/2026, Log Q-202), kalimat
 * lengkap supaya user awam tidak perlu menebak arti tanda "–": "Pada tanggal 11 November 2026", "Dari tanggal 1 sampai
 * 11 November 2026", "Dari tanggal 28 Oktober sampai 10 November 2026", "Dari tanggal 30 Desember 2026 sampai
 * 2 Januari 2027".
 */
export function periodCaption(from: Date, to: Date): string {
  const last = new Date(to.getFullYear(), to.getMonth(), to.getDate() - 1);
  const full = (date: Date) => `${date.getDate()} ${BULAN[date.getMonth()]} ${date.getFullYear()}`;
  if (isSingleDay(from, to)) return `Pada tanggal ${full(from)}`;
  if (from.getFullYear() !== last.getFullYear()) return `Dari tanggal ${full(from)} sampai ${full(last)}`;
  if (from.getMonth() !== last.getMonth()) return `Dari tanggal ${from.getDate()} ${BULAN[from.getMonth()]} sampai ${full(last)}`;
  return `Dari tanggal ${from.getDate()} sampai ${full(last)}`;
}

/** Data sumber untuk satu periode (dibaca lapisan db). */
export interface ReportSource {
  /** Penjualan periode yang sudah dijumlahkan per tanggal dan per produk (Penjualan, HPP, Produk Terjual; Log Q-439). */
  sales: SalesTotals;
  /**
   * Transaksi & pembayaran hutang untuk Arus Kas: yang menyentuh periode + hutang yang masih bersisa (Piutang). Tanpa
   * `openingIn`: semua sebelum akhir periode (Saldo Awal dihitung dari sini).
   */
  transactions: readonly CashTransaction[];
  payments: readonly CashPayment[];
  /** Uang Masuk sebelum periode yang sudah dijumlahkan database (Log Q-439); lihat `CashFlowInput.openingIn`. */
  openingIn?: CashIn;
  /** Catatan kas & Pembelian Barang sebelum periode, dijumlahkan database (Log Q-439); lihat `CashFlowInput`. */
  openingEntries?: CashFlowInput['openingEntries'];
  openingPurchases?: CashFlowInput['openingPurchases'];
  /** Uang Masuk penjualan & pembayaran hutang di periode, dijumlahkan database (Log Q-439). */
  periodIn?: CashIn;
  purchases: readonly PurchaseRow[];
  entries: readonly CashEntry[];
  /** Riwayat Sesuaikan Stok di dalam periode. */
  adjustments: readonly AdjustmentRow[];
}

export interface Report {
  summary: SalesSummary;
  days: { date: string; summary: SalesSummary }[];
  products: ProductSold[];
  profit: ProfitLoss;
  /** Bagian Beban Operasional: Catat Pengeluaran berkategori beban dan Biaya QRIS (MDR) (Q-194 f). */
  expenses: { entries: number; qrisFee: number };
  cash: ReturnType<typeof cashFlow>;
}

/** Semua angka halaman Laporan untuk periode [from, to). */
export function buildReport(src: ReportSource, from: Date, to: Date): Report {
  const summary = totalsSummary(src.sales);
  const qrisFee = (src.periodIn ?? cashIn(src.transactions, src.payments, from, to)).mdr;
  const entries = operatingExpense(src.entries, from, to);
  return {
    summary,
    days: totalsPerDay(src.sales),
    products: totalsProducts(src.sales),
    profit: profitLoss({ sales: summary.sales, hpp: summary.hpp, operatingExpense: entries + qrisFee, adjustments: src.adjustments }),
    expenses: { entries, qrisFee },
    // Pembelian Barang dari akun yang dicatat di setiap Barang Masuk (Log Q-319)
    cash: cashFlow({ transactions: src.transactions, payments: src.payments, purchases: src.purchases, entries: src.entries, openingIn: src.openingIn, openingEntries: src.openingEntries, openingPurchases: src.openingPurchases, periodIn: src.periodIn }, from, to),
  };
}

/** Satuan batang grafik Penjualan, dipilih dari panjang periode (Log Q-200). */
export type ChartUnit = 'hari' | 'minggu' | 'bulan' | 'tahun';

/** Satu batang: rentang tanggalnya (sudah dipotong ke periode), penjualan, label di bawah batang, dan judul saat dipilih. */
export interface ChartBar {
  key: string;
  sales: number;
  /** Label pendek di bawah batang: "10", "3 Nov", "Nov", "2025". */
  short: string;
  /** Judul lengkap saat batang dipilih: "Selasa, 10 November 2026", "Minggu 3–9 Nov", "November 2026", "Tahun 2025". */
  title: string;
}

/** Batas satuan (jumlah hari periode): sampai 31 hari per hari, sampai 13 minggu per minggu, sampai 2 tahun per bulan. */
export const CHART_LIMITS = { hari: 31, minggu: 92, bulan: 731 } as const;

const addDays = (date: Date, days: number) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
const BULAN_PENDEK = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

/** Awal satuan berikutnya setelah `d`: besok, Senin depan (minggu mulai Senin, sama dengan Minggu ini), tanggal 1 bulan depan, 1 Januari tahun depan. */
function nextStart(bucketStart: Date, unit: ChartUnit): Date {
  if (unit === 'hari') return addDays(bucketStart, 1);
  if (unit === 'minggu') return addDays(bucketStart, 7 - ((bucketStart.getDay() + 6) % 7));
  if (unit === 'bulan') return new Date(bucketStart.getFullYear(), bucketStart.getMonth() + 1, 1);
  return new Date(bucketStart.getFullYear() + 1, 0, 1);
}

/**
 * Deret grafik Penjualan (Log Q-199, Q-200): periode sampai 31 hari per HARI; lebih panjang batangnya terlalu tipis, jadi
 * dikelompokkan per MINGGU (sampai 13 minggu), per BULAN (sampai 2 tahun), lalu per TAHUN. Setiap satuan di rentang
 * [from, to) ikut tampil, termasuk yang tanpa penjualan (Rp0), supaya masa sepi terlihat. Satuan pertama/terakhir
 * dipotong ke periode (mis. minggu yang baru berjalan). null bila periode hanya sehari (cukup angka Total penjualan).
 */
export function salesSeries(days: readonly { date: string; summary: SalesSummary }[], from: Date, to: Date): { unit: ChartUnit; bars: ChartBar[] } | null {
  const dayCount = Math.round((to.getTime() - from.getTime()) / 86_400_000);
  if (dayCount <= 1) return null;
  const unit: ChartUnit = dayCount <= CHART_LIMITS.hari ? 'hari' : dayCount <= CHART_LIMITS.minggu ? 'minggu' : dayCount <= CHART_LIMITS.bulan ? 'bulan' : 'tahun';
  const bars: ChartBar[] = [];
  // Periode melewati pergantian tahun: label bulan diberi tahun ("Des 2025", "Jan 2026") supaya tidak tertukar
  const manyYears = from.getFullYear() !== addDays(to, -1).getFullYear();
  for (let start = new Date(from); start < to;) {
    const next = nextStart(start, unit);
    const end = next < to ? next : to;
    const last = addDays(end, -1);
    let sales = 0;
    // Penjualan per hari (kunci "YYYY-MM-DD") dijumlah ke satuannya; kunci teks bisa dibandingkan langsung karena berformat tetap
    for (const day of days) if (day.date >= dayKey(start) && day.date <= dayKey(last)) sales += day.summary.sales;
    // Satuan utuh ditulis ringkas ("November 2026"); yang terpotong periode ditulis rentangnya ("1–10 November 2026")
    const whole =
      dayKey(start) === dayKey(new Date(start.getFullYear(), unit === 'tahun' ? 0 : start.getMonth(), 1)) && dayKey(end) === dayKey(nextStart(start, unit));
    const title =
      unit === 'hari'
        ? formatTanggalPanjang(start)
        : unit === 'minggu'
          ? `Minggu ${shortRange(start, last)}`
          : whole
            ? unit === 'bulan'
              ? `${BULAN[start.getMonth()]} ${start.getFullYear()}`
              : `Tahun ${start.getFullYear()}`
            : rangeText(start, end);
    const short =
      unit === 'hari'
        ? String(start.getDate())
        : unit === 'minggu'
          ? `${start.getDate()} ${BULAN_PENDEK[start.getMonth()]}`
          : unit === 'bulan'
            ? `${BULAN_PENDEK[start.getMonth()]}${manyYears ? ` ${start.getFullYear()}` : ''}`
            : String(start.getFullYear());
    bars.push({ key: dayKey(start), sales, short, title });
    start = next;
  }
  return { unit, bars };
}
