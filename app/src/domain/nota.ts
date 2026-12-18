/**
 * Isi nota (Fitur 2 §2.7): baris-baris nota dari transaksi tersimpan, dipakai pratinjau di Layar Nota (T-10), gambar
 * [Bagikan], dan cetak printer thermal (`notaLayout`, 32/48 kolom; perintah printer di `escpos.ts`). Murni tanpa UI. Angka diambil dari yang
 * dikunci saat simpan (harga normal, hitungan, akhir, diskon), jadi nota yang dicetak ulang tetap sama.
 */
import { formatAngka } from './jumlah';
import type { ProductUnit } from './produk';
import { formatMinusRupiah, formatRupiah } from './rupiah';
import { formatTanggalJam, twoDigits as two } from './tanggal';

/** Bagian transaksi yang dibutuhkan nota (sama dengan transaksi yang dibaca `db/transaksi-baca`). */
export interface NotaTransaction {
  number: string;
  createdAt: Date;
  customer: { name: string } | null;
  status: 'VALID' | 'DIBATALKAN';
  paymentMethod: 'TUNAI' | 'QRIS' | 'HUTANG';
  subtotal: number;
  extraDiscount: number;
  totalRounding: number;
  total: number;
  discount: number;
  cashReceived: number | null;
  changeAmount: number | null;
  items: {
    productName: string;
    unit: ProductUnit;
    qty: number;
    isCustomPrice: boolean;
    normalPrice: number;
    calcPrice: number;
    finalPrice: number;
    itemDiscount: number;
  }[];
  payments: { paidAt: Date; amount: number; method: 'TUNAI' | 'QRIS'; kind: 'DP' | 'CICILAN'; status: 'VALID' | 'DIBATALKAN' }[];
}

export interface NotaOptions {
  /** Nama toko di kepala nota (Pengaturan Toko). */
  storeName: string;
  /** Penutup rata tengah, bawaan "Terima kasih telah berbelanja" (bisa diubah owner di Pengaturan Toko). */
  footer: string;
  /** Sakelar "Tampilkan rincian hemat di nota" (bawaan aktif): baris Harga eceran dan Hemat dari eceran. */
  showSavings: boolean;
}

export const NOTA_FOOTER = 'Terima kasih telah berbelanja';
/** Nama toko bila HP belum diaktifkan dan nama di HP belum diisi (pratinjau; nilai awal edisi skripsi untuk pilot Pak Huri). */
export const FALLBACK_STORE_NAME = 'Toko Kelontong Pak Huri';

/** Pengaturan nota yang tersimpan di HP (db/pengaturan.ts). `name` null = belum diubah pemilik → nama dari CMS. */
export interface NotaSettings {
  name: string | null;
  footer: string;
  showSavings: boolean;
}

/**
 * Nama di kepala nota / pengingat WhatsApp (Log Q-215 A): nama yang diubah pemilik di HP; bila belum pernah diubah, nama
 * toko dari CMS (jadi ikut berubah bila tim Cuanku mengganti nama, sampai pemilik mengisi sendiri); tanpa keduanya, nama
 * pratinjau.
 */
export function notaStoreName(saved: string | null, cmsName: string | null | undefined): string {
  return saved?.trim() || cmsName?.trim() || FALLBACK_STORE_NAME;
}

/** Opsi nota lengkap dari pengaturan HP + nama toko CMS. */
export function notaOptions(settings: NotaSettings, cmsName: string | null | undefined): NotaOptions {
  return { storeName: notaStoreName(settings.name, cmsName), footer: settings.footer, showSavings: settings.showSavings };
}
/** Lebar kertas 58 mm = 32 karakter huruf standar printer thermal. */
export const NOTA_WIDTH = 32;

/**
 * Satu baris nota. `right` = angka rata kanan. `bold`: dicetak tebal (hanya nama toko, Total, Anda hemat: mata pembeli
 * langsung ke tiga hal itu). `indent`: baris tambahan di bawah item (Harga eceran, Diskon), menjorok 2 spasi.
 * `pair`: dua isian pendek (tanggal + nomor) yang tidak boleh terpatah; bila tidak muat sebaris, isian kanan turun ke
 * baris berikutnya (tetap rata kanan), bukan isian kirinya yang terpotong-potong.
 */
export type NotaLine =
  | { kind: 'row'; left: string; right?: string; bold?: boolean; indent?: boolean; center?: boolean; pair?: boolean }
  | { kind: 'rule' }
  | { kind: 'blank' };

