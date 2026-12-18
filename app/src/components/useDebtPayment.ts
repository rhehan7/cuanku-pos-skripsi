import { router } from 'expo-router';

import { payDebts } from '@/db/hutang';
import { noBreak } from './noBreak';
import { useToast } from './Toast';
import { useSafeSave } from './useSafeSave';

/** Isi Bukti Pembayaran Hutang yang dikirim ke Layar Nota mode bukti (T-19) lewat parameter rute. */
export interface ReceiptPayload {
  paidAt: string;
  customerName: string;
  method: 'TUNAI' | 'QRIS';
  parts: { number: string; transactionDate: string; before: number; amount: number }[];
}

/**
 * Simpan pembayaran hutang (atomic, `payDebts`) dari sheet Bayar Hutang, lalu buka Bukti Pembayaran (T-19). Dipakai
 * Hutang Pelanggan (T-17) dan Detail Transaksi (T-13). Data berubah di halaman lain → dijelaskan, tidak ada yang tersimpan;
 * gagal simpan tak terduga → pesan "belum tersimpan" (useSafeSave). Hasil true = tersimpan (pemanggil menutup sheet).
 */
export function useDebtPayment(reload: () => void) {
  const toast = useToast();
  const safeSave = useSafeSave();
  return (customerName: string, parts: { transactionId: string; amount: number }[], method: 'TUNAI' | 'QRIS'): boolean => {
    const result = safeSave(() => payDebts(parts, method), 'bayar hutang');
    if (!result) return false;
    if (!result.ok) {
      toast.show(noBreak('Data hutang berubah (mungkin baru dibayar atau dibatalkan). Daftar sudah diperbarui, periksa lagi.'), 'error');
      reload();
      return false;
    }
    const payload: ReceiptPayload = { paidAt: result.paidAt, customerName, method, parts: result.parts.map(({ number, transactionDate, before, amount }) => ({ number, transactionDate, before, amount })) };
    router.navigate({ pathname: '/t19', params: { bukti: JSON.stringify(payload) } });
    return true;
  };
}
