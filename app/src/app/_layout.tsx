import {
  AtkinsonHyperlegibleNext_400Regular,
  AtkinsonHyperlegibleNext_600SemiBold,
  AtkinsonHyperlegibleNext_700Bold,
} from '@expo-google-fonts/atkinson-hyperlegible-next';
import { PlusJakartaSans_600SemiBold, PlusJakartaSans_700Bold, useFonts } from '@expo-google-fonts/plus-jakarta-sans';
import { Stack, type ErrorBoundaryProps } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { Pressable, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { preview } from '@/build/preview';
import { HideSplash, hideSplash } from '@/components/HideSplash';
import { KeyboardRoom } from '@/components/useKeyboardHeight';
import { NavBarScrim } from '@/components/NavBarScrim';
import { NavBarSimulation } from '@/components/NavBarSimulation';
import { UatProvider } from '@/components/UatChoices';

import { ScreenErrorBoundary } from '@/components/ScreenErrorBoundary';
import { ToastProvider } from '@/components/Toast';
import { logAppError } from '@/db/catatan-kesalahan';
import { PrinterDialogs } from '@/printer/usePrinter';
import { AutoBackupTrigger } from '@/components/useAutoBackup';
import { colors } from '@/theme/tokens';
import { OfflineStoreLinkProvider } from '@/sync/StoreLink';
import { AppThemeProvider } from '@/theme/ThemeContext';
import { ICON_FONT, ICON_FONT_FILE } from '@/components/Icon';

/*
 * Gambar pembuka tampil sampai halaman pertama tergambar (HideSplash), lalu memudar singkat. Bekerja di build Android lewat
 * pengaturan plugin expo-splash-screen di app.json: tanpa isi pengaturannya, plugin itu tidak memasang apa pun, sehingga dulu
 * layar kosong ±0,5 detik terlihat di antara gambar pembuka dan Dashboard (Log Q-523). Tulisan "Cuanku PoS"-nya gambar vektor dari
 * font judul aplikasi (`tools/splash-tulisan.py`, Log Q-527): gambar pembuka Android tidak bisa memuat teks.
 */
SplashScreen.preventAutoHideAsync();
SplashScreen.setOptions({ duration: 150, fade: true });

/*
 * Sambungan ke toko di CMS menurut edisi (Log Q-412): edisi lengkap menghubungi server CMS; edisi skripsi tanpa CMS (HP selalu
 * "belum diaktifkan", semua menu tampil). Kondisi ditulis langsung di sini supaya Metro membuang kode CMS dari paket edisi
 * skripsi (lihat `build/edition.ts`).
 */
const StoreLinkProvider: typeof OfflineStoreLinkProvider =
  process.env.EXPO_PUBLIC_APP_EDITION === 'skripsi'
    ? OfflineStoreLinkProvider
    : // eslint-disable-next-line @typescript-eslint/no-require-imports
      (require('@/sync/StoreLinkProvider') as typeof import('@/sync/StoreLinkProvider')).StoreLinkProvider;

/*
 * Bilah pembanding UAT di dalam halaman (Log Q-390): ada di pengembangan dan build UAT, tidak ada di build pilot. Kondisi
 * ditulis langsung di sini supaya Metro membuang modulnya dari paket pilot (lihat `build/variant.ts`).
 */
const UatSwitchFrame =
  process.env.EXPO_PUBLIC_APP_VARIANT === 'pilot'
    ? null
    : // eslint-disable-next-line @typescript-eslint/no-require-imports
      (require('@/uat/UatSwitchBar') as typeof import('@/uat/UatSwitchBar')).UatSwitchFrame;

/*
 * Kesalahan di luar tampilan (mis. di tombol atau proses latar) ikut dicatat di HP sebelum ditangani seperti biasa
 * (pengaman vital, Log Q-101 b). ErrorUtils hanya ada di HP (React Native), tidak di versi web.
 */
type GlobalErrorUtils = { getGlobalHandler: () => (error: unknown, fatal?: boolean) => void; setGlobalHandler: (handler: (error: unknown, fatal?: boolean) => void) => void };
const errorUtils = (globalThis as { ErrorUtils?: GlobalErrorUtils }).ErrorUtils;
if (errorUtils) {
  const previous = errorUtils.getGlobalHandler();
  errorUtils.setGlobalHandler((error, fatal) => {
    logAppError(fatal ? 'fatal' : 'lainnya', error);
    previous(error, fatal);
  });
}

/**
 * Cadangan terakhir bila tata letak akar sendiri gagal (mis. penyedia tema): tanpa tema dan komponen aplikasi, karena
 * justru bagian itu yang mungkin rusak. Kesalahan di dalam halaman ditangani ScreenErrorBoundary per halaman.
 */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  logAppError('fatal', error, 'tata letak akar');
  hideSplash();
  return (
    <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 16, backgroundColor: colors.background }}>
      <Text style={{ fontSize: 22, fontWeight: '700', color: colors.onSurface, textAlign: 'center' }}>Maaf, terjadi kesalahan</Text>
      <Text style={{ fontSize: 18, color: colors.onSurface, textAlign: 'center' }}>Data yang sudah tersimpan sebelumnya tetap aman. Tekan Coba lagi, atau tutup aplikasi lalu buka lagi.</Text>
      <Pressable accessibilityRole="button" onPress={retry} style={{ minHeight: 56, borderRadius: 8, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ fontSize: 18, fontWeight: '700', color: colors.onPrimary }}>Coba lagi</Text>
      </Pressable>
    </View>
  );
}

