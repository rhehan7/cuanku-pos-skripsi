import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { backupStoreName, isAutoBackupOn, runAutoBackupIfDue, setAutoBackupOn } from '@/db/cadangan-otomatis';
import { backupMoment } from '@/domain/backup';
import { connectGoogleDrive, disconnectGoogleDrive, driveState, fillMissingDriveEmail, googleDriveAvailable, UNKNOWN_DRIVE_ACCOUNT, uploadPendingBackup } from '@/sync/google-drive';
import { syncEveningBackupTask } from '@/system/evening-backup-task';
import { useAppTheme } from '@/theme/ThemeContext';
import { colors } from '@/theme/tokens';
import { AppButton } from './AppButton';
import { AppText } from './AppText';
import { ConfirmDialog } from './ConfirmDialog';
import { tightLinkStyle } from './layout';
import { LineIcon } from './LineIcon';
import { NightBackupStatus } from './NightBackupStatus';
import { SectionCard } from './SectionCard';
import { SettingSwitch } from './SettingSwitch';
import { useToast } from './Toast';
import { useBackupWords } from './useBackupWords';
import { useNightBackupHealth } from './useNightBackupHealth';

/**
 * Bagian "Cadangan otomatis" di halaman Cadangkan & Pulihkan (pemilik 28/11/2026, Log Q-403/Q-404; dulu di Pengaturan Toko →
 * Cadangan data, Q-343/Q-380). Kartu dengan sakelar di samping judulnya, lalu Backup malam (dibuat di HP), lalu Google Drive
 * (tempat hasilnya diunggah; susunan Log Q-467):
 * - Menyala, belum ke Google Drive → "saat ini hanya di HP ini" + [Hubungkan Google Drive] (bila HP/aplikasi mendukung).
 * - Menyala + Google Drive → akun, unggahan terakhir, masalah bila ada, [Putuskan Google Drive].
 * `onChange`: keadaan/riwayat berubah (mis. unggahan pertama) → halaman membaca ulang.
 */
