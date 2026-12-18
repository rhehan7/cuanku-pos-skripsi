import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { hasAutostartSetting } from '@/domain/backup-malam';
import { NAMA_BULAN_PENDEK } from '@/domain/kalender';
import { openAutostartSettings, openDataSaverSettings, requestBatteryUnrestricted, type OpenedSettings } from '@/system/background';
import { useAppTheme } from '@/theme/ThemeContext';
import { colors } from '@/theme/tokens';
import { AppButton } from './AppButton';
import { AppText } from './AppText';
import { ConfirmDialog } from './ConfirmDialog';
import { tightLinkStyle } from './layout';
import { LineIcon } from './LineIcon';
import { useToast } from './Toast';
import { useBackupWords } from './useBackupWords';
import { useFirstLineAlign } from './useFirstLineAlign';
import { watchPermissionChange, type NightBackupHealth } from './useNightBackupHealth';
import { twoDigits as two } from '@/domain/tanggal';

/** true = baik, false = perlu diperbaiki, null = tidak bisa dicek aplikasi (user perlu memastikan sendiri). */
type RowState = boolean | null;

const ROW_LOOK = {
  // Centang berisi hijau, sama dengan status "Backup terakhir" di atasnya (pemilik 03/12/2026, Log Q-460)
  ok: { icon: 'check-circle', color: colors.success },
  problem: { icon: 'alert-outline', color: colors.warning },
  // Tidak bisa dicek ("Mulai otomatis: pastikan menyala."): tanda peringatan, bukan ⓘ abu-abu (pemilik 04/12/2026, Log
  // Q-477). Baris ini meminta user memeriksa sesuatu, dan ⓘ dipakai hemat hanya untuk keterangan "kenapa begini?" (Q-214)
  check: { icon: 'alert-outline', color: colors.warning },
} as const;

/** "30 Nov pukul 23.14": cukup pendek untuk satu baris status. */
const shortMoment = (at: Date) => `${at.getDate()} ${NAMA_BULAN_PENDEK[at.getMonth()]} pukul ${two(at.getHours())}.${two(at.getMinutes())}`;

/** Satu baris: ikon keadaan, teks, dan tombol kecil di ujung kanan bila ada yang bisa dilakukan. */
function StatusRow({ state, text, action }: { state: RowState; text: string; action?: { label: string; onPress: () => void } }) {
  const { t } = useAppTheme();
  const look = state === true ? ROW_LOOK.ok : state === false ? ROW_LOOK.problem : ROW_LOOK.check;
  const align = useFirstLineAlign();
  return (
    <View style={[styles.row, align.rowStyle, { gap: t.space.sm }]}>
      {/* Ikon + teks satu blok (ikon di tengah baris pertama teks, Log Q-348); tombol di kanan sejajar baris pertama teks
          (pemilik 01/12/2026), bukan di tengah seluruh teks */}
      <View style={[styles.lineTop, styles.flex, { gap: t.space.sm }]}>
        <LineIcon name={look.icon} size={22} color={look.color} variant="body" isStatusIcon />
        <AppText style={styles.flex} {...align.textProps}>
          {text}
        </AppText>
      </View>
      {action && (
        <View style={align.controlStyle} onLayout={align.onControlLayout}>
          <AppButton label={action.label} variant="text" navigate compact edge="end" onPress={action.onPress} />
        </View>
      )}
    </View>
  );
}

/**
 * Bagian "Cadangan malam" di kartu Cadangan otomatis (pemilik 30/11/2026, Log Q-420; dirapikan sesudah dicoba pemilik: baris
 * ringkas, tombol kecil di ujung baris, bukan tombol selebar kartu di setiap baris). Isinya: bukti berjalan (malam terakhir),
 * pengaturan HP yang bisa dibaca (baterai, Penghemat Data) dengan [Izinkan], "Mulai otomatis" (tidak bisa dibaca aplikasi) dengan
 * [Buka], dan [Cara mengizinkan] untuk langkah yang tidak bisa dibuka dari aplikasi. Statusnya berganti langsung saat izin diubah
 * (`useNightBackupHealth`).
 */
