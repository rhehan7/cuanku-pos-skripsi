import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState, type ComponentRef } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppButton } from '@/components/AppButton';
import { AppHeader } from '@/components/AppHeader';
import { AppText } from '@/components/AppText';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { ExpandToggle } from '@/components/ExpandToggle';
import { LIST_PRESS_DELAY, pressFeedback, reloadVibrationLevel } from '@/components/feedback';
import { Icon, type IconName } from '@/components/Icon';
import { InfoText } from '@/components/InfoText';
import { AutoBackupSection } from '@/components/AutoBackupSection';
import { BackupFixDialog, type BackupFixTopic } from '@/components/BackupFixDialog';
import { BackupSafetyDialog } from '@/components/BackupSafetyDialog';
import { LineIcon } from '@/components/LineIcon';
import { BottomSheet } from '@/components/Sheet';
import { contentStyle, tightLinkStyle } from '@/components/layout';
import { noBreak } from '@/components/noBreak';
import { PressOverlay } from '@/components/PressOverlay';
import { ProgressDialog } from '@/components/ProgressDialog';
import { useToast } from '@/components/Toast';
import { useFocusData } from '@/components/useFocusData';
import { useOwnerPin } from '@/components/useOwnerPin';
import { SectionCard } from '@/components/SectionCard';
import { backupWordsFor, useBackupWords } from '@/components/useBackupWords';
import { ShareTargetSheet } from '@/components/ShareTargetSheet';
import {
  BackupSpaceError,
  keptBackups,
  markBackupSaved,
  openBackup,
  openKeptBackup,
  prepareBackup,
  shareBackupFile,
  type KeptBackup,
  type OpenedBackup,
  type PreparedBackup,
} from '@/db/cadangan';
import { readBackupSafety } from '@/db/riwayat-cadangan';
import { logAppError } from '@/db/catatan-kesalahan';
import { loadCart } from '@/db/keranjang';
import { loadNotaSettings } from '@/db/pengaturan';
import { pickBackupFile } from '@/db/pilih-file';
import { backupMoment, MANIFEST_MESSAGE, NEWER_VERSION_MESSAGE, restoreConfirmText, type BackupManifest } from '@/domain/backup';
import { notaStoreName } from '@/domain/nota';
import { backupSaveTargets, shareErrorMessage, type ShareTarget } from '@/domain/berbagi';
import { backupStatus, HISTORY_SHOWN, historyLine, isOffPhone, type BackupPlace, type BackupRecord } from '@/domain/backup-riwayat';
import { driveState, googleDriveAvailable, uploadManualBackup } from '@/sync/google-drive';
import { useStoreLink } from '@/sync/StoreLink';
import { raised } from '@/theme/raised';
import { useAppTheme } from '@/theme/ThemeContext';
import { colors, size } from '@/theme/tokens';
import { listShareTargets, restrictedShareAvailable, shareFileTo } from '@/share/share';
import { syncEveningBackupTask } from '@/system/evening-backup-task';

/** Proses yang biasanya lebih dari ±0,4 detik diberi indikator (spesifikasi "Indikator proses", Log Q-62). */
const PROGRESS_DELAY_MS = 400;

// Istilah sama dengan judul di halaman ini ("Cadangan otomatis", "Cadangan malam"), supaya tidak tampak hal yang berbeda (Log
// Q-451). Ditulis dengan istilah Klasik; Modern lewat `w` menjadi "Backup otomatis harian" dst. (Log Q-470)
const KEPT_LABEL: Record<KeptBackup['kind'], string> = {
  otomatis: 'Cadangan otomatis harian',
  pengaman: 'Cadangan pengaman (sebelum memulihkan)',
  manual: 'Cadangan',
};

