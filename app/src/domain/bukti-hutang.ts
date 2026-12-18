/**
 * Isi "Bukti Pembayaran Hutang" (T-19; Fitur 2 §2.7 contoh, §2.12): dicetak/dibagikan setelah pembayaran hutang
 * disimpan, dari dialog Bayar Hutang atau [Lunasi semua]. Memakai baris dan aturan cetak yang sama dengan nota
 * (`NotaLine`, `notaText` 32 kolom). Murni tanpa UI.
 */
import type { NotaLine } from './nota';
import { formatRupiah } from './rupiah';
import { twoDigits as two } from './tanggal';

/** Satu pembayaran untuk satu transaksi hutang. */
export interface DebtReceiptPayment {
  number: string;
  /** Tanggal transaksi asal. */
  transactionDate: Date;
  /** Sisa hutang transaksi itu sebelum pembayaran ini. */
  remainingBefore: number;
  amount: number;
  method: 'TUNAI' | 'QRIS';
}

export interface DebtReceipt {
  storeName: string;
  footer: string;
  paidAt: Date;
  customerName: string;
  /** Satu transaksi (Bayar) atau beberapa sekaligus ([Lunasi semua]). */
  payments: readonly DebtReceiptPayment[];
}

const date = (date: Date) => `${two(date.getDate())}/${two(date.getMonth() + 1)}/${date.getFullYear()}`;
const time = (date: Date) => `${two(date.getHours())}:${two(date.getMinutes())}`;

/**
 * Baris bukti pembayaran (contoh §2.7): kepala (nama toko, judul tebal), tanggal-jam bayar, pelanggan; per transaksi:
 * "TRX-… (tanggal transaksi)", Sisa sebelumnya, Dibayar (cara bayar), Sisa hutang, STATUS tebal; penutup. Pelanggan di
 * baris sendiri berlabel "Pelanggan:" seperti nota penjualan (Log Q-147), supaya tidak disangka nama kasir.
 */
export function buildDebtReceipt(receipt: DebtReceipt): NotaLine[] {
  const lines: NotaLine[] = [];
  const row = (left: string, right?: string, extra: { bold?: boolean; center?: boolean } = {}) => lines.push({ kind: 'row', left, right, ...extra });
  row(receipt.storeName, undefined, { bold: true, center: true });
  row('Bukti Pembayaran Hutang', undefined, { bold: true, center: true });
  row(`${date(receipt.paidAt)} ${time(receipt.paidAt)}`);
  row(`Pelanggan: ${receipt.customerName}`);
  for (const payment of receipt.payments) {
    lines.push({ kind: 'rule' });
    const after = Math.max(0, payment.remainingBefore - payment.amount);
    row(`${payment.number} (${date(payment.transactionDate)})`);
    row('Sisa sebelumnya', formatRupiah(payment.remainingBefore));
    row(`Dibayar (${payment.method === 'QRIS' ? 'QRIS' : 'Tunai'})`, formatRupiah(payment.amount));
    row('Sisa hutang', formatRupiah(after));
    row(`Status: ${after > 0 ? 'Belum lunas' : 'Lunas'}`, undefined, { bold: true });
  }
  lines.push({ kind: 'rule' });
  lines.push({ kind: 'blank' });
  row(receipt.footer, undefined, { center: true });
  return lines;
}
