import { router, useNavigation } from 'expo-router';
import { useEffect, useState } from 'react';
import { BackHandler, Pressable, ScrollView, StyleSheet, View, type NativeEventSubscription } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ownerPin } from '@/build/edition';
import { preview } from '@/build/preview';
import { AppText } from '@/components/AppText';
import { pressFeedback } from '@/components/feedback';
import { useGrid } from '@/components/grid';
import { Icon, type IconName } from '@/components/Icon';
import { TodaySummary, type TodayData } from '@/components/TodaySummary';
import { contentStyle, useScrollEndSpace } from '@/components/layout';
import { MenuTile, type TileTone } from '@/components/MenuTile';
import { useBackupWords } from '@/components/useBackupWords';
import { useDismissedToday } from '@/components/useDismissedToday';
import { driveUploadWarning, onDriveUploadChange } from '@/sync/google-drive';
import { Notice } from '@/components/Notice';
import { PressOverlay } from '@/components/PressOverlay';
import { StoreLinkBanner } from '@/components/StoreLinkBanner';
import { useToast } from '@/components/Toast';
import { useFocusData } from '@/components/useFocusData';
import { useNightBackupHealth } from '@/components/useNightBackupHealth';
import { useScrollClamp } from '@/components/useScrollClamp';
import { readFreeStorage } from '@/db/memori';
import { loadSavedStoreName } from '@/db/pengaturan';
import { readBackupSafety } from '@/db/riwayat-cadangan';
import { listDebts } from '@/db/hutang';
import { shoppingPlaceMap } from '@/db/belanja';
import { listPeriods } from '@/db/loyalitas';
import { formatShortDate } from '@/domain/kalender';
import { parseDayKey } from '@/domain/laporan-halaman';
import { periodStatus } from '@/domain/loyalitas-periode';
import { countOpenOrders } from '@/db/pesanan';
import { listProducts } from '@/db/produk';
import { historySummary } from '@/db/transaksi-baca';
import { backupStatus } from '@/domain/backup-riwayat';
import { ALL_FEATURES, dashboardMenus, productTileCaption, shoppingTileCaption, type MenuId } from '@/domain/dashboard';
import { toDashboardFeatures } from '@/domain/fitur';
import type { DashboardExample } from '@/preview';
import { useStoreLink } from '@/sync/StoreLink';
import { totalDebt } from '@/domain/hutang';
import { stockAlertCounts } from '@/domain/produk';
import { storageWarning } from '@/domain/memori';
import { notaStoreName } from '@/domain/nota';
import { formatRupiah } from '@/domain/rupiah';
import { formatTanggalPanjang } from '@/domain/tanggal';
import { useAppTheme } from '@/theme/ThemeContext';
import { colors, lineRatio, size } from '@/theme/tokens';

/** Data ringkasan hari ini: Penjualan & jumlah transaksi Valid hari ini (rumus Penjualan E.4 = Σ Total), hutang belum lunas. */

/** Tanggal selesai periode Loyalitas yang Aktif ("YYYY-MM-DD"), atau null; untuk tile "Periode berakhir 20 Mar" (Log Q-77 d). */
const loadLoyaltyEnd = () => listPeriods().find((period) => periodStatus(period, new Date()) === 'AKTIF')?.end ?? null;

/**
 * Ringkasan sungguhan dari HP ini (08/11/2026, Log Q-151): sama dengan ringkasan Riwayat Transaksi "Hari ini · Semua"
 * (transaksi dibatalkan tidak dihitung) dan total semua hutang pelanggan (§2.12). Fungsi tetap untuk useFocusData.
 */
export const loadToday = (): Omit<TodayData, 'lowStock' | 'outOfStock'> => {
  const todaySummary = historySummary({ period: 'hari-ini', query: '' }, new Date());
  return { sales: todaySummary.total, transactions: todaySummary.valid, unpaidDebt: totalDebt(listDebts()) };
};