export function NightBackupStatus({ health }: { health: NightBackupHealth }) {
  const { mode, t } = useAppTheme();
  const toast = useToast();
  // Istilah cadangan per mode (Log Q-470): Klasik "cadangan", Modern "backup"
  const words = useBackupWords();
  const [isShowingHelp, setShowingHelp] = useState(false);
  // Tautan teks dirapatkan (pemilik 01/12/2026); di atasnya baris izin yang sudah berjarak, jadi atasnya lebih sedikit
  const linkTight = tightLinkStyle(mode, t.space.xs, t.space.sm);
  const { status, problems, isMissed, lastEveningAt } = health;
  const isBatteryOk = !problems.includes('baterai');
  const showAutostart = hasAutostartSetting(status.manufacturer);

  // Jangan pernah diam: halaman pengaturan yang tidak ada di HP ini → beri tahu jalan manualnya
  const open = (opened: OpenedSettings) => {
    if (!opened) {
      toast.show('Pengaturan ini tidak bisa dibuka dari Cuanku di HP ini. Buka Pengaturan HP → Aplikasi → Cuanku.', 'error');
      return;
    }
    // Saat kembali dari Pengaturan HP, status dipantau sebentar sampai pilihan user terbaca (useNightBackupHealth)
    watchPermissionChange();
  };

  const lastNightText = isMissed
    ? 'Tadi malam tidak berjalan.'
    : lastEveningAt
      ? // "dibuat": waktu file dibuat di HP, berbeda dengan waktu unggah ke Google Drive di Riwayat backup (Log Q-448)
        `Terakhir dibuat: ${shortMoment(new Date(lastEveningAt))}.`
      : 'Belum pernah; dibuat malam ini.';

  return (
    <View style={{ gap: t.space.sm }}>
      {/* Tanpa garis di atas: bagian pertama di kartu Backup otomatis sejak sakelar pindah ke samping judul (Log Q-467) */}
      <View style={{ gap: 2 }}>
        <AppText variant="bodyStrong">{words('Cadangan malam')}</AppText>
        {/* "disimpan di HP ini": bagian ini = salinan di HP, sebelum diunggah ke Google Drive di bawahnya (pemilik 04/12/2026,
            Log Q-469). Aplikasi yang masih dipakai pukul 20.55 dicadangkan saat ditutup (pilihan C pemilik, Log Q-471) */}
        <AppText variant="caption">Dibuat dan disimpan di HP ini sekitar pukul 20.55, atau saat aplikasi ditutup bila masih dipakai pada jam itu.</AppText>
      </View>
      {/* Waktu backup malam terakhir: ikon jam (bukan centang) supaya tidak tampak satu kelompok dengan izin di bawahnya
          (pemilik 30/11/2026); tidak berjalan semalam = ikon peringatan */}
      <View style={[styles.lineTop, { gap: t.space.sm }]}>
        <LineIcon name={isMissed ? 'alert-outline' : 'history'} size={22} color={isMissed ? colors.warning : lastEveningAt ? colors.primary : colors.onSurfaceVariant} variant="body" />
        <AppText style={styles.flex}>{lastNightText}</AppText>
      </View>
      {/* Izin HP satu kelompok dalam kotak abu-abu muda (pemilik 30/11/2026: baterai & Mulai otomatis dikelompokkan) */}
      <View style={[styles.group, { borderRadius: t.radius.button, paddingHorizontal: t.space.md, paddingVertical: t.space.sm, gap: t.space.xs }]}>
        {/* "Dibutuhkan" (bukan "perlu izin"): kotak ini juga tampil saat semua izin sudah beres (pemilik 01/12/2026) */}
        <AppText variant="bodyStrong">Izin yang dibutuhkan</AppText>
        <StatusRow
          state={isBatteryOk}
          text={isBatteryOk ? 'Baterai: tanpa batasan.' : 'Baterai: masih dibatasi.'}
          action={isBatteryOk ? undefined : { label: 'Izinkan', onPress: () => open(requestBatteryUnrestricted()) }}
        />
        {/* Statusnya tidak bisa dibaca aplikasi, jadi selalu ditampilkan dengan tombol pengaturannya; buktinya baris "Terakhir" */}
        {showAutostart && <StatusRow state={null} text="Mulai otomatis: pastikan menyala." action={{ label: 'Buka', onPress: () => open(openAutostartSettings()) }} />}
        {problems.includes('data') && <StatusRow state={false} text="Penghemat Data menahan unggahan." action={{ label: 'Izinkan', onPress: () => open(openDataSaverSettings()) }} />}
        {/* Satu konteks dengan izin di atasnya, jadi di dalam kotak (pemilik 01/12/2026); jarak tampaknya dirapatkan */}
        <View style={linkTight}>
          <AppButton label="Cara mengizinkan" variant="text" navigate edge="start" onPress={() => setShowingHelp(true)} />
        </View>
      </View>

      {isShowingHelp && (
        <ConfirmDialog visible title={words('Cara mengizinkan cadangan malam')} cancelLabel="Mengerti" onCancel={() => setShowingHelp(false)}>
          <View style={{ gap: t.space.sm }}>
            <AppText>1. Baterai: tekan [Izinkan], lalu pilih Izinkan. Bisa juga lewat Pengaturan HP → Aplikasi → Cuanku → Penghemat baterai → Tanpa batasan.</AppText>
            {showAutostart && <AppText>2. Mulai otomatis: tekan [Buka], cari Cuanku, lalu nyalakan.</AppText>}
            <AppText>{showAutostart ? '3' : '2'}. Kunci Cuanku di daftar aplikasi terbaru: tekan tombol □ di bawah layar, tekan lama gambar Cuanku, lalu tekan ikon gembok. Supaya Hapus semua tidak ikut menutup Cuanku.</AppText>
            <AppText>{showAutostart ? '4' : '3'}. Biarkan internet menyala di malam hari (Wi-Fi atau data seluler). {words('Android hanya menjalankan cadangan malam saat HP tersambung internet.')}</AppText>
            <AppText>{words('Bila semalam tetap tidak berjalan, data kemarin dicadangkan saat Cuanku dibuka keesokan harinya.')}</AppText>
          </View>
        </ConfirmDialog>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { backgroundColor: colors.surfaceContainerLow },
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center' },
  lineTop: { flexDirection: 'row', alignItems: 'flex-start' },
});
