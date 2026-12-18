/**
 * Riwayat Transaksi (T-12, Fitur 2 §2.8): periode, filter, pengelompokan per hari, label baris, dan ringkasan. Murni
 * tanpa UI dan database. Tanggal memakai jam HP (hari kalender setempat, bukan UTC), sama dengan nomor TRX.
 */
import { formatAngka } from './jumlah';
import { formatRupiah } from './rupiah';
import { formatTanggalPanjang, twoDigits as two } from './tanggal';

/**
 * Periode: versi usulan (Hari ini, Kemarin, 7 hari, Bulan ini), versi spesifikasi (Hari Ini, Minggu Ini, Bulan Ini), dan
 * "Pilih periode" (kalender L-02, tanggal di `HistoryFilter.custom`; pemilik 10/11/2026, Log Q-197 g).
 */
/**
 * Periode Riwayat. `periode-aktif` = periode Loyalitas yang Aktif (pemilik 18/11/2026, Log Q-279), sama dengan Laporan:
 * rentangnya ikut disimpan di `custom` (Tanggal Mulai s.d. Tanggal Selesai periode itu), jadi dihitung seperti periode pilihan.
 */
export type PeriodKey = 'hari-ini' | 'kemarin' | '7-hari' | 'minggu-ini' | 'bulan-ini' | 'periode-aktif' | 'pilih';

