import { View } from 'react-native';

import { useAppTheme } from '@/theme/ThemeContext';
import { AppText } from './AppText';
import { ConfirmDialog } from './ConfirmDialog';
import { useBackupWords } from './useBackupWords';

/** Pita Dashboard asal tombol [Perbaiki]: cadangan malam (tidak berjalan / bisa tidak berjalan) atau unggahan Google Drive. */
export type BackupFixTopic = 'malam' | 'drive';

/**
 * Dialog "Cara memperbaiki" saat halaman cadangan dibuka dari [Perbaiki] di pita Dashboard (pemilik 04/12/2026, Log Q-475):
 * halaman sudah digulir ke kartu Cadangan otomatis, dialog ini menyebut apa yang perlu diperiksa di kartu itu, dan langkah
 * terakhir bila semuanya sudah benar tetapi masalahnya tetap ada (kirim laporan kesalahan: kegagalan unggah dan cadangan
 * malam yang terlewat tercatat di sana).
 */
export function BackupFixDialog({ topic, onClose }: { topic: BackupFixTopic; onClose: () => void }) {
  const { t } = useAppTheme();
  const words = useBackupWords();
  const steps =
    topic === 'malam'
      ? [
          'Pastikan sakelar Cadangan otomatis menyala.',
          'Di kotak Izin yang dibutuhkan, tekan Izinkan atau Buka pada izin yang belum aktif. Langkah lengkapnya ada di Cara mengizinkan.',
          'Biarkan internet menyala di malam hari, dan jangan tutup Cuanku dari daftar aplikasi terbaru.',
        ]
      : [
          'Pastikan HP tersambung internet (Wi-Fi atau data seluler).',
          'Bila di bagian Google Drive tertulis izin perlu diberikan lagi, tekan Hubungkan lagi.',
          'Bila Penghemat Data menahan unggahan, tekan Izinkan di kotak Izin yang dibutuhkan.',
          'Pastikan ruang Google Drive belum penuh.',
        ];
  return (
    <ConfirmDialog visible title={words('Cara memperbaiki cadangan otomatis')} cancelLabel="Mengerti" onCancel={onClose}>
      <View style={{ gap: t.space.sm }}>
        {steps.map((step, index) => (
          <AppText key={step}>{`${index + 1}. ${words(step)}`}</AppText>
        ))}
        <AppText>{`${steps.length + 1}. Bila semua sudah benar tetapi masalahnya tetap ada, buka Pengaturan Toko, lalu di bagian Bantuan tekan Kirim laporan kesalahan dan hubungi tim Cuanku.`}</AppText>
      </View>
    </ConfirmDialog>
  );
}
