/**
 * Hitungan Keranjang (T-05) dan Pembayaran (T-06) yang tidak bergantung tampilan (Fitur 2 §2.3, §2.6, E.4). Uang selalu
 * bilangan bulat Rupiah. Murni tanpa UI; dipakai halaman Keranjang dan Pembayaran saat dibuat.
 */
import { digitsReached } from './harga';
import { formatRupiah } from './rupiah';

/** Tunai: Kembalian = Uang Diterima − Total; selama uang kurang, tombol simpan nonaktif dengan kekurangannya (§2.6). */
export interface CashResult {
  /** Uang Diterima ≥ Total: kembalian (boleh 0 = uang pas). Kurang: null. */
  change: number | null;
  /** Kekurangan (Total − Uang Diterima) bila uang kurang, selain itu 0. */
  shortBy: number;
}

export function cashPayment(total: number, received: number): CashResult {
  return received >= total ? { change: received - total, shortBy: 0 } : { change: null, shortBy: total - received };
}

/** Alasan di bawah [Simpan Transaksi] yang nonaktif (Log Q-02): "Uang diterima masih kurang Rp7.500". */
export function cashShortMessage(shortBy: number): string {
  return `Uang diterima masih kurang ${formatRupiah(shortBy)}`;
}

/**
 * Biaya MDR QRIS (§2.6): nominal × persentase MDR, dibulatkan ke rupiah utuh terdekat, setengah rupiah ke atas
 * (Rp57.500 × 0,3% = Rp172,5 → Rp173). Persentase maksimal 2 desimal (Keypad persen U-02), jadi dihitung dalam
 * per-sepuluh-ribu (0,3% = 30) supaya tidak ada galat pecahan desimal komputer (172,4999… yang terbulatkan ke bawah).
 */
export function mdrFee(amount: number, percent: number): number {
  if (amount <= 0 || percent <= 0) return 0;
  const perTenThousand = Math.round(percent * 100);
  return Math.floor((amount * perTenThousand + 5000) / 10000);
}

/**
 * Hutang (§2.6): Dibayar sekarang opsional (kosong/0 = seluruh Total jadi hutang) dan harus kurang dari Total, karena
 * dibayar penuh berarti bukan hutang. Sisa hutang = Total − Dibayar sekarang.
 */
export interface DebtResult {
  /** Dibayar sekarang < Total (atau 0). */
  valid: boolean;
  remaining: number;
}

export function debtPayment(total: number, paidNow: number): DebtResult {
  const paid = Math.max(0, paidNow);
  return { valid: paid < total, remaining: Math.max(0, total - paid) };
}

/**
 * Keterangan kecil di bawah Subtotal, mode pembulatan Per item (§2.3): jumlah selisih pembulatan semua item, "+" bila
 * naik, "−" bila turun (hanya arah Ke terdekat). Tidak muncul bila 0 (null). Bukan baris hitungan.
 */
export function roundingNote(itemRounding: number): string | null {
  if (itemRounding === 0) return null;
  return `termasuk pembulatan ${itemRounding > 0 ? '+' : '−'}${formatRupiah(Math.abs(itemRounding))}`;
}

/** Pecahan untuk membulatkan Total ke nominal tombol cepat (uang kertas Rp5.000 ke atas). */
const NOTES = [5000, 10000, 20000, 50000, 100000];
/** Semua pecahan uang (besar ke kecil), untuk menyusun nominal seperti pembeli membayar: lembar terbesar dulu. */
const ALL_NOTES = [100000, 50000, 20000, 10000, 5000, 2000, 1000];

/** Lembar terkecil saat `amount` disusun dari pecahan terbesar dulu (mis. 180.000 = 100+50+20+10 → 10.000). */
function smallestNote(amount: number): number {
  let rest = amount;
  let smallest = 0;
  for (const note of ALL_NOTES) {
    if (rest >= note) {
      smallest = note;
      rest %= note;
    }
  }
  return smallest;
}

/**
 * Tombol cepat Uang Diterima (§2.6 [A], diperbaiki pemilik 08/11/2026, Log Q-133, Q-137): Uang Pas (= Total) + paling
 * banyak tiga nominal di atas Total yang masuk akal dibayar pembeli. Kandidat = Total dibulatkan ke atas ke kelipatan Rp5.000,
 * Rp10.000, Rp20.000, Rp50.000, Rp100.000 (dan kelipatan Rp100.000 berikutnya). Nominal hanya ditawarkan bila tidak ada
 * lembar yang sia-sia: tanpa lembar terkecilnya, uangnya sudah kurang dari Total. Contoh Total Rp168.500: Rp180.000
 * (= 100+50+20+10) ditolak karena tanpa Rp10.000 pun sudah cukup (Rp170.000); hasilnya Rp170.000 dan Rp200.000.
 * Total yang hanya masuk akal dibayar pas atau dengan satu lembar (mis. Rp95.000 → Rp100.000) memberi kurang dari dua.
 */