/** Rentang waktu [from, to): dari awal hari pertama sampai awal hari setelah hari terakhir (jam HP). */
export function periodRange(key: PeriodKey, now: Date): { from: Date; to: Date } {
  const day = (offset: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
  switch (key) {
    // "Pilih periode" / "Periode aktif" tanpa tanggal (lihat filterRange) dianggap Hari ini
    case 'pilih':
    case 'periode-aktif':
    case 'hari-ini':
      return { from: day(0), to: day(1) };
    case 'kemarin':
      return { from: day(-1), to: day(0) };
    case '7-hari':
      // Hari ini + 6 hari sebelumnya
      return { from: day(-6), to: day(1) };
    case 'minggu-ini': {
      // Minggu dimulai hari Senin (kebiasaan di Indonesia); getDay(): Minggu = 0
      const sinceMonday = (now.getDay() + 6) % 7;
      return { from: day(-sinceMonday), to: day(1) };
    }
    case 'bulan-ini':
      return { from: new Date(now.getFullYear(), now.getMonth(), 1), to: day(1) };
  }
}

/** Filter daftar. `show` = baris pilihan "Tampilkan" versi usulan; `status`/`method`/`payment` = dropdown versi spesifikasi. */
export interface HistoryFilter {
  period: PeriodKey;
  /** Periode pilihan / periode aktif: Tanggal Mulai & Tanggal Akhir sebagai "YYYY-MM-DD" (filter bisa di-JSON-kan). */
  custom?: { start: string; end: string } | null;
  query: string;
  status?: 'VALID' | 'DIBATALKAN';
  method?: 'TUNAI' | 'QRIS' | 'HUTANG';
  payment?: 'LUNAS' | 'BELUM_LUNAS';
}

/** Versi usulan: [Semua] [Belum lunas] [Dibatalkan] → filter yang sama dengan dropdown spesifikasi. */
export function showFilter(show: 'semua' | 'belum-lunas' | 'dibatalkan'): Pick<HistoryFilter, 'status' | 'method' | 'payment'> {
  if (show === 'belum-lunas') return { status: 'VALID', method: 'HUTANG', payment: 'BELUM_LUNAS' };
  if (show === 'dibatalkan') return { status: 'DIBATALKAN' };
  return {};
}

/** Baris riwayat (ringkas, tanpa item). */
export interface HistoryRow {
  id: string;
  number: string;
  createdAt: Date;
  customerName: string | null;
  total: number;
  status: 'VALID' | 'DIBATALKAN';
  paymentMethod: 'TUNAI' | 'QRIS' | 'HUTANG';
  paymentStatus: 'LUNAS' | 'BELUM_LUNAS';
}

/**
 * Bentuk baku untuk mencocokkan nomor transaksi: huruf besar, hanya huruf dan angka. "trx-261108-0001", "TRX 261108 0001",
 * dan "trx2611080001" dianggap sama (pemilik 08/11/2026, Log Q-156: user awam sering tidak mengetik tanda "-").
 */
export const numberKey = (text: string) => text.toUpperCase().replace(/[^A-Z0-9]/g, '');

/**
 * Cocok dengan pencarian (§2.8): nama pelanggan (tanpa membedakan huruf besar/kecil) atau nomor transaksi (bentuk baku
 * `numberKey`, jadi tanda "-" dan spasi boleh tidak diketik).
 */
export function matchesQuery(row: Pick<HistoryRow, 'customerName' | 'number'>, query: string): boolean {
  const normalizedQuery = query.trim().toLowerCase();
  if (!normalizedQuery) return true;
  const key = numberKey(normalizedQuery);
  return (!!key && numberKey(row.number).includes(key)) || (row.customerName ?? '').toLowerCase().includes(normalizedQuery);
}

const fromKey = (key: string) => {
  const [year, month, dayOfMonth] = key.split('-').map(Number);
  return new Date(year, month - 1, dayOfMonth);
};

/** Rentang [from, to) filter: periode pilihan / aktif = awal Tanggal Mulai sampai akhir Tanggal Akhir; selain itu periodRange. */
export function filterRange(historyFilter: Pick<HistoryFilter, 'period' | 'custom'>, now: Date): { from: Date; to: Date } {
  if ((historyFilter.period === 'pilih' || historyFilter.period === 'periode-aktif') && historyFilter.custom) {
    const end = fromKey(historyFilter.custom.end);
    return { from: fromKey(historyFilter.custom.start), to: new Date(end.getFullYear(), end.getMonth(), end.getDate() + 1) };
  }
  return periodRange(historyFilter.period, now);
}

/** Cocok dengan filter (dipakai versi web dan test; versi HP menyaring di SQL dengan aturan yang sama). */
export function matchesFilter(row: HistoryRow, historyFilter: HistoryFilter, now: Date): boolean {
  const { from, to } = filterRange(historyFilter, now);
  return (
    row.createdAt >= from &&
    row.createdAt < to &&
    (!historyFilter.status || row.status === historyFilter.status) &&
    (!historyFilter.method || row.paymentMethod === historyFilter.method) &&
    (!historyFilter.payment || row.paymentStatus === historyFilter.payment) &&
    matchesQuery(row, historyFilter.query)
  );
}

/**
 * Label kecil di baris (§2.8): QRIS → "QRIS"; Hutang → "Hutang · Belum lunas" / "Hutang · Lunas"; dibatalkan →
 * "Dibatalkan" (menggantikan label cara bayar). Tunai tanpa label (paling umum).
 */
export function rowLabel(row: Pick<HistoryRow, 'status' | 'paymentMethod' | 'paymentStatus'>): string | null {
  if (row.status === 'DIBATALKAN') return 'Dibatalkan';
  if (row.paymentMethod === 'QRIS') return 'QRIS';
  if (row.paymentMethod === 'HUTANG') return row.paymentStatus === 'LUNAS' ? 'Hutang · Lunas' : 'Hutang · Belum lunas';
  return null;
}

const localDay = (date: Date) => `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;

/** Judul kelompok hari (versi usulan): "Hari ini · Minggu, 8 November 2026", "Kemarin · …", selain itu tanggal panjang. */
export function dayTitle(date: Date, now: Date): string {
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (localDay(date) === localDay(now)) return `Hari ini · ${formatTanggalPanjang(date)}`;
  if (localDay(date) === localDay(yesterday)) return `Kemarin · ${formatTanggalPanjang(date)}`;
  return formatTanggalPanjang(date);
}

/** Daftar baris dengan judul hari di depan setiap hari baru (urutan baris tetap: terbaru di atas). */
export type HistoryItem = { kind: 'day'; key: string; title: string } | { kind: 'row'; key: string; row: HistoryRow };

export function groupByDay(rows: readonly HistoryRow[], now: Date, previous?: HistoryRow): HistoryItem[] {
  const out: HistoryItem[] = [];
  // `previous` = baris terakhir halaman sebelumnya (daftar dibaca bertahap): hari yang sama tidak diberi judul lagi
  let last = previous ? localDay(previous.createdAt) : '';
  for (const row of rows) {
    const key = localDay(row.createdAt);
    if (key !== last) {
      out.push({ kind: 'day', key: `day-${key}`, title: dayTitle(row.createdAt, now) });
      last = key;
    }
    out.push({ kind: 'row', key: row.id, row });
  }
  return out;
}

/** "17:42" (versi usulan, tanggal sudah di judul hari). */
export const timeText = (date: Date) => `${two(date.getHours())}:${two(date.getMinutes())}`;
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
/** "09 Okt · 17:42" (versi spesifikasi). */
export const dateTimeShort = (date: Date) => `${two(date.getDate())} ${MONTH_SHORT[date.getMonth()]} · ${timeText(date)}`;

/**
 * Ringkasan di atas daftar (versi usulan): jumlah transaksi + total uang yang sah, untuk mencocokkan laci saat tutup
 * toko. Transaksi dibatalkan tidak dihitung; bila yang ditampilkan hanya yang dibatalkan, cukup jumlahnya.
 */
export function summaryText(count: number, total: number, onlyCancelled: boolean): string {
  if (onlyCancelled) return `${formatAngka(count)} transaksi dibatalkan`;
  return `${formatAngka(count)} transaksi · ${formatRupiah(total)}`;
}

/** Banyak baris yang dibaca per tahap (daftar panjang dibaca bertahap supaya halaman tetap cepat). */
export const HISTORY_PAGE = 50;
