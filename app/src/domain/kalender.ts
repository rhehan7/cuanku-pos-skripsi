/**
 * Kalender Pilih Periode (L-02, Fitur 3 §3.2): susunan tanggal satu bulan dan pemilihan rentang dengan dua ketukan.
 * Murni tanpa UI. Minggu dimulai Senin (sama dengan Minggu Ini di Riwayat dan Laporan). Jam HP, bukan UTC.
 */

export const NAMA_HARI_PENDEK = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'] as const;
const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

export const monthTitle = (year: number, month: number) => `${BULAN[month]} ${year}`;

/**
 * Tanggal satu bulan dalam baris per minggu (Senin–Minggu); sel di luar bulan = null. Jumlah baris 4–6 sesuai bulannya
 * (tidak selalu 6), supaya tinggi kalender tidak berisi baris kosong.
 */
export function monthGrid(year: number, month: number): (Date | null)[][] {
  const first = new Date(year, month, 1);
  // getDay(): Minggu = 0 → posisi kolom dengan Senin = 0
  const lead = (first.getDay() + 6) % 7;
  const days = new Date(year, month + 1, 0).getDate();
  const cells: (Date | null)[] = [...Array<null>(lead).fill(null)];
  for (let dayOfMonth = 1; dayOfMonth <= days; dayOfMonth++) cells.push(new Date(year, month, dayOfMonth));
  while (cells.length % 7) cells.push(null);
  const weeks: (Date | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

export const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
const startOf = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());

/** Rentang yang sedang dipilih: `end` null = baru Tanggal Mulai yang dipilih. */
export interface DayRange {
  start: Date;
  end: Date | null;
}

/**
 * Ketukan tanggal: ketukan pertama = Tanggal Mulai; ketukan kedua = Tanggal Akhir (bila lebih awal dari Tanggal Mulai,
 * keduanya ditukar, jadi user tidak perlu memulai ulang); ketukan ketiga memulai rentang baru. Mengetuk tanggal yang
 * sama dua kali = rentang satu hari.
 */
export function tapDay(range: DayRange | null, day: Date): DayRange {
  const dayStart = startOf(day);
  if (!range || range.end) return { start: dayStart, end: null };
  return dayStart < range.start ? { start: dayStart, end: range.start } : { start: range.start, end: dayStart };
}

/** Tanggal setelah hari ini tidak bisa dipilih (belum ada data). */
export const isFuture = (day: Date, now: Date) => startOf(day) > startOf(now);

/** Letak tanggal terhadap rentang, untuk warna sel. */
export function dayState(range: DayRange | null, day: Date): 'start' | 'end' | 'single' | 'between' | null {
  if (!range) return null;
  const end = range.end ?? range.start;
  if (sameDay(day, range.start) && sameDay(day, end)) return 'single';
  if (sameDay(day, range.start)) return 'start';
  if (sameDay(day, end)) return 'end';
  return day > range.start && day < end ? 'between' : null;
}

export const NAMA_BULAN_PENDEK = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

/** "28 Okt 2026" (tanpa tahun: "28 Okt"). Satu bentuk tanggal pendek untuk seluruh aplikasi. */
export const formatShortDate = (date: Date, withYear = true) =>
  `${date.getDate()} ${NAMA_BULAN_PENDEK[date.getMonth()]}${withYear ? ` ${date.getFullYear()}` : ''}`;

/**
 * Label ringkas rentang untuk chip / dropdown yang sempit: "10 Nov", "1–10 Nov", "28 Okt – 2 Nov"; tahun ditulis bila
 * rentangnya melewati pergantian tahun ("30 Des 2026 – 2 Jan 2027").
 */
export function shortRange(start: Date, end: Date): string {
  const shortDate = (date: Date, year = false) => formatShortDate(date, year);
  if (sameDay(start, end)) return shortDate(start);
  if (start.getFullYear() !== end.getFullYear()) return `${shortDate(start, true)} – ${shortDate(end, true)}`;
  if (start.getMonth() !== end.getMonth()) return `${shortDate(start)} – ${shortDate(end)}`;
  return `${start.getDate()}–${shortDate(end)}`;
}
