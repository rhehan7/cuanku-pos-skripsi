/**
 * Alat pratinjau (bukan bagian aplikasi): data contoh tahun-tahun sebelumnya untuk mencoba Laporan periode panjang
 * (grafik per bulan/tahun) dan daftar tahun di Pilih Periode (pemilik 11/11/2026, Log Q-200), tanpa menunggu data asli.
 * Dibuat lewat jalur simpan yang sama dengan aplikasi (`recordSale`, `addCashEntry`), jadi stok, HPP, dan nomor TRX tetap
 * benar. Satu file untuk HP dan web: `@/db/transaksi` dan `@/db/catatan-kas` otomatis memakai versi `.web` di browser.
 */
import { cartTotals, type CartDraft } from '@/domain/keranjang';
import { quickCash } from '@/domain/pembayaran';
import { cartSaleLines } from '@/domain/simpan-transaksi';
import { addCashEntry, cancelCashEntry, cashEntriesBetween } from '@/db/catatan-kas';
import { loadPriceSettings } from '@/db/pengaturan';
import { getProduct, listProducts } from '@/db/produk';
import { cancelSale, recordSale } from '@/db/transaksi';
import { searchTransactions } from '@/db/transaksi-baca';
import { twoDigits as two } from '@/domain/tanggal';

/** Bulan (0 = Januari) yang diberi transaksi contoh di setiap tahun lampau; dua transaksi per bulan. */
const MONTHS = [0, 2, 4, 6, 8, 10, 11];

/**
 * Isi 2 tahun sebelum tahun ini: Modal Awal di 2 Januari tahun pertama, transaksi tunai di beberapa bulan, dan
 * pengeluaran Listrik & Air setiap bulan bertransaksi. Hasil = { transaksi, catatan } yang tersimpan; 0 transaksi bila
 * belum ada produk berstok (isi produk contoh dulu).
 */
export function seedPastYears(now = new Date()): { sales: number; entries: number } {
  const products = listProducts().filter((p) => p.stock > 0);
  if (!products.length) return { sales: 0, entries: 0 };
  const settings = loadPriceSettings();
  const first = now.getFullYear() - 2;
  let sales = 0;
  let entries = 0;
  if (addCashEntry({ kind: 'PEMASUKAN', category: 'MODAL_AWAL', account: 'TUNAI', amount: 5_000_000, date: new Date(first, 0, 2, 8), note: '' }).ok) entries++;
  [first, first + 1].forEach((year, y) => {
    MONTHS.forEach((month, m) => {
      for (const day of [5, 18]) {
        const when = new Date(year, month, day, 10 + (day % 5), 15);
        // Produk bergiliran (stok tidak habis di satu produk); berat ¼ kg, pcs 1 saja supaya stok sekarang tetap cukup
        const p = products[(y * 31 + m * 3 + day) % products.length];
        const cart: CartDraft = { items: [{ productId: p.id, qty: p.unit === 'kg' ? 250 : 1, mode: settings.defaultMode }], updatedAt: when.toISOString() };
        const sale = cartSaleLines(cart, getProduct);
        if (!sale) continue;
        const total = cartTotals(sale.lines, settings).total;
        if (recordSale(cart, { method: 'TUNAI', received: quickCash(total)[0] ?? total }, when).ok) sales++;
      }
      if (
        addCashEntry({
          kind: 'PENGELUARAN',
          category: 'LISTRIK_AIR',
          account: 'TUNAI',
          amount: 150_000 + m * 10_000,
          date: new Date(year, month, 25, 9),
          note: '',
        }).ok
      )
        entries++;
    });
  });
  return { sales, entries };
}

/**
 * Kebalikan `seedPastYears` untuk pratinjau: semua transaksi dan catatan kas yang masih Valid dengan tanggal SEBELUM
 * 1 Januari tahun ini dibatalkan lewat jalur batal yang sama dengan aplikasi (stok & Nilai Persediaan kembali tepat,
 * uang keluar dari Laporan). Data tetap tersimpan sebagai Dibatalkan (aturan siap sinkronisasi: tidak dihapus).
 * Aplikasi baru dipakai sejak 2026, jadi data sebelum tahun ini di HP pratinjau adalah data contoh.
 */
export function cancelPastYears(now = new Date()): { sales: number; entries: number } {
  const yearStart = new Date(now.getFullYear(), 0, 1);
  const lastDay = new Date(now.getFullYear() - 1, 11, 31);
  const key = (d: Date) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
  // Rentang lebar ke belakang (tahun 2000) sampai 31 Desember tahun lalu
  const rows = searchTransactions({ period: 'pilih', custom: { start: '2000-01-01', end: key(lastDay) }, query: '', status: 'VALID' }, now, 100_000);
  let sales = 0;
  for (const r of rows) if (cancelSale(r.id, 'Data contoh pratinjau')) sales++;
  let entries = 0;
  for (const e of cashEntriesBetween(new Date(2000, 0, 1), yearStart)) if (e.status === 'VALID' && cancelCashEntry(e.id)) entries++;
  return { sales, entries };
}