const METHOD = { TUNAI: 'Tunai', QRIS: 'QRIS' } as const;

/**
 * Jumlah item di nota: pcs "13 pcs"; berat kg utuh "1 kg", selain itu gram "600 g" / "1.250 g". Pecahan ¼ ½ ¾ tidak
 * dipakai di nota karena huruf pecahan tidak tersedia di semua printer thermal (halaman kode ESC/POS).
 */
export function notaQty(unit: ProductUnit, qty: number): string {
  if (unit === 'pcs') return `${formatAngka(qty)} pcs`;
  return qty % 1000 === 0 ? `${formatAngka(qty / 1000)} kg` : `${formatAngka(qty)} g`;
}

/**
 * Hemat dari eceran satu item (§2.7) = harga normal − harga hitungan; bila harga ditentukan sendiri lebih tinggi dari
 * harga hitungan, = harga normal − harga akhir. Tidak pernah negatif.
 */
export function itemSaving(notaItem: NotaTransaction['items'][number]): number {
  const base = notaItem.isCustomPrice && notaItem.finalPrice > notaItem.calcPrice ? notaItem.finalPrice : notaItem.calcPrice;
  return Math.max(0, notaItem.normalPrice - base);
}

/** Baris-baris nota sesuai §2.7 (urutan: kepala, item, hitungan, pembayaran, blok hemat, penutup). */
export function buildNota(tx: NotaTransaction, opt: NotaOptions): NotaLine[] {
  const lines: NotaLine[] = [];
  const row = (left: string, right?: string, extra: { bold?: boolean; indent?: boolean; center?: boolean; pair?: boolean } = {}) => lines.push({ kind: 'row', left, right, ...extra });

  // Kepala nota: nama toko (tebal, tengah); tanggal kiri + nomor kanan sebaris bila muat (pemilik 08/11/2026, Log Q-146,
  // Q-147: 16 + 15 karakter pas di 32 kolom printer; layar sempit → nomor turun ke baris sendiri); pelanggan di baris
  // sendiri bila ada, berlabel supaya tidak disangka nama kasir
  row(opt.storeName, undefined, { bold: true, center: true });
  row(formatTanggalJam(tx.createdAt), tx.number, { pair: true });
  if (tx.customer) row(`Pelanggan: ${tx.customer.name}`);
  if (tx.status === 'DIBATALKAN') row('*** DIBATALKAN ***', undefined, { center: true });
  lines.push({ kind: 'rule' });

  // Item: di kanan harga sebelum diskon item (harga hitungan), lalu Diskon menjorok di bawahnya, sehingga Subtotal
  // (= jumlah harga akhir) bisa dicocokkan pembeli; Harga eceran ditulis tanpa angka di kolom kanan (bukan angka hitungan)
  let saving = 0;
  for (const notaItem of tx.items) {
    row(`${notaItem.productName} ${notaQty(notaItem.unit, notaItem.qty)}`, formatRupiah(notaItem.finalPrice + notaItem.itemDiscount));
    const itemSavingAmount = itemSaving(notaItem);
    if (opt.showSavings && itemSavingAmount > 0) {
      saving += itemSavingAmount;
      row(`Harga eceran: ${formatRupiah(notaItem.normalPrice)}`, undefined, { indent: true });
    }
    if (notaItem.itemDiscount > 0) row('Diskon', formatMinusRupiah(notaItem.itemDiscount), { indent: true });
  }
  lines.push({ kind: 'rule' });

  // Hitungan: Subtotal sudah setelah diskon item; Diskon tambahan; Pembulatan (mode Per total); Total tebal
  row('Subtotal', formatRupiah(tx.subtotal));
  if (tx.extraDiscount > 0) row('Diskon tambahan', formatMinusRupiah(tx.extraDiscount));
  if (tx.totalRounding !== 0) row('Pembulatan', tx.totalRounding > 0 ? `+${formatRupiah(tx.totalRounding)}` : formatMinusRupiah(-tx.totalRounding));
  row('Total', formatRupiah(tx.total), { bold: true });

  // Pembayaran menurut cara bayar
  if (tx.paymentMethod === 'TUNAI') {
    row('Bayar', formatRupiah(tx.cashReceived ?? tx.total));
    row('Kembalian', formatRupiah(tx.changeAmount ?? 0));
  } else if (tx.paymentMethod === 'QRIS') {
    row('Dibayar QRIS', formatRupiah(tx.total));
  } else {
    // Hutang: setiap pembayaran sah (uang muka saat transaksi; cicilan bertanggal bila nota dicetak ulang), sisa, status
    const valid = tx.payments.filter((payment) => payment.status === 'VALID');
    for (const payment of valid) {
      const when = payment.kind === 'CICILAN' ? ` ${two(payment.paidAt.getDate())}/${two(payment.paidAt.getMonth() + 1)}` : '';
      row(`Dibayar${when} (${METHOD[payment.method]})`, formatRupiah(payment.amount));
    }
    const remaining = Math.max(0, tx.total - valid.reduce((sum, transaction) => sum + transaction.amount, 0));
    row('Sisa hutang', formatRupiah(remaining));
    row(`Status: ${remaining > 0 ? 'Belum lunas' : 'Lunas'}`);
  }

  // Blok hemat: informasi, bukan hitungan; baris bernilai 0 tidak dicetak, blok tidak muncul bila semuanya 0
  const totalSaving = saving + tx.discount;
  if (totalSaving > 0) {
    lines.push({ kind: 'rule' });
    if (saving > 0) row('Hemat dari eceran', formatRupiah(saving));
    if (tx.discount > 0) row('Total diskon', formatRupiah(tx.discount));
    row('Anda hemat', formatRupiah(totalSaving), { bold: true });
  }

  lines.push({ kind: 'blank' });
  row(opt.footer, undefined, { center: true });
  return lines;
}

