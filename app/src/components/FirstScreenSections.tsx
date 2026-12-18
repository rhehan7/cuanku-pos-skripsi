import { useState, type ReactNode } from 'react';
import { View, useWindowDimensions, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';

import { useAfterTransition } from './useAfterTransition';

export interface PageSection {
  key: string;
  node: ReactNode;
}

/**
 * Bagian-bagian halaman panjang (kartu/kelompok berurutan dalam ScrollView) yang digambar sesuai layar (pemilik 01/12/2026,
 * Log Q-439: "komponen/bagian yang tidak termasuk ke dalam bagian yang terlihat di layar awal … digambar setelah transisi
 * saja … mau itu di perangkat ukuran berapapun"):
 * - mula-mula hanya bagian pertama; setiap bagian yang tergambar diukur letaknya, dan selama bawahnya masih di dalam layar,
 *   bagian berikutnya langsung ikut digambar (layar pertama selalu penuh, di HP kecil maupun tablet, tanpa bagian yang
 *   muncul tiba-tiba di depan mata);
 * - bagian di luar layar pertama baru digambar setelah animasi masuk halaman selesai, saat user belum sempat menggulir.
 * Alasan: Android baru memulai animasi masuk setelah isi pertama halaman dibuat; isi yang tidak terlihat hanya menunda
 * animasi (Pengaturan Toko ±300 elemen: 167–266 ms → ±100 ms, diukur di HP pemilik).
 *
 * Letak dihitung dari atas isi ScrollView (wadah + bagian), tanpa tinggi header: perkiraan sedikit lebih longgar, jadi bisa
 * satu bagian lebih banyak yang langsung digambar, tidak pernah kurang. `gap` = jarak antarbagian (sama dengan sebelumnya).
 */
export function FirstScreenSections({
  sections,
  gap,
  style,
  isPageReady,
}: {
  sections: readonly PageSection[];
  gap?: number;
  style?: StyleProp<ViewStyle>;
  /**
   * Status "animasi masuk selesai" dari halaman induk, untuk isi yang dibuat ulang tanpa animasi (mis. Laporan saat periode
   * diganti): semua bagian langsung tampil, tidak menunggu peristiwa animasi yang tidak akan datang.
   */
  isPageReady?: boolean;
}) {
  const isOwnTransitionDone = useAfterTransition();
  const isAfterTransition = isPageReady ?? isOwnTransitionDone;
  const { height: screenHeight } = useWindowDimensions();
  // Banyak bagian yang digambar sebelum animasi selesai (bertambah selama bagian terakhir masih di dalam layar)
  const [shownCount, setShownCount] = useState(1);
  const [containerTop, setContainerTop] = useState(0);
  const count = isAfterTransition ? sections.length : Math.min(shownCount, sections.length);

  const onSectionLayout = (index: number) => (event: LayoutChangeEvent) => {
    if (isAfterTransition || index !== count - 1 || count >= sections.length) return;
    const { y, height } = event.nativeEvent.layout;
    // Bawah bagian terakhir yang tergambar masih di dalam layar → bagian berikutnya juga terlihat, gambar sekarang
    if (containerTop + y + height < screenHeight) setShownCount(count + 1);
  };

  return (
    <View style={[{ gap }, style]} onLayout={(event) => setContainerTop(event.nativeEvent.layout.y)}>
      {sections.slice(0, count).map((section, index) => (
        <View key={section.key} onLayout={onSectionLayout(index)} style={{ gap }}>
          {section.node}
        </View>
      ))}
    </View>
  );
}