const MENU: Record<MenuId, { label: string; icon: IconName; tone: TileTone; page?: string }> = {
  transaksi: { label: 'Catat Transaksi', icon: 'cash-register', tone: 'primary', page: 'T-01' },
  pesanan: { label: 'Pesanan', icon: 'clipboard-text-clock-outline', tone: 'c', page: 'Q-285' },
  produk: { label: 'Kelola Produk & Stok', icon: 'package-variant-closed', tone: 'a', page: 'P-01' },
  // Hutang dan Rencana Belanja bertukar posisi beserta warnanya (pemilik 19/11/2026, Log Q-295)
  rencana: { label: 'Rencana Belanja', icon: 'clipboard-list-outline', tone: 'b', page: 'R-01' },
  hutang: { label: 'Hutang', icon: 'notebook-outline', tone: 'c', page: 'T-16' },
  laporan: { label: 'Laporan', icon: 'chart-box-outline', tone: 'a', page: 'L-01' },
  loyalitas: { label: 'Loyalitas', icon: 'gift-outline', tone: 'b', page: 'Y-01' },
  backup: { label: 'Cadangkan & Pulihkan', icon: 'backup-restore', tone: 'c' },
  pengaturan: { label: 'Pengaturan Toko', icon: 'cog-outline', tone: 'c', page: 'U-02' },
};

/** Tombol Kembali HP ditekan lagi dalam selang ini → keluar aplikasi (Dashboard sebagai halaman pertama). */
const EXIT_WINDOW_MS = 2000;