/** Potong teks panjang di batas kata (kata yang lebih panjang dari baris dipotong paksa). */
function wrap(text: string, width: number): string[] {
  const out: string[] = [];
  let cur = '';
  for (const word of text.split(' ')) {
    let rest = word;
    while (rest.length > width) {
      if (cur) out.push(cur);
      out.push(rest.slice(0, width));
      rest = rest.slice(width);
      cur = '';
    }
    if (!cur) cur = rest;
    else if (cur.length + 1 + rest.length <= width) cur += ` ${rest}`;
    else {
      out.push(cur);
      cur = rest;
    }
  }
  if (cur || !out.length) out.push(cur);
  return out;
}

/** Satu baris cetak lebar tetap; `bold` = dicetak dengan perintah tebal printer. */
export interface NotaPrintLine {
  text: string;
  bold: boolean;
}

/**
 * Nota sebagai baris lebar tetap untuk printer thermal (32 kolom kertas 58 mm, 48 kolom kertas 80 mm, Log Q-187).
 * Angka rata kanan; teks kiri yang terlalu panjang dilanjutkan ke baris berikutnya dan angkanya di baris terakhir.
 * Baris tebal ditulis kapital (TOTAL, ANDA HEMAT, §2.7) dan ditandai `bold` untuk perintah tebal ESC/POS.
 */
export function notaLayout(lines: readonly NotaLine[], width = NOTA_WIDTH): NotaPrintLine[] {
  const out: NotaPrintLine[] = [];
  const push = (bold: boolean, ...texts: string[]) => texts.forEach((text) => out.push({ text, bold }));
  for (const line of lines) {
    if (line.kind === 'rule') push(false, '-'.repeat(width));
    else if (line.kind === 'blank') push(false, '');
    else {
      const bold = !!line.bold;
      const text = bold ? line.left.toUpperCase() : line.left;
      if (line.center) {
        for (const part of wrap(text, width)) push(bold, ' '.repeat(Math.floor((width - part.length) / 2)) + part);
        continue;
      }
      // Baris menjorok: dipotong 2 kolom lebih sempit, lalu setiap potongannya diberi 2 spasi di depan
      const pad = line.indent ? '  ' : '';
      const parts = wrap(text, width - pad.length).map((part) => pad + part);
      if (!line.right) {
        push(bold, ...parts);
        continue;
      }
      const last = parts.pop() ?? '';
      push(bold, ...parts);
      // Angka muat di baris terakhir (minimal satu spasi) → sebaris; tidak muat → baris sendiri rata kanan
      if (last.length + 1 + line.right.length <= width) push(bold, last + ' '.repeat(width - last.length - line.right.length) + line.right);
      else push(bold, last, line.right.padStart(width));
    }
  }
  return out;
}

/** Nota sebagai teks lebar tetap (untuk memeriksa tata letak di test; isi sama dengan yang dicetak). */
export function notaText(lines: readonly NotaLine[], width = NOTA_WIDTH): string[] {
  return notaLayout(lines, width).map((line) => line.text);
}