export function quickCash(total: number): number[] {
  if (total <= 0) return [];
  const roundUps = NOTES.map((note) => Math.floor(total / note + 1) * note);
  const hundreds = [1, 2].map((step) => (Math.floor(total / 100000) + step) * 100000);
  const valid = [...new Set([...roundUps, ...hundreds])].filter((a) => a > total && a - smallestNote(a) < total).sort((a, b) => a - b);
  const picked = valid.slice(0, 2);
  // Nominal ketiga (pemilik 08/11/2026, Log Q-137): pecahan bulat Rp50.000 / kelipatannya di atas dua nominal pertama,
  // mis. Total Rp36.000 → Rp40.000, Rp50.000, Rp100.000. Hanya bila masuk akal (tanpa lembar sia-sia); bila tidak ada,
  // tombolnya tidak ditampilkan
  const last = picked.at(-1) ?? total;
  const round = [1, 2].map((step) => (Math.floor(last / 50000) + step) * 50000).find((a) => a > last && a - smallestNote(a) < total);
  return round ? [...picked, round] : picked;
}

/**
 * Kembalian tidak wajar (pengaman vital, Log Q-101 e): Rp100.000 atau lebih berarti pembeli bisa membayar dengan satu
 * lembar Rp100.000 lebih sedikit, jadi kemungkinan Uang Diterima salah ketik nol (mis. 1.000.000 maksudnya 100.000).
 * Kalimat konfirmasinya; null = wajar.
 */
export const CHANGE_CHECK_FROM = 100000;
export function unusualChange(total: number, received: number): string | null {
  const change = received - total;
  if (change < CHANGE_CHECK_FROM) return null;
  return `Uang diterima ${formatRupiah(received)} untuk Total ${formatRupiah(total)}, jadi kembalian ${formatRupiah(change)}. Mungkin ada angka nol yang kelebihan.`;
}

/**
 * Keterangan di bawah kolom Uang Diterima (Log Q-132, aturan sama dengan kolom harga Q-96): selama masih diketik, "belum
 * cukup" baru tampil bila jumlah digitnya sudah sama dengan Total (mis. "3" dari 36.000 belum dianggap selesai, jadi
 * tidak langsung merah); setelah keypad ditutup selalu tampil. Kosong = belum diisi, tanpa keterangan. Angka kekurangan
 * dan kembalian tidak diulang (sudah di baris "Masih kurang" / "Kembalian" tepat di bawahnya). Angka tidak wajar =
 * kembalian Rp100.000 atau lebih (lihat unusualChange); aturan "10 kali lipat" kolom harga tidak dipakai karena membayar
 * Rp5.000 dengan selembar Rp100.000 itu wajar.
 */
export function cashFieldNote(total: number, received: number, typing: boolean): { text: string; error: boolean } | null {
  if (received <= 0) return null;
  if (received < total) {
    // Satu baris (singkat) supaya baris Masih kurang/Kembalian tetap terlihat di atas keypad di layar pendek (Log Q-134)
    return !typing || digitsReached(received, total) ? { text: 'Uang diterima belum cukup.', error: true } : null;
  }
  // Kembalian besar: diingatkan di sini, dan dikonfirmasi lagi saat [Simpan Transaksi] (unusualChange)
  if (received - total >= CHANGE_CHECK_FROM) return { text: 'Kembalian sangat besar. Cek angka nolnya.', error: false };
  return null;
}

/**
 * Hutang (§2.6): keterangan di bawah "Dibayar sekarang". Harus kurang dari Total (dibayar penuh berarti bukan hutang);
 * angka yang melebihi langsung dijelaskan saat diketik (perbandingan "lebih besar", jadi tidak perlu menunggu digit sama
 * seperti aturan Q-96). Kosong/0 = seluruh Total jadi hutang, tanpa keterangan.
 */
export function debtPaidNote(total: number, paidNow: number): string | null {
  return paidNow > 0 && paidNow >= total ? 'Harus kurang dari Total. Kalau dibayar penuh, pilih Tunai.' : null;
}

/** Alasan [Simpan sebagai Hutang] belum bisa ditekan; null = boleh. */
export function debtSaveBlocked(hasCustomer: boolean, total: number, paidNow: number): string | null {
  if (!hasCustomer) return 'Pilih pelanggan dulu. Hutang wajib memakai nama pelanggan.';
  return debtPaidNote(total, paidNow);
}