export function AutoBackupSection({ onChange }: { onChange: () => void }) {
  const { mode, t } = useAppTheme();
  const toast = useToast();
  // Istilah cadangan per mode (Log Q-470): Klasik "cadangan", Modern "backup"
  const words = useBackupWords();
  const [isOn, setOn] = useState(isAutoBackupOn);
  const [drive, setDrive] = useState(driveState);
  // Langkah yang sedang berjalan: izin Google, lalu membuat & mengunggah backup pertama (Log Q-447: dulu tetap "Menghubungkan…"
  // selama unggahan, yang bisa lama untuk data besar, sehingga tampak macet)
  const [busyStep, setBusyStep] = useState<'menghubungkan' | 'mengunggah' | null>(null);
  const isBusy = busyStep !== null;
  const busyLabel = busyStep === 'mengunggah' ? words('Mengunggah cadangan…') : 'Menghubungkan…';
  const busyReason = busyStep === 'mengunggah' ? words('Sedang mengunggah cadangan ke Google Drive…') : 'Sedang menghubungkan Google Drive…';
  const [isConfirmingDisconnect, setConfirmingDisconnect] = useState(false);
  // Status izin backup malam (Log Q-420); null saat sakelar mati atau di Expo Go / web
  const [nightHealth, reloadNightHealth] = useNightBackupHealth();
  const storeName = backupStoreName;
  const isConnected = isOn && googleDriveAvailable && !!drive.account;
  const isAccountUnknown = drive.account === UNKNOWN_DRIVE_ACCOUNT;
  // Akun yang terhubung sebelum email bisa dibaca → email diambil dari Google Drive saat halaman dibuka (pemilik 01/12/2026)
  useEffect(() => {
    if (!isConnected || !isAccountUnknown) return;
    let isMounted = true;
    void fillMissingDriveEmail().then((isFilled) => isMounted && isFilled && setDrive(driveState()));
    return () => {
      isMounted = false;
    };
  }, [isConnected, isAccountUnknown]);
  // Tautan teks dirapatkan (pemilik 01/12/2026, Log Q-425)
  const linkTight = tightLinkStyle(mode, t.space.sm);

  const turn = (enable: boolean) => {
    setAutoBackupOn(enable);
    setOn(enable);
    // Tugas latar backup malam ikut didaftarkan / dibatalkan (Log Q-420), status izinnya dibaca ulang
    void syncEveningBackupTask();
    reloadNightHealth();
    toast.show(words(enable ? 'Cadangan otomatis menyala: dibuat tiap malam saat aplikasi ditutup mulai pukul 20.55.' : 'Cadangan otomatis dimatikan.'));
    // Salinan pertama langsung dibuat saat dinyalakan (bila belum pernah ada dan belum pukul 20.55), supaya hasilnya langsung
    // terlihat di bagian Pulihkan data; mulai pukul 20.55 dibuat saat aplikasi ditinggalkan (Log Q-421)
    if (enable) void runAutoBackupIfDue(storeName()).then(onChange);
    else onChange();
  };

  const connect = async () => {
    setBusyStep('menghubungkan');
    const connected = await connectGoogleDrive();
    if (!connected.ok) {
      setBusyStep(null);
      // Layar izin ditutup sendiri oleh user: diam (memang kemauan user)
      if (connected.code === 'TIDAK_DIDUKUNG') toast.show(words('HP ini tidak punya layanan Google, jadi cadangan tidak bisa diunggah ke Google Drive. Kirim cadangan lewat Buat Cadangan.'), 'error');
      else if (connected.code === 'GAGAL') toast.show('Google Drive belum terhubung. Periksa internet, lalu coba lagi.', 'error');
      return;
    }
    // Cadangan hari ini langsung dibuat (bila belum) dan diunggah, supaya hasilnya langsung terlihat
    setBusyStep('mengunggah');
    await runAutoBackupIfDue(storeName());
    const isUploaded = await uploadPendingBackup(storeName());
    setBusyStep(null);
    setDrive(driveState());
    reloadNightHealth();
    onChange();
    toast.show(
      words(isUploaded ? `Google Drive terhubung (${connected.email}). Cadangan hari ini sudah diunggah.` : `Google Drive terhubung (${connected.email}). Cadangan diunggah saat ada internet.`),
      'success',
    );
  };

  return (
    <SectionCard
      title={words('Cadangan otomatis')}
      // Sakelar di samping judul kartu (pemilik 04/12/2026, Log Q-467): mengatur seluruh isi kartu, dan keterangan keadaan
      // Google Drive pindah ke bagian Google Drive supaya alurnya tidak "Google Drive → Backup malam → Google Drive"
      action={<SettingSwitch accessibilityLabel={words('Cadangan otomatis')} value={isOn} onChange={turn} />}
    >
      {/* Saat mati (atau Expo Go / web tanpa bagian Backup malam): apa yang dilakukan sakelar ini. Jam malam disebut supaya user
          tahu penjualan sampai tutup toko ikut tersalin (Log Q-418, Q-419, Q-421). "Tidak sempat dibuat (misalnya HP mati)", bukan
          "terlewat" yang samar (pemilik 04/12/2026, Log Q-469) */}
      {(!isOn || !nightHealth) && <AppText>Dibuat tiap malam saat aplikasi ditutup mulai pukul 20.55. Bila malam itu tidak sempat dibuat (misalnya HP mati), dibuat saat aplikasi dibuka berikutnya.</AppText>}
      {/* Urutan mengikuti kerja aplikasi (pemilik 04/12/2026, Log Q-467): backup malam dibuat di HP dulu, baru hasilnya
          diunggah ke Google Drive */}
      {isOn && nightHealth && <NightBackupStatus health={nightHealth} />}
      {isOn && googleDriveAvailable && (
        <>
          <View style={styles.divider} />
          <AppText variant="bodyStrong">Google Drive</AppText>
          {!drive.account && (
            <>
              {/* "Saat ini … hanya": belum diunggah, tanpa kata "baru" yang bisa terbaca "backup yang baru" (Log Q-468) */}
              <AppText variant="caption">{words('Saat ini cadangan hanya tersimpan di HP ini, jadi ikut hilang bila HP hilang atau rusak.')}</AppText>
              <AppButton
                label={isBusy ? busyLabel : 'Hubungkan Google Drive'}
                icon="google-drive"
                variant="secondary"
                disabled={isBusy}
                disabledReason={busyReason}
                onPress={() => void connect()}
              />
            </>
          )}
        </>
      )}
      {isConnected && (
        <View style={[styles.lineTop, { gap: t.space.sm }]}>
          <LineIcon name="google-drive" size={22} color={colors.primary} variant="body" />
          <View style={[styles.flex, { gap: 2 }]}>
            {/* Email akun tujuan unggahan, supaya user ingat dan bisa memeriksa Google Drive-nya (pemilik 01/12/2026) */}
            <AppText variant="caption">Setiap hari diunggah ke akun Google:</AppText>
            <AppText variant="bodyStrong">{isAccountUnknown ? 'Email belum terbaca (perlu internet)' : drive.account}</AppText>
            <AppText variant="caption">{drive.lastUpload ? `Terakhir diunggah: ${backupMoment(new Date(drive.lastUpload.at))}` : words('Belum ada cadangan yang diunggah.')}</AppText>
            {drive.problem === 'GAGAL' && <AppText variant="caption">Unggahan terakhir belum berhasil (mungkin tanpa internet). Dicoba lagi saat aplikasi dibuka.</AppText>}
          </View>
        </View>
      )}
      {isConnected && drive.problem === 'PERLU_IZIN' && (
        <>
          <AppText color="error">{words('Izin Google Drive perlu diberikan lagi, jadi cadangan belum diunggah.')}</AppText>
          <AppButton
            label={isBusy ? busyLabel : 'Hubungkan lagi'}
            icon="google-drive"
            variant="secondary"
            disabled={isBusy}
            disabledReason={busyReason}
            onPress={() => void connect()}
          />
        </>
      )}
      {isConnected && (
        <View style={linkTight}>
          <AppButton label="Putuskan Google Drive" variant="text" navigate edge="start" onPress={() => setConfirmingDisconnect(true)} />
        </View>
      )}

      {isConfirmingDisconnect && (
        <ConfirmDialog
          visible
          title="Putuskan Google Drive?"
          confirmLabel="Putuskan"
          onCancel={() => setConfirmingDisconnect(false)}
          onConfirm={() => {
            setConfirmingDisconnect(false);
            void disconnectGoogleDrive().then(() => {
              setDrive(driveState());
              reloadNightHealth();
              onChange();
              toast.show(words('Google Drive diputuskan. Cadangan tidak lagi diunggah; file yang sudah ada di Google Drive tetap ada.'), 'info');
            });
          }}
        >
          <AppText>{words('Cadangan tidak lagi diunggah ke Google Drive. File cadangan yang sudah ada di Google Drive tetap ada.')}</AppText>
        </ConfirmDialog>
      )}
    </SectionCard>
  );
}

const styles = StyleSheet.create({
  // Garis pemisah sama dengan bagian Backup malam (NightBackupStatus)
  divider: { height: 1, backgroundColor: colors.outlineVariant },
  flex: { flex: 1, minWidth: 0 },
  lineTop: { flexDirection: 'row', alignItems: 'flex-start' },
});