/** U-01 Dashboard (spesifikasi B.2): ringkasan hari ini di atas, lalu menu grid berlabel. */
export default function DashboardScreen() {
  const { mode, t } = useAppTheme();
  // Isi berakhir di atas bilah navigasi HP + jarak lega (Log Q-383)
  const endSpace = useScrollEndSpace();
  const klasik = mode === 'klasik';
  const toast = useToast();
  // Istilah cadangan per mode (Log Q-470): tile, keterangan, dan pita cadangan malam
  const words = useBackupWords();
  const { link } = useStoreLink();
  /*
   * Keadaan contoh Pratinjau (build pengembangan saja, Log Q-378): 'cms' = keadaan sungguhan. Di build UAT/pilot tidak ada
   * contoh, jadi menu selalu mengikuti pengaturan fitur dari CMS (HP sudah diaktifkan) atau semua fitur (belum diaktifkan).
   */
  const [example, setExample] = useState<DashboardExample | 'cms'>(link ? 'cms' : 'normal');
  const exampleState = preview && example !== 'cms' ? preview.DASHBOARD_EXAMPLES[example] : null;
  const features = exampleState ? exampleState.features : link ? toDashboardFeatures(link.features) : ALL_FEATURES;
  // Stok menipis dan stok habis (dipisah, Log Q-302) dari produk di HP ini; Penjualan, jumlah transaksi, dan hutang dari transaksi
  // sungguhan (Q-151). Keadaan contoh lain di Pratinjau (toko baru buka, fitur dimatikan) tetap memakai angka contohnya.
  // Dibaca ulang saat Dashboard tampil lagi
  const [products] = useFocusData(listProducts);
  const [today] = useFocusData(loadToday);
  const [loyaltyEnd] = useFocusData(loadLoyaltyEnd);
  // Pesanan belum dibayar (tile Pesanan, Log Q-294)
  const [openOrders] = useFocusData(countOpenOrders);
  // Pengingat tile Backup & Restore: salinan terakhir yang aman di luar HP + tempatnya (Log Q-399, Q-403), hari kalender
  const [safety, reloadSafety] = useFocusData(readBackupSafety);
  const scrollClamp = useScrollClamp();
  const backup = backupStatus(safety.records, safety.hasAutoBackupOnPhone, new Date());
  const loyaltyEndDate = loyaltyEnd ? parseDayKey(loyaltyEnd) : null;
  // Sisa memori HP dibaca ulang setiap Dashboard tampil (Log Q-101 f); Pratinjau bisa memakai angka contoh
  const [freeStorage] = useFocusData(readFreeStorage);
  const [nightHealth] = useNightBackupHealth();
  // Unggahan otomatis ke Google Drive yang masih gagal (Log Q-474). Begitu percobaan unggah selesai (2 detik setelah aplikasi
  // dibuka / kembali aktif), pita ini dan tile cadangan dibaca ulang tanpa menunggu Dashboard tampil lagi
  const [driveWarning, reloadDriveWarning] = useFocusData(driveUploadWarning);
  useEffect(
    () =>
      onDriveUploadChange(() => {
        reloadDriveWarning();
        reloadSafety();
      }),
    [reloadDriveWarning, reloadSafety],
  );
  // Pita cadangan boleh ditutup untuk hari ini (Log Q-474); besok tampil lagi bila keadaannya masih sama
  const [isNightNoticeClosed, closeNightNotice] = useDismissedToday('dashboard.pita-cadangan-malam');
  const [isDriveNoticeClosed, closeDriveNotice] = useDismissedToday('dashboard.pita-unggah-drive');
  // Judul = nama toko dari CMS (edisi lengkap, HP sudah diaktifkan); tanpa CMS (edisi skripsi / belum diaktifkan) = nama
  // toko yang diisi di Pengaturan Toko, sama dengan nama di nota dan nama file cadangan (Log Q-433). Dibaca ulang saat
  // Dashboard tampil lagi, jadi langsung berganti setelah nama diubah di Pengaturan Toko
  const [savedStoreName] = useFocusData(loadSavedStoreName);
  const storeTitle = link?.storeName ?? notaStoreName(savedStoreName, null);
  const [exampleStorage, setExampleStorage] = useState<number | null>(null);
  const storage = storageWarning(exampleStorage ?? freeStorage);
  // Tile Kelola Produk = keadaan stok (semua produk menipis/habis); kartu ringkasan = peringatan yang masih perlu ditindak:
  // produk yang sudah diurus di Rencana Belanja (direncanakan, sedang dibelanjakan, belum masuk stok) tidak dihitung lagi,
  // sama dengan tandanya di tab Stok Menipis (pemilik 19/11/2026, Log Q-308; aturan tile vs ringkasan Log Q-79 B). Rencana
  // Belanja dimatikan → tidak ada tanda, semua dihitung
  const [shoppingPlaces] = useFocusData(shoppingPlaceMap);
  const stockAll = stockAlertCounts(products);
  const stockTodo = features.rencana ? stockAlertCounts(products.filter((product) => !shoppingPlaces[product.id]?.length)) : stockAll;
  // Angka contoh hanya untuk keadaan contoh selain "Semua fitur aktif (data HP ini)"
  const data = { ...(exampleState && example !== 'normal' ? exampleState.data : today), lowStock: stockTodo.low, outOfStock: stockTodo.out };
  const allMenus = dashboardMenus(features, data.unpaidDebt, openOrders);
  // Pengaturan Toko: Klasik = tile terakhir (berlabel besar); Modern = ikon ⚙ saja di pojok kanan atas
  // (Q-21b: di Modern label hanya untuk ikon yang ambigu/tidak familiar; nama tetap dibacakan pembaca layar)
  const settingsInCorner = !klasik && allMenus.includes('pengaturan');
  const menus = settingsInCorner ? allMenus.filter((id) => id !== 'pengaturan') : allMenus;
  // Jarak antar tile 16 dp di kedua mode (revisi pemilik: sebelumnya terlalu rapat, apalagi dengan sisi timbul)
  const gap = klasik ? t.space.lg : t.space.md;
  const grid = useGrid(gap, { count: menus.length });
  const fullWidth = grid.itemWidth * grid.columns + gap * (grid.columns - 1);

  // navigate (bukan push): ketukan ganda pada tile tidak membuka halaman yang sama dua kali di tumpukan halaman
  /*
   * Dashboard = halaman pertama aplikasi. Tombol Kembali HP saat tidak ada halaman di bawahnya: tekan pertama → pesan,
   * tekan kedua dalam 2 detik → keluar (perilaku bawaan Android), supaya aplikasi tidak tertutup karena tidak sengaja
   * tertekan (pemilik 05/11/2026). Bila ada halaman di bawahnya (mis. daftar Pratinjau), Kembali tetap ke halaman itu.
   * Hanya aktif selama Dashboard tampil (pendengar "focus"/"blur" biasa, kinerja 02/11/2026).
   */
  const navigation = useNavigation();
  useEffect(() => {
    let lastPress = 0;
    let sub: NativeEventSubscription | undefined;
    const onBack = () => {
      if (router.canGoBack()) return false;
      const now = Date.now();
      if (now - lastPress < EXIT_WINDOW_MS) return false;
      lastPress = now;
      toast.show('Tekan tombol Kembali sekali lagi untuk keluar dari aplikasi.', 'info');
      return true;
    };
    const listen = () => {
      sub?.remove();
      sub = BackHandler.addEventListener('hardwareBackPress', onBack);
    };
    const stop = () => {
      sub?.remove();
      sub = undefined;
    };
    listen();
    const offFocus = navigation.addListener('focus', listen);
    const offBlur = navigation.addListener('blur', stop);
    return () => {
      stop();
      offFocus();
      offBlur();
    };
  }, [navigation, toast]);

  const open = (id: MenuId) => {
    if (id === 'pengaturan') {
      router.navigate('/u02');
      return;
    }
    if (id === 'produk') {
      router.navigate('/p01');
      return;
    }
    if (id === 'transaksi') {
      router.navigate('/t01');
      return;
    }
    if (id === 'pesanan') {
      router.navigate('/pesanan');
      return;
    }
    if (id === 'hutang') {
      router.navigate('/t16');
      return;
    }
    if (id === 'laporan') {
      router.navigate('/l01');
      return;
    }
    if (id === 'rencana') {
      router.navigate('/r01');
      return;
    }
    if (id === 'loyalitas') {
      router.navigate('/y01');
      return;
    }
    if (id === 'backup') router.navigate('/b01');
  };

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: t.screenBackground }]} edges={['top', 'left', 'right']}>
      {/* Pita "PIN diingat · [Kunci sekarang]" (Log Q-179), di atas isi yang digulir; Dashboard tanpa header biasa */}
      {ownerPin && <ownerPin.PinRememberBanner />}
      {/* Posisi gulir dijaga tidak melewati ujung isi saat Dashboard memendek (mis. Klasik → Modern, Log Q-402) */}
      <ScrollView {...scrollClamp} contentContainerStyle={[contentStyle, { paddingHorizontal: size.screenGutter, paddingTop: t.space.sm, paddingBottom: endSpace, gap: t.space.lg }]}>
        {/* Nama toko + tanggal hari ini (Modern: Pengaturan di kanan) */}
        <View style={[styles.headRow, { gap: t.space.sm }]}>
          <View style={[styles.flex, { gap: 2 }]}>
            <AppText variant="title" accessibilityRole="header">
              {storeTitle}
            </AppText>
            <AppText color="onSurfaceVariant">{formatTanggalPanjang(new Date())}</AppText>
          </View>
          {settingsInCorner && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Pengaturan Toko"
              onPressIn={() => pressFeedback(mode)}
              onPress={() => open('pengaturan')}
              style={[styles.settings, { marginTop: settingsIconShift(t.text.title), marginRight: SETTINGS_RIGHT_SHIFT }]}
            >
              {({ pressed }) => (
                <>
                  <Icon name="cog-outline" size={SETTINGS_ICON} color={colors.onSurface} />
                  {pressed && <PressOverlay contentColor={colors.onSurface} radius={999} />}
                </>
              )}
            </Pressable>
          )}
        </View>

        <StoreLinkBanner />
        {storage && (
          <Notice tone={storage.tone} title={storage.title}>
            {storage.message}
          </Notice>
        )}
        {/* Backup malam (pemilik 30/11/2026, Log Q-420): pita, bukan dialog, supaya tidak menghalangi kasir yang sedang melayani;
            hilang sendiri setelah izinnya beres / malam berikutnya berjalan */}
        {nightHealth && (nightHealth.isMissed || nightHealth.problems.length > 0) && !isNightNoticeClosed && (
          <Notice
            tone="warning"
            title={words(nightHealth.isMissed ? 'Tadi malam cadangan otomatis tidak berjalan' : 'Cadangan malam bisa tidak berjalan')}
            // [Perbaiki] membuka halaman cadangan, digulir ke Cadangan otomatis + dialog cara memperbaiki (Log Q-475)
            action={{ label: 'Perbaiki', icon: 'cog-outline', onPress: () => router.navigate({ pathname: '/b01', params: { perbaiki: 'malam' } }) }}
            onDismiss={closeNightNotice}
          >
            {nightHealth.isMissed
              ? words('HP mungkin mati, tanpa internet, atau ada pengaturan di HP yang membatasi aplikasi Cuanku saat ditutup. Data kemarin dicadangkan saat Cuanku dibuka hari ini.')
              : 'Ada pengaturan di HP yang membatasi aplikasi Cuanku saat ditutup.'}
          </Notice>
        )}
        {/* Cadangan di HP sudah dibuat, tetapi belum sampai ke Google Drive (pemilik 04/12/2026, Log Q-474): tanpa pita ini
            unggahan yang terus gagal tidak terlihat dari Dashboard, padahal salinan di HP ikut hilang bila HP hilang */}
        {driveWarning && !isDriveNoticeClosed && (
          <Notice
            tone="warning"
            title={words('Cadangan belum terunggah ke Google Drive')}
            action={{ label: 'Perbaiki', icon: 'cog-outline', onPress: () => router.navigate({ pathname: '/b01', params: { perbaiki: 'drive' } }) }}
            onDismiss={closeDriveNotice}
          >
            {/* Kemungkinan penyebab disebut, karena ada [Perbaiki] (pemilik 04/12/2026, Log Q-475) */}
            {driveWarning === 'PERLU_IZIN'
              ? words('Izin Google Drive untuk Cuanku perlu diberikan lagi, jadi cadangan belum bisa diunggah.')
              : words('Kemungkinan HP tanpa internet, Penghemat Data menahan unggahan, atau ruang Google Drive penuh. Dicoba lagi sendiri saat aplikasi dibuka.')}
          </Notice>
        )}

        <TodaySummary data={data} onLowStock={() => router.navigate({ pathname: '/p01', params: { tab: 'menipis' } })} onHistory={() => router.navigate('/t12')} />

        <View style={{ gap: t.space.sm }}>
          <AppText variant="section" accessibilityRole="header">
            Menu
          </AppText>
          <View style={[styles.grid, { gap }]}>
            {menus.map((id, i) => {
              const menuInfo = MENU[id];
              // Jumlah menu ganjil: menu terakhir selebar penuh, tidak sendirian setengah baris
              const lastAlone = i === menus.length - 1 && menus.length % grid.columns === 1 && grid.columns > 1;
              return (
                <MenuTile
                  key={id}
                  icon={menuInfo.icon}
                  // Hanya tile cadangan yang istilahnya per mode (Log Q-470); nama menu lain tidak memuat kata cadangan
                  label={id === 'backup' ? words(menuInfo.label) : menuInfo.label}
                  /*
                   * Aturan keterangan kecil (pemilik 03/11/2026, Log Q-79 B): tile = keadaan menunya (Hutang: total hutang;
                   * Kelola Produk: jumlah stok menipis), kartu ringkasan = angka hari ini + peringatan yang perlu ditindak. Stok
                   * menipis memang keduanya, jadi tampil di tile dan sebagai kotak kuning [Lihat] di ringkasan.
                   * INGAT (pemilik 03/11/2026, Log Q-77 d): saat fiturnya dikoding, tambah Rencana Belanja "n produk direncanakan"
                   * dan Loyalitas "Periode berakhir 30 Nov"; Catat Transaksi dan Laporan tanpa keterangan (angkanya sudah di
                   * ringkasan hari ini).
                   * INGAT (pemilik 04/11/2026, usulan AI Log Q-90 d): saat Fitur 6 dikoding, Backup & Restore diberi
                   * "Cadangan terakhir: 3 hari lalu" / "Belum pernah dicadangkan" sebagai pengingat (warna peringatan bila belum pernah
                   * atau sudah lama); waktu restore tidak ditampilkan di tile.
                   * Keadaan kosong / tidak ada yang perlu ditindak = tanpa keterangan, hanya nama menu (pemilik 28/11/2026, Log
                   * Q-397): "Stok aman", "Semua lunas", "Belum ada pesanan/rencana" dihapus, supaya keterangan yang muncul
                   * selalu berarti "ada yang perlu dilihat". Pengecualian, karena mengingatkan sesuatu yang perlu dibuat: Backup
                   * "Belum pernah backup" (pengaman data) dan Loyalitas "Belum ada periode" (pemilik 28/11/2026).
                   */
                  sub={
                    id === 'pesanan'
                      ? openOrders > 0
                        ? `${openOrders} belum dibayar`
                        : undefined
                      : id === 'hutang'
                      ? data.unpaidDebt > 0
                        ? 'Total'
                        : undefined
                      : id === 'produk'
                        ? productTileCaption({ lowStock: stockAll.low, outOfStock: stockAll.out })
                        : id === 'rencana'
                          ? shoppingTileCaption(shoppingPlaces)
                          : id === 'backup'
                            ? // Kapan + di mana dalam satu kalimat berkelanjutan, turun baris hanya bila tidak muat
                              // ("Backup terakhir: hari ini di WhatsApp", pemilik 30/11/2026, Log Q-403, Q-413)
                              words([backup.text, backup.place].filter(Boolean).join(' '))
                          : id === 'loyalitas'
                            ? loyaltyEndDate
                              ? `Periode berakhir ${formatShortDate(loyaltyEndDate, false)}`
                              : 'Belum ada periode'
                            : undefined
                  }
                  subAmount={id === 'hutang' && data.unpaidDebt > 0 ? formatRupiah(data.unpaidDebt) : undefined}
                  // Pengingat Backup (Q-90 d, Q-222 no.3): kuning tebal bila belum pernah atau lebih dari 7 hari
                  subWarning={id === 'backup' && backup.warning}
                  tone={menuInfo.tone}
                  style={{ width: lastAlone ? fullWidth : grid.itemWidth }}
                  onPress={() => open(id)}
                />
              );
            })}
          </View>
        </View>

        {/* Alat pratinjau: hanya di build pengembangan (Log Q-378) */}
        {preview && <preview.DashboardPreview example={example} onExampleChange={setExample} exampleStorage={exampleStorage} onExampleStorageChange={setExampleStorage} />}
      </ScrollView>
    </SafeAreaView>
  );
}

