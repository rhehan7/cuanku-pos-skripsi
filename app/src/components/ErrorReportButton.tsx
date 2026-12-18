import { Linking, Share } from 'react-native';

import { readErrorLog } from '@/db/catatan-kesalahan';
import { errorReportMessage, supportWhatsappUrl } from '@/domain/laporan-kesalahan';
import { appVersion, deviceModel } from '@/sync/perangkat';
import { useStoreLink } from '@/sync/StoreLink';
import { AppButton } from './AppButton';
import { useToast } from './Toast';

/**
 * [Kirim laporan kesalahan] di Pengaturan Toko (Log Q-288 e, Q-366): catatan kesalahan di HP ini dikirim ke tim Cuanku
 * lewat WhatsApp. Tetap ada walau kiriman otomatis ke CMS sudah berjalan (pemilik 19/11/2026: berjaga-jaga bila kiriman
 * otomatis gagal). Tujuan = nomor WhatsApp dukungan dari CMS; belum ada nomor (HP belum diaktifkan / belum diisi di CMS)
 * → menu Bagikan, pemilik memilih kontak sendiri. Pesan siap kirim, masih bisa diubah atau ditambah keterangan.
 */
export function ErrorReportButton() {
  const toast = useToast();
  const { link } = useStoreLink();

  const send = () => {
    const log = readErrorLog();
    // Jangan pernah diam: tanpa catatan, dijelaskan kenapa tidak ada yang dikirim
    if (log.length === 0) {
      toast.show('Belum ada kesalahan yang tercatat di HP ini, jadi belum ada yang perlu dikirim.', 'info');
      return;
    }
    const message = errorReportMessage(log, { storeName: link?.storeName ?? null, appVersion: appVersion(), deviceModel: deviceModel() });
    if (link?.supportWhatsapp) {
      Linking.openURL(supportWhatsappUrl(link.supportWhatsapp, message)).catch(() =>
        toast.show('WhatsApp tidak bisa dibuka di HP ini. Pastikan WhatsApp terpasang, lalu coba lagi.', 'error'),
      );
    } else {
      Share.share({ message }).catch(() => toast.show('Menu Bagikan tidak bisa dibuka di HP ini. Coba lagi.', 'error'));
    }
  };

  return <AppButton label="Kirim laporan kesalahan" variant="secondary" icon="whatsapp" onPress={send} />;
}