/** Ikon tiap tempat di riwayat backup (sama dengan lembar "Simpan cadangan ke"). */
const PLACE_ICON: Record<BackupPlace, IconName> = {
  whatsapp: 'whatsapp',
  'whatsapp-business': 'whatsapp',
  telegram: 'send-outline',
  drive: 'google-drive',
  folder: 'folder-outline',
  // Backup otomatis di HP (Log Q-418): ikon yang sama dengan daftar cadangan otomatis di Pulihkan data
  hp: 'history',
  lainnya: 'share-variant-outline',
};

/** Pesan untuk file yang tidak bisa dipulihkan (jangan pernah diam: apa yang terjadi + apa yang bisa dilakukan). */
function problemMessage(failed: Extract<OpenedBackup, { ok: false }>): string {
  if (failed.problem === 'MEMORI') return failed.message;
  if (failed.problem === 'VERSI_BARU') return NEWER_VERSION_MESSAGE;
  return MANIFEST_MESSAGE[failed.problem];
}

/**
 * B-01 Backup & Restore (Fitur 6, spesifikasi 6.1, Log Q-222; disusun ulang pemilik 28/11/2026, Log Q-403), dari tile Dashboard:
 * 1. Cadangkan data: status sama dengan tile ("Cadangan terakhir: hari ini" + "di WhatsApp", hanya salinan di luar HP) +
 *    tautan "Cadangan mana yang aman?" (dialog bergambar) + [Buat Cadangan] (file .cuanku → lembar "Simpan cadangan ke").
 * 2. Backup otomatis: sakelar di samping judul, lalu Backup malam dan Google Drive (dulu di Pengaturan Toko; Log Q-467).
 * 3. Pulihkan data: [Pilih File Cadangan] + cadangan di HP ini (otomatis/pengaman). File diperiksa dulu (jenis, rusak, versi,
 *    memori), dialog tegas menyebut isi & tanggal cadangan + PIN pemilik bila menyala, lalu seluruh data diganti dalam satu
 *    langkah (cadangan pengaman dibuat dulu).
 * 4. Riwayat backup (paling bawah, Log Q-405): 5 terbaru + [Lihat semua] (catatan tempat setiap salinan disimpan/dikirim).
 * Setiap bagian satu kartu berjudul (SectionCard).
 */
