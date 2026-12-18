/**
 * Periode Loyalitas (Fitur 5 §5.2, §5.4): status, validasi tanggal, Tanggal Mulai berikutnya, nama otomatis, dan aturan
 * transaksi terkunci. Hanya aturan yang sudah pasti di spesifikasi [D][K][BARU]; murni tanpa UI dan database.
 * Belum di sini (menunggu pemilik): tanggal hitung transaksi hutang untuk Total Pembelian & Jumlah Transaksi (Log Q-210),
 * Tanggal Mulai terkunci atau bisa diubah (Q-211, aturan "berurutan" tetap dicek di sini apa pun pilihannya), urutan
 * Data Pelanggan (Q-212).
 *
 * Tanggal periode disimpan sebagai tanggal-hari "YYYY-MM-DD" (waktu lokal HP, sama dengan tanggal transaksi di Laporan,
 * §E "satu cara menentukan tanggal"), jadi perbandingan teks biasa sudah benar dan tidak terganggu jam/zona waktu.
 * Tanggal Mulai dan Tanggal Selesai sama-sama ikut periode (inklusif).
 */
import { shortRange } from './kalender';
import { dayKey, parseDayKey, periodCaption } from './laporan-halaman';

export interface LoyaltyPeriod {
  id: string;
  name: string;
  /** Tanggal Mulai "YYYY-MM-DD", termasuk. */
  start: string;
  /** Tanggal Selesai "YYYY-MM-DD", termasuk. */
  end: string;
}

export type PeriodStatus = 'BELUM_DIMULAI' | 'AKTIF' | 'SELESAI';

export const PERIOD_STATUS_LABEL: Record<PeriodStatus, string> = {
  BELUM_DIMULAI: 'Belum Dimulai',
  AKTIF: 'Aktif',
  SELESAI: 'Selesai',
};

/** Status dari tanggal hari ini (§5.2): sebelum Tanggal Mulai = Belum Dimulai, sesudah Tanggal Selesai = Selesai. */
export function periodStatus(period: Pick<LoyaltyPeriod, 'start' | 'end'>, today: Date): PeriodStatus {
  const now = dayKey(today);
  if (now < period.start) return 'BELUM_DIMULAI';
  if (now > period.end) return 'SELESAI';
  return 'AKTIF';
}

/**
 * Kalimat rentang periode seperti keterangan periode di Laporan (pemilik 17/11/2026, Log Q-252): "Dari tanggal 13 sampai
 * 19 November 2026", bukan hanya "13–19 Nov". Dipakai di atas Data Pelanggan dan Detail Pelanggan.
 */
export const periodSentence = (period: Pick<LoyaltyPeriod, 'start' | 'end'>) => {
  const a = parseDayKey(period.start);
  const b = parseDayKey(period.end);
  return a && b ? periodCaption(a, new Date(b.getFullYear(), b.getMonth(), b.getDate() + 1)) : `${period.start} – ${period.end}`;
};

/** "21 Mar 2026 – 20 Mar 2027" dari tanggal-hari periode (ringkas, mis. di daftar pilihan periode). */
export const periodRangeText = (period: Pick<LoyaltyPeriod, 'start' | 'end'>) => {
  const a = parseDayKey(period.start);
  const b = parseDayKey(period.end);
  return a && b ? shortRange(a, b) : `${period.start} – ${period.end}`;
};

/**
 * Periode yang dibuka saat menu Loyalitas dibuka (pemilik 17/11/2026, Log Q-242: langsung ke Data Pelanggan): periode
 * Aktif; tanpa itu periode Belum Dimulai terdekat; tanpa itu periode Selesai terakhir; tidak ada periode = null.
 * `periods` urut Tanggal Mulai.
 */
export function defaultPeriod<P extends Pick<LoyaltyPeriod, 'start' | 'end'>>(periods: readonly P[], today: Date): P | null {
  const withStatus = (status: PeriodStatus) => periods.filter((period) => periodStatus(period, today) === status);
  return withStatus('AKTIF')[0] ?? withStatus('BELUM_DIMULAI')[0] ?? withStatus('SELESAI').at(-1) ?? null;
}

