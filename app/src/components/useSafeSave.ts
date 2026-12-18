import { logAppError } from '@/db/catatan-kesalahan';
import { useToast } from './Toast';

/** Pesan bila penyimpanan gagal: jelas bahwa data BELUM tersimpan, apa yang bisa dilakukan, dan kemungkinan sebabnya. */
export const SAVE_FAILED_MESSAGE = 'Penyimpanan gagal, jadi data belum tersimpan. Coba tekan simpan lagi. Kalau tetap gagal, periksa sisa memori HP.';

/**
 * Pengaman vital (Log Q-101 f, pertanyaan pemilik 05/11/2026): setiap penyimpanan ke HP dibungkus ini. Penyimpanan
 * di database selalu atomic (seluruhnya tersimpan atau tidak sama sekali), tetapi kesalahan yang tidak ditangkap
 * (mis. memori HP penuh) membuat aplikasi tertutup tanpa penjelasan sehingga user bisa mengira datanya tersimpan.
 * Dengan pembungkus ini: kesalahan dicatat di HP, user diberi tahu bahwa data BELUM tersimpan, dan halaman tetap
 * terbuka dengan isian utuh untuk dicoba lagi. Hasil `undefined` = gagal.
 */
export function useSafeSave() {
  const toast = useToast();
  return <T>(save: () => T, where?: string): T | undefined => {
    try {
      return save();
    } catch (thrown) {
      logAppError('lainnya', thrown, where ?? 'simpan');
      toast.show(SAVE_FAILED_MESSAGE, 'error');
      return undefined;
    }
  };
}