export default function BackupScreen() {
  const { mode, t, reloadFromStorage } = useAppTheme();
  const klasik = mode === 'klasik';
  const toast = useToast();
  // Istilah cadangan per mode (Log Q-470): Klasik "cadangan", Modern "backup"; semua pesan halaman ini lewat `say`
  const words = useBackupWords();
  const say = (...[message, ...rest]: Parameters<typeof toast.show>) => toast.show(words(message), ...rest);
  const pin = useOwnerPin();
  const { link } = useStoreLink();
  // Sama dengan tile Dashboard (Log Q-399/Q-403): dihitung dari salinan terakhir di luar HP
  const [safety, reloadLast] = useFocusData(readBackupSafety);
  const [kept, reloadKept] = useFocusData(keptBackups);
  const [isHelpOpen, setHelpOpen] = useState(false);
  const [isHistoryOpen, setHistoryOpen] = useState(false);
  const [isKeptOpen, setKeptOpen] = useState(false);
  // Dibuka dari [Perbaiki] di pita Dashboard (?perbaiki=malam|drive, Log Q-475): halaman digulir ke kartu Cadangan otomatis
  // sekali, dan dialog cara memperbaiki tampil sampai ditutup
  const params = useLocalSearchParams<{ perbaiki?: string }>();
  const fixTopic: BackupFixTopic | null = params.perbaiki === 'malam' || params.perbaiki === 'drive' ? params.perbaiki : null;
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const hasScrolledToFixRef = useRef(false);
  const closeFixHelp = () => router.setParams({ perbaiki: undefined });
  // Tautan teks dirapatkan (pemilik 01/12/2026, Log Q-425)
  const linkTight = tightLinkStyle(mode, t.space.sm);
  const [progress, setProgress] = useState<string | null>(null);
  const [problem, setProblem] = useState<{ message: string; detail?: string } | null>(null);
  const [asking, setAsking] = useState<{ manifest: BackupManifest; restore: () => Promise<void>; discard: () => void; hasCart: boolean } | null>(null);
  // Cadangan yang baru dibuat, menunggu jawaban "sudah tersimpan?" (aplikasi tujuan tidak memberi tahu hasilnya) + tempatnya
  const [saving, setSaving] = useState<{ backup: PreparedBackup; place: BackupPlace; placeName: string | null } | null>(null);
  // Build native (Log Q-344 (3)): cadangan yang baru dibuat menunggu dipilih tujuannya di lembar "Simpan cadangan ke"
  const [choosing, setChoosing] = useState<{ backup: PreparedBackup; targets: ShareTarget[] } | null>(null);
  const [isOpeningTarget, setOpeningTarget] = useState(false);
  const now = new Date();
  const status = backupStatus(safety.records, safety.hasAutoBackupOnPhone, now);
  // Belum ada salinan di luar HP, tetapi ada salinan di HP (backup otomatis / folder HP): dijelaskan kenapa masih kuning
  const isPhoneOnly = !safety.records.some((record) => isOffPhone(record.place)) && (safety.hasAutoBackupOnPhone || safety.records.length > 0);
  const reloadAll = () => {
    reloadLast();
    reloadKept();
  };

  // Indikator hanya bila proses masih berjalan setelah 0,4 detik (yang cepat tidak berkedip)
  const withProgress = async <T,>(text: string, work: () => Promise<T>): Promise<T> => {
    const timer = setTimeout(() => setProgress(words(text)), PROGRESS_DELAY_MS);
    try {
      return await work();
    } finally {
      clearTimeout(timer);
      setProgress(null);
    }
  };

  /*
   * Membuka tujuan simpan file cadangan. Build native: lembar "Simpan cadangan ke" berisi aplikasi pilihan saja (Log Q-344
   * (3)). Expo Go / browser: menu Bagikan Android seperti sebelumnya, lalu user ditanya "sudah tersimpan?" (Log Q-344 (2)).
   */
  const offerSave = async (prepared: PreparedBackup) => {
    if (restrictedShareAvailable) {
      // Pilihan Google Drive selalu ada: unggah langsung bila sudah dihubungkan, abu-abu + alasan bila tidak bisa (Log Q-403)
      const drive = { isConnected: googleDriveAvailable && !!driveState().account, isSupported: googleDriveAvailable };
      // Alasan pilihan yang abu-abu ikut istilah mode tampilan (Log Q-472)
      const targets = backupSaveTargets(listShareTargets(), drive).map((target) => (target.disabledReason ? { ...target, disabledReason: words(target.disabledReason) } : target));
      setChoosing({ backup: prepared, targets });
      return;
    }
    await shareBackupFile(prepared, words('Simpan cadangan data ke'));
    // Menu Bagikan sudah ditutup (dikirim atau dibatalkan, Android tidak membedakan) → user ditanya (Log Q-344); tujuannya tidak diketahui
    setSaving({ backup: prepared, place: 'lainnya', placeName: null });
  };

  // Tujuan dipilih di lembar "Simpan cadangan ke"
  const saveTo = async (target: ShareTarget) => {
    if (!choosing) return;
    const { backup } = choosing;
    const counts = `${backup.manifest.counts.products} produk, ${backup.manifest.counts.transactions} transaksi`;
    if (target.id === 'drive-akun') {
      // Google Drive yang dihubungkan: diunggah langsung, hasilnya pasti diketahui (tanpa ditanya "sudah tersimpan?")
      const storeName = notaStoreName(loadNotaSettings().name, link?.storeName);
      const uploaded = await withProgress('Sedang mengunggah ke Google Drive…', () => uploadManualBackup(backup.uri, backup.name, storeName));
      if (!uploaded.ok) {
        // Lembar tetap terbuka supaya bisa memilih tujuan lain
        say(
          uploaded.code === 'PERLU_IZIN'
            ? 'Izin Google Drive perlu diberikan lagi. Tekan Hubungkan lagi di bagian Cadangan otomatis, atau pilih tujuan lain.'
            : 'Cadangan gagal diunggah ke Google Drive. Periksa internet lalu coba lagi, atau pilih tujuan lain.',
          'error',
        );
        return;
      }
      setChoosing(null);
      reloadLast();
      say(noBreak(`Cadangan diunggah ke Google Drive: ${counts}.`), 'success');
      return;
    }
    setOpeningTarget(true);
    const result = await shareFileTo(target, backup.uri, 'application/octet-stream', backup.name);
    setOpeningTarget(false);
    if (!result.ok) {
      // Dibatalkan sendiri di pemilih folder: lembar tetap terbuka supaya bisa memilih tujuan lain
      const message = shareErrorMessage(result.code, target.label);
      if (message) say(message, 'error');
      return;
    }
    setChoosing(null);
    if (target.packageName === null) {
      // Folder HP: file pasti sudah tersalin, jadi langsung dicatat tanpa ditanya; tetap "hanya di HP" (Log Q-403)
      markBackupSaved('folder');
      reloadLast();
      say(noBreak(`Cadangan disimpan di folder HP: ${counts}. File ini ada di HP ini saja; kirim juga ke WhatsApp, Telegram, atau Google Drive supaya aman bila HP hilang.`), 'info');
      return;
    }
    // Aplikasi lain tidak memberi tahu apakah file benar-benar terkirim → user ditanya (Log Q-344 (2))
    setSaving({ backup, place: target.id, placeName: target.label });
  };

  const create = async () => {
    try {
      const prepared = await withProgress('Sedang membuat cadangan…', () => prepareBackup(notaStoreName(loadNotaSettings().name, link?.storeName)));
      await offerSave(prepared);
    } catch (error) {
      if (error instanceof BackupSpaceError) {
        setProblem({ message: error.message });
        return;
      }
      logAppError('lainnya', error, 'buat cadangan');
      say('Cadangan gagal dibuat. Coba lagi.', 'error');
    }
  };

  // File dipilih / cadangan di HP ini ditekan → diperiksa dulu → dialog konfirmasi. Selama satu cadangan diperiksa, ketukan
  // berikutnya diabaikan: dulu ketukan kedua ikut antre lalu memunculkan dialog lagi beberapa saat kemudian (Log Q-446)
  const isCheckingRef = useRef(false);
  const check = async (open: () => Promise<OpenedBackup>) => {
    if (isCheckingRef.current) return;
    isCheckingRef.current = true;
    try {
      const opened = await withProgress('Sedang memeriksa file cadangan…', open);
      if (!opened.ok) {
        // Penyebab teknis selalu dicatat (laporan kesalahan), supaya file yang ditolak bisa dicari sebabnya
        if (opened.detail) logAppError('lainnya', new Error(`Cadangan ditolak (${opened.problem}): ${opened.detail}`), 'buka cadangan');
        setProblem({ message: problemMessage(opened), detail: opened.detail });
        return;
      }
      setAsking({ manifest: opened.manifest, restore: opened.restore, discard: opened.discard, hasCart: loadCart().items.length > 0 });
    } catch (error) {
      logAppError('lainnya', error, 'buka cadangan');
      setProblem({ message: MANIFEST_MESSAGE.RUSAK, detail: `galat: ${String(error).slice(0, 160)}` });
    } finally {
      isCheckingRef.current = false;
    }
  };

  // Batal di dialog Pulihkan: salinan database cadangan di memori dilepas (Log Q-446)
  const cancelRestore = () => {
    asking?.discard();
    setAsking(null);
  };

  const pickFile = async () => {
    const picked = await pickBackupFile();
    // Dibatalkan di pemilih file: tidak ada yang perlu dijelaskan (user sendiri yang menutup)
    if (picked) await check(() => openBackup(picked));
  };

  const restore = () => {
    const chosen = asking;
    setAsking(null);
    if (!chosen) return;
    pin.guard(words('untuk memulihkan cadangan'), () => {
      void (async () => {
        try {
          await withProgress('Sedang memulihkan data…', chosen.restore);
          // Pengaturan yang dibaca sekali saat aplikasi dibuka dibaca ulang (tanpa ditulis): mode tampilan, ukuran huruf, getar
          // Mode tampilan bisa ikut berganti (isi cadangan): pesan memakai istilah mode yang baru, bukan mode sebelum
          // memulihkan (temuan pemilik 04/12/2026, Log Q-477: Klasik menampilkan "backup")
          const restoredWords = backupWordsFor(reloadFromStorage());
          reloadVibrationLevel();
          // Sakelar backup otomatis ikut berubah sesuai isi cadangan: tugas latar backup malam langsung disesuaikan (didaftar /
          // dibatalkan). Dulu baru saat aplikasi dibuka lagi, sehingga sesudah memulihkan cadangan bersakelar menyala lalu HP
          // dinyalakan ulang tanpa membuka aplikasi, backup malam tidak berjalan (Log Q-463)
          void syncEveningBackupTask();
          reloadLast();
          reloadKept();
          toast.show(noBreak(restoredWords(`Data dipulihkan dari cadangan ${backupMoment(new Date(chosen.manifest.createdAt))}.`)), 'success');
          router.back();
        } catch (error) {
          logAppError('lainnya', error, 'pulihkan cadangan');
          say('Pemulihan gagal. Data di HP ini tidak berubah. Coba lagi, atau pilih file cadangan lain.', 'error');
        }
      })();
    });
  };

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: t.screenBackground }]} edges={['left', 'right', 'bottom']}>
      <AppHeader title={words('Cadangkan & Pulihkan')} onBack={() => router.back()} />
      {/*
        Empat kartu berurutan, masing-masing satu urusan dengan judul, keterangan, dan tombolnya sendiri (pemilik 28/11/2026:
        halaman sebelumnya "berantakan, tidak intuitif"; Log Q-405): Cadangkan data → Cadangan otomatis → Riwayat cadangan →
        Pulihkan data (paling bawah sejak pemilik 04/12/2026, Log Q-471).
      */}
      <ScrollView ref={scrollRef} contentContainerStyle={[contentStyle, { padding: size.screenGutter, gap: t.space.lg }]}>
        <SectionCard title={words('Cadangkan data')}>
          {/* Kapan memakai kartu ini (pemilik 04/12/2026, Log Q-471), sama dengan keterangan kartu Pulihkan data */}
          <AppText variant="caption">{words('Buat cadangan saat itu juga, misalnya di tengah hari, setelah mengubah banyak produk, sebelum ganti HP, atau lainnya.')}</AppText>
          {/* Status sama dengan tile Dashboard: kapan + di mana salinan aman terakhir (Log Q-403), langsung di atas tombolnya */}
          <View style={[styles.lineTop, { gap: t.space.sm }]}>
            {/* Aman: centang berisi hijau (pemilik 03/12/2026, Log Q-460; sebelumnya centang bergaris) */}
            <LineIcon name={status.warning ? 'alert-outline' : 'check-circle'} size={24} color={status.warning ? colors.warning : colors.success} variant="bodyStrong" isLowercaseCentered />
            {/* Satu kalimat yang turun baris hanya bila tidak muat (pemilik 01/12/2026, sama dengan tile Dashboard Q-413): kapan
                tebal, tempatnya biasa, dalam satu teks bersambung */}
            <AppText variant="bodyStrong" style={styles.flex}>
              {words(status.text)}
              {status.place && <AppText>{` ${status.place}`}</AppText>}
            </AppText>
          </View>
          {/* Kenapa masih kuning padahal ada backup di HP (otomatis / folder HP, Log Q-400): ⓘ untuk keadaan yang membingungkan (Q-214) */}
          {isPhoneOnly && <InfoText>{words('Cadangan yang ada tersimpan di HP ini, jadi ikut hilang bila HP hilang atau rusak.')}</InfoText>}
          <AppButton label={words('Buat Cadangan')} icon="content-save-outline" onPress={() => void create()} />
          {/* Gambar alur letak salinan (pemilik 28/11/2026), penjelasannya di dialog seperti "Cara hitung keuntungan". Tautan hijau
              seperti tautan lain di halaman ini (pemilik 01/12/2026; dulu baris polos bertulisan gelap) */}
          <View style={linkTight}>
            {/* Ikon & jaraknya sama dengan status "✓ Backup terakhir" di atasnya (24 dp, jarak 8 dp; pemilik 01/12/2026) */}
            <AppButton label={words('Cadangan mana yang aman?')} icon="information-outline" iconSize={24} iconGap={t.space.sm} variant="text" navigate edge="start" onPress={() => setHelpOpen(true)} />
          </View>
        </SectionCard>

        {/* Kartu sendiri: sakelarnya di samping judul (Log Q-467) */}
        <View
          onLayout={(event) => {
            if (!fixTopic || hasScrolledToFixRef.current) return;
            hasScrolledToFixRef.current = true;
            // y = jarak kartu dari atas isi gulir; dikurangi sedikit supaya judul kartu tidak menempel ke header
            scrollRef.current?.scrollTo({ y: Math.max(0, event.nativeEvent.layout.y - t.space.sm), animated: true });
          }}
        >
          <AutoBackupSection onChange={reloadAll} />
        </View>

        <SectionCard title={words('Riwayat cadangan')}>
          {safety.records.length === 0 ? (
            // Cadangan otomatis di HP ikut tercatat sejak Log Q-418, jadi "Setiap cadangan" mencakup semuanya (pemilik 30/11/2026:
            // "disimpan atau dikirim" terkesan memisahkan cadangan otomatis)
            <AppText variant="caption">{words('Belum ada. Setiap cadangan, termasuk cadangan otomatis, tercatat di sini.')}</AppText>
          ) : (
            <>
              {safety.records.slice(0, HISTORY_SHOWN).map((record) => (
                <HistoryRow key={record.at + record.place} record={record} now={now} />
              ))}
              {safety.records.length > HISTORY_SHOWN && (
                <AppButton label={`Lihat semua (${safety.records.length})`} variant="text" navigate edge="start" onPress={() => setHistoryOpen(true)} />
              )}
            </>
          )}
        </SectionCard>

        <SectionCard title={words('Pulihkan data')}>
          <AppText variant="caption">{words('Mengganti semua data di HP ini dengan isi file cadangan, misalnya saat pindah ke HP baru.')}</AppText>
          <AppButton label={words('Pilih File Cadangan')} variant="secondary" icon="file-restore-outline" onPress={() => void pickFile()} />
          {kept.length > 0 && (
            <>
              {/*
               * Daftar cadangan di HP bisa dibuka-tutup (pemilik 01/12/2026: "dibuat seperti dropdown"), tertutup bawaannya:
               * memulihkan dari cadangan di HP jarang dilakukan, jadi kartu tetap pendek. Jumlahnya disebut supaya user tahu
               * isinya tanpa membuka.
               */}
              <ExpandToggle
                isOpen={isKeptOpen}
                accessibilityLabel={words(`Atau pilih cadangan di HP ini, ${kept.length} cadangan`)}
                onToggle={() => setKeptOpen((open) => !open)}
                // Tinggi tampak = tinggi teks, supaya jarak ke tepi bawah kartu sama dengan kartu lain (pemilik 01/12/2026);
                // area sentuh ditambah 12 dp di atas & bawah = ±48 dp (masih di dalam kartu, jadi berlaku juga di Android).
                // Jarak atas sedikit lebih lebar dari jarak bawahnya: area sentuh tidak menempel ke [Pilih File Cadangan], supaya
                // tidak salah tekan (pemilik 01/12/2026)
                hitSlop={KEPT_TOGGLE_SLOP}
                style={{ marginTop: t.space.sm }}
              >
                <AppText variant="bodyStrong" style={klasik ? styles.flex : styles.shrink}>{words(`Atau pilih cadangan di HP ini (${kept.length})`)}</AppText>
              </ExpandToggle>
              {isKeptOpen && kept.map((b) => (
                <Pressable
                  key={b.uri}
                  accessibilityRole="button"
                  accessibilityLabel={words(`${KEPT_LABEL[b.kind]}, ${backupMoment(new Date(b.createdAt))}. Pulihkan`)}
                  onPressIn={() => pressFeedback(mode)}
                  unstable_pressDelay={LIST_PRESS_DELAY}
                  onPress={() => void check(() => openKeptBackup(b))}
                  style={({ pressed }) => [
                    styles.kept,
                    { borderRadius: t.radius.button, padding: t.space.md, gap: t.space.sm, borderWidth: klasik ? t.border.card : 1, borderColor: klasik ? colors.outline : colors.outlineVariant },
                    klasik && raised('neutral', pressed),
                  ]}
                >
                  {({ pressed }) => (
                    <>
                      <Icon name={b.kind === 'pengaman' ? 'shield-check-outline' : 'history'} size={24} color={colors.primary} />
                      <View style={[styles.flex, { gap: 2 }]}>
                        <AppText variant="bodyStrong">{words(KEPT_LABEL[b.kind])}</AppText>
                        <AppText variant="caption">{backupMoment(new Date(b.createdAt))}</AppText>
                      </View>
                      {/* Klasik: baris sudah timbul (= bisa ditekan), jadi tanpa › (sama dengan Hutang & Riwayat, Log Q-449) */}
                      {!klasik && <Icon name="chevron-right" size={24} color={colors.onSurfaceVariant} />}
                      {pressed && <PressOverlay contentColor={colors.onSurface} radius={t.radius.button} />}
                    </>
                  )}
                </Pressable>
              ))}
            </>
          )}
        </SectionCard>
      </ScrollView>

      {isHelpOpen && <BackupSafetyDialog onClose={() => setHelpOpen(false)} />}
      {fixTopic && <BackupFixDialog topic={fixTopic} onClose={closeFixHelp} />}
      {/* Semua catatan riwayat (paling banyak 30, Log Q-403); baru digambar saat dibuka dari [Lihat semua] */}
      {isHistoryOpen && (
        <BottomSheet visible title={words('Riwayat cadangan')} onClose={() => setHistoryOpen(false)}>
          <View style={{ gap: t.space.sm }}>
            {safety.records.map((record) => (
              <HistoryRow key={record.at + record.place} record={record} now={now} />
            ))}
          </View>
        </BottomSheet>
      )}

      {asking && (
        <ConfirmDialog visible danger title={words('Pulihkan cadangan?')} confirmLabel={words('Pulihkan')} onCancel={cancelRestore} onConfirm={restore}>
          <AppText>{noBreak(words(restoreConfirmText(asking.manifest, { hasCart: asking.hasCart })))}</AppText>
        </ConfirmDialog>
      )}
      {saving && (
        <ConfirmDialog
          visible
          stacked
          title={words('File cadangan sudah tersimpan?')}
          confirmLabel="Sudah tersimpan"
          onConfirm={() => {
            markBackupSaved(saving.place);
            reloadLast();
            setSaving(null);
            say(noBreak(`Cadangan tercatat: ${saving.backup.manifest.counts.products} produk, ${saving.backup.manifest.counts.transactions} transaksi.`), 'success');
          }}
          extraAction={{
            label: 'Simpan lagi',
            onPress: () => {
              // Build native: kembali ke lembar tujuan (dialog ini ditutup dulu); Expo Go: menu Bagikan lagi
              if (restrictedShareAvailable) setSaving(null);
              void offerSave(saving.backup);
            },
          }}
          cancelLabel="Belum"
          onCancel={() => {
            setSaving(null);
            say('Cadangan belum tersimpan. Tekan Buat Cadangan lagi kapan saja.', 'info');
          }}
        >
          <AppText>
            {noBreak(
              saving.placeName
                ? `Pastikan file ${saving.backup.name} sudah terkirim atau tersimpan di ${saving.placeName}. Bila tadi dibatalkan, tekan Simpan lagi.`
                : `Pastikan file ${saving.backup.name} sudah terkirim ke WhatsApp, atau tersimpan di Google Drive. Bila tadi dibatalkan, tekan Simpan lagi.`,
            )}
          </AppText>
        </ConfirmDialog>
      )}
      {choosing && (
        <ShareTargetSheet
          title={words('Simpan cadangan ke')}
          // UU PDP 2022 (pemilik 12/12/2026, Log Q-539): file cadangan berisi data pelanggan; peringatan di langkah memilih tujuan
          // (saat file bisa terkirim ke orang lain), bukan saat [Buat Cadangan]. Backup otomatis ke Drive toko sendiri tanpa peringatan
          note="File berisi data pelanggan (nama, No. HP, hutang). Kirim hanya ke tempat milik Anda sendiri."
          targets={choosing.targets}
          busy={isOpeningTarget}
          onChoose={(target) => void saveTo(target)}
          onClose={() => {
            setChoosing(null);
            say('Cadangan belum tersimpan. Tekan Buat Cadangan lagi kapan saja.', 'info');
          }}
        />
      )}
      {problem && (
        <ConfirmDialog visible title="File tidak bisa dipakai" cancelLabel="OK" onCancel={() => setProblem(null)}>
          <AppText>{noBreak(words(problem.message))}</AppText>
          {/* Keterangan teknis di semua varian (pemilik 02/12/2026, Log Q-450/Q-451): foto layar dari toko langsung menunjukkan
              penyebab file ditolak (ukuran, awal isi). Diawali apa yang bisa dilakukan user (pemilik: frasa "untuk tim Cuanku"
              membingungkan karena yang membaca user; Log Q-453) */}
          {problem.detail ? <AppText variant="caption">{`Bila perlu bantuan, kirim foto layar ini. Rincian: ${problem.detail}`}</AppText> : null}
        </ConfirmDialog>
      )}
      {/* Keterangan selalu tampil (pemilik 02/12/2026, Log Q-448: "gunakan keterangan umum … tapi selalu tampil"): cadangan besar
          bisa beberapa detik, supaya user awam tahu harus menunggu */}
      {progress && <ProgressDialog visible text={progress} hint="Mohon tunggu, bisa sampai beberapa detik." />}
      {pin.element}
    </SafeAreaView>
  );
}

/** Satu baris riwayat backup: ikon tempat + "28 Nov 14.30 · WhatsApp"; salinan yang hanya di HP berwarna peringatan. */
function HistoryRow({ record, now }: { record: BackupRecord; now: Date }) {
  const { t } = useAppTheme();
  const isSafe = isOffPhone(record.place);
  return (
    <View style={[styles.lineTop, { gap: t.space.sm }]}>
      <LineIcon name={PLACE_ICON[record.place]} size={22} color={isSafe ? colors.primary : colors.warning} variant="body" />
      <AppText num style={[styles.flex, !isSafe && { color: colors.onWarningContainer }]}>
        {historyLine(record, now)}
      </AppText>
    </View>
  );
}

/** Area sentuh tambahan baris "Atau pilih cadangan di HP ini" (lihat pemakaiannya). */
const KEPT_TOGGLE_SLOP = { top: 12, bottom: 12 };

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  lineTop: { flexDirection: 'row', alignItems: 'flex-start' },
  kept: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surfaceContainerLowest },
  shrink: { flexShrink: 1 },
});
