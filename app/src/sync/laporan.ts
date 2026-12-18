/**
 * Kirim otomatis catatan kesalahan HP ini ke CMS (Log Q-288 e, Q-366). Menumpang cek pengaturan harian yang sudah
 * berjalan (`StoreLink`), tanpa tugas latar atau pengatur waktu baru (hemat baterai dan biaya server).
 */
import { readErrorLog, readSentReportIds, saveSentReportIds } from '@/db/catatan-kesalahan';
import { nextSentIds, unsentReports } from '@/domain/laporan-kesalahan';
import { sendErrorReports } from './cms';

/** Kirim yang belum terkirim. Gagal tidak apa-apa: dicoba lagi di cek berikutnya, server menyimpan setiap catatan sekali. */
export async function sendPendingErrorReports(token: string): Promise<void> {
  const log = readErrorLog();
  const unsent = unsentReports(log, readSentReportIds());
  if (unsent.length === 0) return;
  if (await sendErrorReports(token, unsent)) {
    // Dibaca ulang: kesalahan baru yang tercatat selama pengiriman tidak ikut ditandai terkirim
    saveSentReportIds(nextSentIds(readErrorLog(), readSentReportIds(), unsent));
  }
}
