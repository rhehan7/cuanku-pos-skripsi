import { useRef, type ComponentRef } from 'react';
import { Pressable, ScrollView, StyleSheet, View, type LayoutChangeEvent } from 'react-native';

import { raised } from '@/theme/raised';
import { useAppTheme } from '@/theme/ThemeContext';
import { colors, fonts, size } from '@/theme/tokens';
import { AppText } from './AppText';
import { pressFeedback } from './feedback';
import { Icon, type IconName } from './Icon';
import { noBreak } from './noBreak';
import { useRepeatGuard } from './useRepeatGuard';

interface FilterChipsProps<T extends string> {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  accessibilityLabel: string;
  /**
   * Aksi kecil DI DALAM chip terpilih, setelah labelnya, ikut pindah saat pilihan berganti, mis. [Ubah] ✏ nama toko kelompok
   * belanja (pemilik 18/11/2026, Log Q-276; sebelumnya tombol di samping chip turun ke baris lain bila baris penuh).
   * `label` tampil di Klasik (berlabel penuh, B.4); Modern ikon saja.
   */
  selectedAction?: { icon: IconName; label: string; accessibilityLabel: string; onPress: () => void };
  /**
   * Modern: satu baris yang digeser ke samping (bukan turun baris), menembus sampai tepi layar sejauh `bleed` (jarak tepi
   * halaman) sehingga chip yang terpotong di tepi menandakan baris bisa digeser (pemilik 18/11/2026, Log Q-276). Klasik tetap
   * turun baris: user awam bisa tidak tahu ada pilihan tersembunyi di luar layar.
   */
  scrollable?: { bleed: number };
}

/**
 * Pilihan tunggal berbentuk chip untuk saring daftar (mis. Periode dan Tampilkan di Riwayat Transaksi, Log Q-149).
 * Berbeda dengan Segmented (lebar dibagi rata), setiap chip selebar tulisannya dan baris chip **turun ke baris
 * berikutnya bila tidak muat**: di Klasik huruf besar + centang, label seperti "Hari ini" / "Belum lunas" tidak
 * terpatah di HP 360. Tampilan pilihan sama dengan Segmented: terpilih Klasik hijau solid + centang, tampak tertekan;
 * yang lain timbul (bisa ditekan). Modern: terpilih `secondaryContainer`, lainnya bergaris.
 */