/** Tanggal-hari sesudahnya ("2027-03-20" → "2027-03-21"); Date lokal menangani akhir bulan / tahun kabisat. */
export function nextDay(key: string): string {
  const [year, month, dayOfMonth] = key.split('-').map(Number);
  return dayKey(new Date(year, month - 1, dayOfMonth + 1));
}

/** Periode yang selesai paling akhir (acuan periode berikutnya), atau null bila belum ada periode. */
function latest(periods: readonly Pick<LoyaltyPeriod, 'end'>[]) {
  return periods.reduce<Pick<LoyaltyPeriod, 'end'> | null>((a, period) => (a === null || period.end > a.end ? period : a), null);
}

/**
 * Tanggal Mulai otomatis untuk periode baru (§5.4 [BARU]): sehari setelah periode terakhir selesai. null = belum ada
 * periode, jadi Tanggal Mulai bebas dipilih (boleh tanggal lampau, §5.2).
 */
export function nextPeriodStart(periods: readonly Pick<LoyaltyPeriod, 'end'>[]): string | null {
  const last = latest(periods);
  return last ? nextDay(last.end) : null;
}

/**
 * Nama otomatis dari tahun (§5.4, contoh "Periode Loyalitas 2026/2027"); periode di dalam satu tahun → satu tahun saja.
 * Tetap bisa diubah owner.
 */
export function defaultPeriodName(start: string, end: string): string {
  const a = start.slice(0, 4);
  const b = end.slice(0, 4);
  return `Periode Loyalitas ${a === b ? a : `${a}/${b}`}`;
}

/**
 * Masalah tanggal periode baru/diubah (§5.2, §5.4), dicek berurutan; null = boleh disimpan.
 * - TANGGAL_TIDAK_VALID: Tanggal Mulai harus sebelum Tanggal Selesai (§5.2 "harus sebelum"; periode satu hari ditolak).
 * - BERTABRAKAN: rentang beririsan dengan periode lain (inklusif: selesai 20 Mar dan mulai 20 Mar = bertabrakan).
 * - TIDAK_BERURUTAN [BARU]: periode baru wajib mulai tepat sehari setelah periode terakhir selesai (tanpa celah). Hanya
 *   untuk periode yang dibuat sesudah periode terakhir; mengubah periode yang sudah ada (`editingId`) hanya dicek dua
 *   aturan di atas, karena aturan ubah tanggal per status (Belum Dimulai bisa diedit) dirinci saat halamannya dibuat.
 * `others` = semua periode tersimpan (yang diarsipkan juga, karena tetap ada di Arsip dan tetap menghitung transaksinya).
 */
export type PeriodProblem = 'TANGGAL_TIDAK_VALID' | 'BERTABRAKAN' | 'TIDAK_BERURUTAN';

export function periodProblem(
  candidate: Pick<LoyaltyPeriod, 'start' | 'end'>,
  others: readonly LoyaltyPeriod[],
  editingId?: string,
): PeriodProblem | null {
  if (candidate.start >= candidate.end) return 'TANGGAL_TIDAK_VALID';
  const rest = others.filter((other) => other.id !== editingId);
  // Dua rentang inklusif beririsan bila masing-masing mulai sebelum (atau pada) akhir yang lain
  if (rest.some((period) => candidate.start <= period.end && period.start <= candidate.end)) return 'BERTABRAKAN';
  if (editingId === undefined) {
    const start = nextPeriodStart(rest);
    if (start !== null && candidate.start !== start) return 'TIDAK_BERURUTAN';
  }
  return null;
}

/** Periode yang memuat tanggal-hari itu, atau null (tidak ada periode, atau di luar semua periode). */
export function periodOf<P extends Pick<LoyaltyPeriod, 'start' | 'end'>>(day: string, periods: readonly P[]): P | null {
  return periods.find((period) => period.start <= day && day <= period.end) ?? null;
}

