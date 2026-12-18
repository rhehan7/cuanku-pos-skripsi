/** Tipe Bayar Hutang yang sama untuk versi HP (hutang.ts) dan web (hutang.web.ts). */
export type PayDebtResult =
  | { ok: true; remaining: number; paidOff: boolean }
  /** Jumlah 0 atau melebihi sisa hutang terbaru (mis. sudah dibayar di HP/halaman lain). */
  | { ok: false; remaining: number }
  /** Transaksi tidak ada, dibatalkan, atau sudah lunas. */
  | { ok: false; missing: true };

/** Satu bagian yang tersimpan, untuk Bukti Pembayaran Hutang (T-19). */
export interface PaidPart {
  transactionId: string;
  number: string;
  /** Tanggal transaksi asal (ISO). */
  transactionDate: string;
  before: number;
  amount: number;
}

/** Hasil menyimpan beberapa pembayaran sekaligus (semua tersimpan atau tidak sama sekali). */
export type PayDebtsResult =
  | { ok: true; paidAt: string; parts: PaidPart[] }
  /** Salah satu transaksi sudah lunas/dibatalkan, atau jumlahnya melebihi sisa terbaru: tidak ada yang tersimpan. */
  | { ok: false; changed: true };
