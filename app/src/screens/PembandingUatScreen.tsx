import { router } from 'expo-router';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppHeader } from '@/components/AppHeader';
import { AppText } from '@/components/AppText';
import { contentStyle } from '@/components/layout';
import { ListRow } from '@/components/ListRow';
import { useUat } from '@/components/UatChoices';
import { useAppTheme } from '@/theme/ThemeContext';
import { colors, size } from '@/theme/tokens';
import { COMPARISONS, currentVersionIndex, isRouteComparison, type Comparison, type Version } from '@/uat/comparisons';
import { useApplyVersion } from '@/uat/UatSwitchBar';


/** Daftar pembanding UAT, dibuka dari daftar Pratinjau. */
export default function PembandingUatScreen() {
  const { t, fontScale } = useAppTheme();
  const { choices, setActiveComparison } = useUat();
  const applyVersion = useApplyVersion();
  // Membuka satu versi + menyalakan bilah pembanding di halaman itu (Log Q-390): versi lain dicoba lewat tombol segmen di
  // halaman yang sama
  const open = (comparison: Comparison, version: Version) => {
    applyVersion(version);
    setActiveComparison(comparison.id);
    // navigate (bukan push): ketukan ganda tidak membuka halaman yang sama dua kali
    router.navigate(version.href);
  };
  // Versi yang sedang berlaku di semua halaman (pilihan `uat` / Ukuran huruf), ditandai di daftar. Pembanding lewat alamat
  // halaman tidak punya keadaan "sedang dipakai"
  const inUse = (comparison: Comparison, index: number) =>
    !isRouteComparison(comparison) && currentVersionIndex(comparison, { choices, fontScale, route: { name: 'uat' } }) === index;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.screenBackground }} edges={['left', 'right', 'bottom']}>
      <AppHeader title="Pembanding UAT" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={[contentStyle, { paddingBottom: 48 }]}>
        <View style={{ paddingHorizontal: size.screenGutter, paddingTop: t.space.md, gap: t.space.xs }}>
          <AppText color="onSurfaceVariant">
            Untuk uji ke user: buka satu versi, lalu berganti versi lewat tombol segmen di atas halaman itu. Catat mana yang lebih mudah dan cepat dipakai.
          </AppText>
          <AppText variant="caption">Semua dibuka dalam mode Klasik. Versi bertanda &quot;Sedang dipakai&quot; berlaku di semua halaman.</AppText>
        </View>
        {COMPARISONS.map((uatComparison) => (
          <View key={uatComparison.id} style={{ marginTop: t.space.lg, gap: t.space.sm }}>
            <View style={{ paddingHorizontal: size.screenGutter, gap: 2 }}>
              <AppText variant="section" accessibilityRole="header">{`${uatComparison.id} · ${uatComparison.title}`}</AppText>
              <AppText variant="caption">{uatComparison.observe}</AppText>
            </View>
            <View style={{ backgroundColor: colors.surfaceContainerLowest, borderTopWidth: size.line, borderBottomWidth: size.line, borderColor: colors.outlineVariant }}>
              {uatComparison.versions.map((version, i) => (
                <ListRow key={version.label} divider={i > 0} meta={inUse(uatComparison, i) ? `Sedang dipakai · ${version.note}` : version.note} title={version.label} amount="" onPress={() => open(uatComparison, version)} />
              ))}
            </View>
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}