export default function RootLayout() {
  // Font lewat useFonts (jalan di Expo Go); nama keluarga = nama konstanta, lihat tokens.fonts
  const [loaded, error] = useFonts({
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    AtkinsonHyperlegibleNext_400Regular,
    AtkinsonHyperlegibleNext_600SemiBold,
    AtkinsonHyperlegibleNext_700Bold,
    // Font ikon ringkas (Log Q-362): dimuat sebelum halaman pertama, jadi ikon langsung tampil
    [ICON_FONT]: ICON_FONT_FILE,
  });

  if (!loaded && !error) return null;

  return (
    <SafeAreaProvider>
      <AppThemeProvider>
        {/* Pilihan pembanding UAT yang berlaku di semua halaman (Log Q-284, Q-286) */}
        <UatProvider>
        <ToastProvider>
          <StoreLinkProvider>
            <StatusBar style="dark" />
            {/* Animasi pindah halaman: geser dari kanan (pemilik 01/11/2026). Bawaan Android memudarkan dua halaman
                sehingga keduanya sempat bertumpuk transparan dan terlihat seperti kedipan; geser menjaga kedua halaman
                tetap utuh dan arahnya menjelaskan maju/mundur (Kembali = geser ke kanan) */}
            {/* Ruang keyboard HP untuk semua halaman (edge-to-edge: Android tidak memperkecil halaman lagi, Log Q-459) */}
            <KeyboardRoom>
            <Stack
              screenOptions={{ headerShown: false, animation: 'ios_from_right' }}
              // Setiap halaman dibungkus penangkap kesalahan: halaman yang error diganti layar "terjadi kesalahan",
              // halaman lain dan tombol Kembali tetap jalan (Log Q-101 b)
              // Alat uji web: tiruan bilah status + navigasi Android di setiap halaman (mode pengembangan, Log Q-283; di dalam
              // halaman karena navigator memasang penyedia jarak amannya sendiri); di HP tidak berbuat apa-apa
              screenLayout={({ children, route, navigation }) => {
                const screen = (
                  <ScreenErrorBoundary where={route.name} navigation={navigation}>
                    {children}
                    {/* Layar awal build UAT/pilot hanya mengalihkan ke Dashboard (HomeRedirect), jadi bukan halaman pertama */}
                    {(preview || route.name !== 'index') && <HideSplash />}
                  </ScreenErrorBoundary>
                );
                // Bilah pembanding UAT (bila sedang menguji satu pembanding) di atas halaman, di bawah bilah status tiruan
                return <NavBarSimulation>{UatSwitchFrame ? <UatSwitchFrame route={route}>{screen}</UatSwitchFrame> : screen}</NavBarSimulation>;
              }}
            >
              {/* Dashboard langsung tampil saat aplikasi dibuka, tanpa bergeser masuk (Log Q-523). Kembali ke Dashboard tetap
                  bergeser: animasinya milik halaman yang ditutup */}
              <Stack.Screen name="u01" options={{ animation: 'none' }} />
            </Stack>
            </KeyboardRoom>
            {/* Lapisan tembus pandang di belakang tombol bilah navigasi HP, di atas semua halaman (Log Q-411) */}
            <NavBarScrim />
            {/* Dialog printer (Menghubungkan / Mencetak / gagal) untuk semua halaman, T-11 */}
            <PrinterDialogs />
            {/* Cadangan otomatis harian bila sakelarnya menyala (Fitur 6.1 tahap 1): tidak menggambar apa pun */}
            <AutoBackupTrigger />
          </StoreLinkProvider>
        </ToastProvider>
        </UatProvider>
      </AppThemeProvider>
    </SafeAreaProvider>
  );
}
