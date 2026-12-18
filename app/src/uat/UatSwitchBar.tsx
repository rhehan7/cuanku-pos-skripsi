import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/AppText';
import { Icon } from '@/components/Icon';
import { Segmented } from '@/components/Segmented';
import { useUat } from '@/components/UatChoices';
import { useAppTheme } from '@/theme/ThemeContext';
import { colors, size } from '@/theme/tokens';
import { COMPARISONS, currentVersionIndex, isRouteComparison, versionShortLabel, type Version } from './comparisons';

/** Memasang satu versi: mode Klasik (calon user skripsi = user awam), pilihan semua halaman, Ukuran huruf. */
export function useApplyVersion() {
  const { mode, setMode, setFontScale } = useAppTheme();
  const { setChoices } = useUat();
  return (version: Version) => {
    if (mode !== 'klasik') setMode('klasik');
    if (version.uat) setChoices(version.uat);
    if (version.fontScale) setFontScale(version.fontScale);
  };
}

interface UatSwitchFrameProps {
  /** Halaman yang dibungkus (nama rute Expo Router + parameter alamat). */
  route: { name: string; params?: object };
  children: ReactNode;
}

/**
 * Bilah pembanding di dalam halaman (pemilik 28/11/2026, Log Q-390): selama satu pembanding sedang diuji (dibuka dari halaman
 * Pembanding UAT), bagian atas halaman berisi tombol segmen [Sekarang | Pembanding A] seperti [Klasik | Modern]. Fasilitator
 * berganti versi di halaman yang sama dalam sekejap, jadi user membandingkan komponen yang sama tanpa berpindah halaman.
 * - Pembanding lewat pilihan semua halaman (kolom cekung, letak pesan, …) dan Ukuran huruf: bilah ada di setiap halaman,
 *   karena pilihannya berlaku di mana-mana (mis. hapus barang di Keranjang, dibuka dari Catat Transaksi).
 * - Pembanding lewat alamat halaman (T-12 versi usulan, R-02 dua halaman, …): bilah hanya di halaman itu; berganti versi =
 *   halaman diganti (replace, bukan ditumpuk) dengan alamat versi lain.
 * Bilah menempati tempat bilah status (jarak aman atas), jadi halaman di bawahnya diberi jarak aman atas 0 supaya header
 * tidak berjarak dua kali. [✕] menutup bilah; buka lagi dari halaman Pembanding UAT. Tidak ada di build pilot (dimuat
 * lewat `require` bersyarat di `app/_layout.tsx`).
 */
export function UatSwitchFrame({ route, children }: UatSwitchFrameProps) {
  const { t, fontScale } = useAppTheme();
  const { choices, activeComparison, setActiveComparison } = useUat();
  const insets = useSafeAreaInsets();
  const applyVersion = useApplyVersion();
  const comparison = activeComparison ? COMPARISONS.find((item) => item.id === activeComparison) : undefined;
  const index = comparison ? currentVersionIndex(comparison, { choices, fontScale, route }) : -1;
  const isRouteBased = !!comparison && isRouteComparison(comparison);
  // Tidak di halaman Pembanding UAT sendiri (rute `uat`), dan pembanding lewat alamat hanya di halamannya
  const isShown = !!comparison && route.name !== 'uat' && (!isRouteBased || index >= 0);
  if (!comparison || !isShown) return <>{children}</>;

  const switchTo = (next: number) => {
    const version = comparison.versions[next];
    applyVersion(version);
    if (isRouteBased && next !== index) router.replace(version.href);
  };

  return (
    <View style={{ flex: 1 }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: t.space.xs,
          paddingTop: insets.top + t.space.xs,
          paddingBottom: t.space.xs,
          paddingLeft: size.screenGutter,
          paddingRight: t.space.xs,
          backgroundColor: colors.tertiaryContainer,
        }}
      >
        <View style={{ flex: 1, gap: 2 }}>
          {/* Judul pendek (nama lengkapnya ada di halaman Pembanding UAT): tidak terpotong di huruf Besar / HP 360 dp */}
          <AppText variant="caption" color="onTertiaryContainer">
            {`Pembanding UAT · ${comparison.id}`}
          </AppText>
          <Segmented<string>
            dense
            accessibilityLabel={`Versi ${comparison.title}`}
            value={String(index)}
            onChange={(next) => switchTo(Number(next))}
            options={comparison.versions.map((version, i) => ({ value: String(i), label: versionShortLabel(i), a11y: version.label }))}
          />
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Tutup bilah pembanding"
          onPress={() => setActiveComparison(null)}
          hitSlop={4}
          style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}
        >
          <Icon name="close" size={24} color={colors.onTertiaryContainer} />
        </Pressable>
      </View>
      <SafeAreaInsetsContext.Provider value={{ ...insets, top: 0 }}>{children}</SafeAreaInsetsContext.Provider>
    </View>
  );
}
