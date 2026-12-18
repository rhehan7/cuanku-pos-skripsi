import type { ReactNode } from 'react';
import { Platform, View } from 'react-native';
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context';

import { getPref } from '@/db/prefs';

/**
 * Alat uji (pratinjau web, mode pengembangan saja): meniru bilah status dan bilah navigasi Android (tombol ◁ ○ □, 48 dp)
 * yang di aplikasi build menutupi bagian bawah layar (edge-to-edge). Di browser jarak aman selalu 0, jadi tombol yang
 * tertimbun bilah navigasi tidak terlihat saat uji web (temuan pemilik 18/11/2026, Log Q-283). Dinyalakan lewat kunci
 * `uji.bilah-navigasi` = tinggi bilah dalam dp; skrip uji menandai tombol yang masuk ke daerah bilah itu.
 * Tidak berpengaruh di HP (Android memberi jarak aman aslinya) dan di aplikasi produksi.
 */
export function NavBarSimulation({ children }: { children: ReactNode }) {
  const outer = useSafeAreaInsets();
  const bar = __DEV__ && Platform.OS === 'web' ? Number(getPref('uji.bilah-navigasi') ?? 0) : 0;
  if (!bar) return <>{children}</>;
  return (
    <SafeAreaInsetsContext.Provider value={{ ...outer, top: Math.max(outer.top, 24), bottom: Math.max(outer.bottom, bar) }}>
      {children}
      {/* Bilah tiruan setengah tembus pandang: yang tertimbun tetap terlihat di gambar layar */}
      <View
        pointerEvents="none"
        testID="bilah-navigasi-tiruan"
        style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: bar, backgroundColor: 'rgba(0,0,0,0.55)' }}
      />
    </SafeAreaInsetsContext.Provider>
  );
}