/**
 * Transaksi terkunci (§5.2, Fitur 2 "Transaksi terkunci"): jika dan hanya jika tanggal transaksinya berada di periode
 * berstatus Selesai, dan Loyalitas aktif (dimatikan lewat CMS → tidak ada yang terkunci). Terkunci = Edit/Batalkan tidak
 * tersedia; pembayaran hutang tetap boleh (catatan baru, bukan perubahan transaksi), jadi tidak dicek di sini.
 */
export function isTransactionLocked(txDate: Date, periods: readonly Pick<LoyaltyPeriod, 'start' | 'end'>[], loyaltyOn: boolean, today: Date): boolean {
  if (!loyaltyOn) return false;
  const period = periodOf(dayKey(txDate), periods);
  return period !== null && periodStatus(period, today) === 'SELESAI';
}

/**
 * Periode yang bisa diubah (§5.2, diperluas pemilik 19/11/2026, Log Q-318): hanya periode TERAKHIR (periode berikutnya
 * mulai tepat sehari setelahnya, jadi mengubah periode di tengah merusak urutan), yang Belum Dimulai atau sedang Aktif.
 * Periode Selesai tidak bisa diubah (transaksinya sudah terkunci).
 */
export function canEditPeriod(period: Pick<LoyaltyPeriod, 'id' | 'start' | 'end'>, periods: readonly Pick<LoyaltyPeriod, 'id'>[], today: Date): boolean {
  const status = periodStatus(period, today);
  return periods.at(-1)?.id === period.id && (status === 'BELUM_DIMULAI' || status === 'AKTIF');
}

/**
 * Aturan tambahan mengubah periode yang sedang Aktif (Log Q-318): Tanggal Mulai TERKUNCI (mengubahnya memindahkan
 * transaksi yang sudah terhitung keluar/masuk periode, jadi hasil pelanggan berubah diam-diam), dan Tanggal Selesai baru
 * paling cepat hari ini (mengakhiri hari ini boleh; sebelum hari ini mengubah hasil yang sudah tercatat). null = boleh.
 */
export type ActiveEditProblem = 'MULAI_TERKUNCI' | 'SELESAI_SEBELUM_HARI_INI';
export function activeEditProblem(original: Pick<LoyaltyPeriod, 'start'>, next: Pick<LoyaltyPeriod, 'start' | 'end'>, today: Date): ActiveEditProblem | null {
  if (next.start !== original.start) return 'MULAI_TERKUNCI';
  if (next.end < dayKey(today)) return 'SELESAI_SEBELUM_HARI_INI';
  return null;
}

/**
 * Periode yang dibuat SESUDAH periode ini (pemilik 19/11/2026, Log Q-320): selama masih ada, periode ini belum bisa
 * diubah (urutan periode tanpa celah); user diminta menghapus periode sesudahnya dulu, mulai dari yang terakhir.
 */
export function laterPeriods<P extends Pick<LoyaltyPeriod, 'id' | 'start' | 'end'>>(reference: Pick<LoyaltyPeriod, 'end'>, periods: readonly P[]): P[] {
  return periods.filter((period) => period.start > reference.end);
}

/** ✏ ditampilkan untuk periode Belum Dimulai atau Aktif (Selesai tidak bisa diubah; transaksinya sudah terkunci). */
export function showEditPeriod(period: Pick<LoyaltyPeriod, 'start' | 'end'>, today: Date): boolean {
  const status = periodStatus(period, today);
  return status === 'BELUM_DIMULAI' || status === 'AKTIF';
}

/**
 * Hapus periode (Log Q-320): hanya periode TERAKHIR yang Belum Dimulai, jadi belum ada transaksi yang dihitung di
 * dalamnya dan urutan periode lain tidak terputus. Disimpan sebagai arsip (archived_at), tidak dihapus dari database.
 */
export function canDeletePeriod(period: Pick<LoyaltyPeriod, 'id' | 'start' | 'end'>, periods: readonly Pick<LoyaltyPeriod, 'id'>[], today: Date): boolean {
  return periods.at(-1)?.id === period.id && periodStatus(period, today) === 'BELUM_DIMULAI';
}