export function FilterChips<T extends string>({ options, value, onChange, accessibilityLabel, selectedAction, scrollable }: FilterChipsProps<T>) {
  const { mode, t } = useAppTheme();
  const klasik = mode === 'klasik';
  const guard = useRepeatGuard();
  const scroll = !!scrollable && !klasik;
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  // Posisi gulir dan lebar tampak baris chip, untuk menggeser chip terpilih ke dalam layar (dibaca di onLayout, bukan saat render)
  const scrollX = useRef(0);
  const viewWidth = useRef(0);
  // Chip terpilih yang berada (sebagian) di luar layar digeser masuk, mis. kelompok ketiga dibuka dari Mulai Belanja. Dipanggil
  // saat chip terpilih diukur: ukurannya berubah ketika terpilih (centang + ✏), jadi terpanggil setiap pilihan berganti
  const revealSelected = (event: LayoutChangeEvent) => {
    if (!scroll || !scrollable) return;
    // x diukur dari baris chip, yang dimulai setelah jarak tepi kiri (bleed). Posisi gulir yang membuat chip berjarak bleed dari
    // tepi kiri = x; dari tepi kanan = x + lebar + 2 × bleed − lebar tampak
    const { x, width } = event.nativeEvent.layout;
    const left = x;
    const right = x + width + 2 * scrollable.bleed - viewWidth.current;
    if (left < scrollX.current) scrollRef.current?.scrollTo({ x: Math.max(0, left), animated: true });
    else if (viewWidth.current && right > scrollX.current) scrollRef.current?.scrollTo({ x: right, animated: true });
  };
  const chips = (
    <View accessibilityRole="radiogroup" accessibilityLabel={accessibilityLabel} style={[scroll ? styles.row : styles.wrap, { gap: t.space.sm }]}>
      {options.map((option) => {
        const selected = option.value === value;
        const fg = selected ? (klasik ? colors.onPrimary : colors.onSecondaryContainer) : klasik ? colors.onSurface : colors.onSurfaceVariant;
        const look = (pressed: boolean) => [
          styles.chip,
          {
            borderRadius: klasik ? t.radius.button : 999,
            borderWidth: t.border.button,
            borderColor: klasik ? colors.primary : selected ? colors.secondaryContainer : colors.outline,
            backgroundColor: selected ? (klasik ? colors.primary : colors.secondaryContainer) : colors.surfaceContainerLowest,
          },
          // Klasik: yang bisa ditekan timbul; yang terpilih tampak tertekan masuk (sama dengan Segmented, K-03c)
          klasik && raised(selected ? 'primary' : 'neutral', pressed || selected, t.border.button),
        ];
        const content = (
          <>
            {selected && <Icon name="check" size={18} color={fg} />}
            <AppText variant="button" style={{ color: fg, fontFamily: selected ? fonts.bodyBold : fonts.bodySemiBold }}>
              {noBreak(option.label)}
            </AppText>
          </>
        );
        const radioProps = {
          accessibilityRole: 'radio' as const,
          accessibilityState: { checked: selected },
          'aria-checked': selected,
          accessibilityLabel: option.label,
          onPressIn: () => pressFeedback(mode),
          onPress: () => onChange(option.value),
        };
        if (selected && selectedAction) {
          // Satu bingkai chip berisi dua bagian yang ditekan terpisah: pilihan (label) dan aksinya (✏). Bukan tombol di dalam
          // tombol: di web itu <button> di dalam <button> (dilarang), dan ketukan pada ✏ bisa ikut memilih chip
          return (
            // Paling lebar selebar baris; nama panjang turun baris di dalam chip supaya ✏ tidak terpotong di tepi layar (temuan
            // uji Klasik 360: "Pasar Induk Kramat Jati (1)" + [✏ Ubah] melebihi layar). Di baris yang digeser (Modern) tidak terbatas
            <View key={option.value} style={[look(false), !scroll && styles.limit]} onLayout={revealSelected}>
              <Pressable {...radioProps} style={[styles.row, styles.fill, styles.shrink, { gap: t.space.xs, paddingLeft: t.space.md, paddingRight: t.space.sm }]}>
                <Icon name="check" size={18} color={fg} />
                <AppText variant="button" style={[styles.shrink, { color: fg, fontFamily: fonts.bodyBold }]}>
                  {scroll ? noBreak(option.label) : option.label}
                </AppText>
              </Pressable>
              {/* Garis tipis pemisah: tanda bahwa ✏ tombol tersendiri */}
              <View style={[styles.divider, { backgroundColor: fg }]} />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={selectedAction.accessibilityLabel}
                onPressIn={() => pressFeedback(mode)}
                onPress={() => guard(selectedAction.onPress)}
                style={({ pressed }) => [
                  styles.row,
                  styles.fill,
                  { gap: 2, minWidth: size.touchMin, justifyContent: 'center', paddingLeft: t.space.sm, paddingRight: t.space.md },
                  pressed && { opacity: t.pressedOpacity },
                ]}
              >
                <Icon name={selectedAction.icon} size={22} color={fg} />
                {klasik && (
                  <AppText variant="button" style={{ color: fg }}>
                    {selectedAction.label}
                  </AppText>
                )}
              </Pressable>
            </View>
          );
        }
        return (
          <Pressable
            key={option.value}
            {...radioProps}
            onLayout={selected ? revealSelected : undefined}
            style={({ pressed }) => [...look(pressed), { gap: t.space.xs, paddingHorizontal: t.space.md }]}
          >
            {content}
          </Pressable>
        );
      })}
    </View>
  );
  if (!scroll || !scrollable) return chips;
  return (
    <ScrollView
      ref={scrollRef}
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      // Menembus jarak tepi halaman: chip bergeser sampai tepi layar, bukan terpotong di dalam isi
      style={{ marginHorizontal: -scrollable.bleed }}
      contentContainerStyle={{ paddingLeft: scrollable.bleed }}
      scrollEventThrottle={64}
      onScroll={(event) => {
        scrollX.current = event.nativeEvent.contentOffset.x;
      }}
      onLayout={(event) => {
        viewWidth.current = event.nativeEvent.layout.width;
      }}
    >
      {chips}
      {/* Jarak tepi kanan berupa ruang kosong, bukan paddingRight: isian kanan isi gulir mendatar diabaikan sebagian browser,
          sehingga chip terakhir menempel ke tepi layar (temuan uji web 18/11/2026) */}
      <View style={{ width: scrollable.bleed }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap' },
  chip: { flexDirection: 'row', alignItems: 'center', minHeight: size.touchMin },
  row: { flexDirection: 'row', alignItems: 'center' },
  // Bagian chip setinggi chip (bidang tekan 48 dp penuh)
  fill: { alignSelf: 'stretch' },
  divider: { width: 1, height: 24, opacity: 0.35 },
  limit: { maxWidth: '100%' },
  shrink: { flexShrink: 1 },
});