// Tombol ⚙ Pengaturan (Modern) di samping nama toko: ujung atas gambar ⚙ sejajar garis atas huruf kapital nama toko
// (pemilik 21/11/2026, Log Q-360); bidang tekan 48 dp dan latar bulat saat ditekan tetap. Dihitung dari ukuran font:
// Plus Jakarta Sans Bold (judul) tinggi atas 1,038, bawah 0,222, kapital 0,745; gambar cog-outline MaterialCommunityIcons
// berjarak 0,084 × ukuran ikon dari atas kotak ikonnya. Hasilnya negatif: tombol naik sedikit di atas baris nama toko
const SETTINGS_ICON = 28;
function settingsIconShift(titleSize: number): number {
  const titleLine = Math.round(titleSize * lineRatio.title);
  const capTop = (titleLine - (1.038 + 0.222) * titleSize) / 2 + (1.038 - 0.745) * titleSize;
  const glyphTop = (size.touchMin - SETTINGS_ICON) / 2 + 0.084 * SETTINGS_ICON;
  return Math.round(capTop - glyphTop);
}
// Ujung kanan gambar ⚙ segaris tepi kanan kartu ringkasan (pemilik 21/11/2026, Log Q-360): gambar cog-outline berjarak
// 0,095 × ukuran ikon dari kanan kotak ikonnya, dan kotak ikon di tengah bidang tekan 48 dp → tombol digeser ke kanan
// sejauh itu (latar bulat saat ditekan ikut bergeser, masih di dalam jarak tepi layar 16 dp)
const SETTINGS_RIGHT_SHIFT = -Math.round((size.touchMin - SETTINGS_ICON) / 2 + 0.095 * SETTINGS_ICON);

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  headRow: { flexDirection: 'row', alignItems: 'flex-start' },
  settings: { width: size.touchMin, height: size.touchMin, borderRadius: 999, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
});
