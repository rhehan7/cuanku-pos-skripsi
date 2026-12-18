import { useState } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { RAISE, raised } from '@/theme/raised';
import { useAppTheme } from '@/theme/ThemeContext';
import { colors, fonts, size } from '@/theme/tokens';
import { AppText } from './AppText';
import { ButtonLabel } from './ButtonLabel';
import { pressFeedback } from './feedback';
import { useCloseKeypad } from './keypadClose';
import { Icon, type IconName } from './Icon';
import { useIsShortScreen } from './layout';

interface SegmentedProps<T extends string> {
  /** `a11y`: label untuk pembaca layar bila berbeda, mis. "kilogram" untuk "kg". */
  /** `disabled`: pilihan terkunci (rata, redup, gembok); ditekan → `onDisabledPress` menjelaskan alasannya. */
  /**
   * `count`: angka dalam lingkaran kecil di sudut kanan atas segmen, menumpang garis tepi atas (Log Q-257 c, Q-275 b; pengganti
   * "(5)" di label tab). Tidak memakan lebar label.
   */
  /** `icon`: ikon di depan label, mis. + / − pada Tambah / Kurang stok (pemilik 05/12/2026, Log Q-481). */
  options: { value: T; label: string; a11y?: string; disabled?: boolean; count?: number; icon?: IconName }[];
  value: T;
  onChange: (value: T) => void;
  onDisabledPress?: (value: T) => void;
  accessibilityLabel: string;
  /**
   * Selebar isinya saja (misalnya [kg | gram] di samping kolom). Tanpa ini, segmen mengisi lebar wadah.
   * Penting: di Android item yang `flexGrow` membuat segmen melebar ke seluruh baris, jadi mode compact
   * tidak memakai flexGrow.
   */
  compact?: boolean;
  /**
   * Ringkas: huruf `text.caption`, tanpa ikon centang, jarak kecil. KHUSUS kontrol layar pratinjau yang
   * berdampingan (bukan UI aplikasi); tinggi sentuh tetap 48.
   */
  dense?: boolean;
  /** Setinggi kolom isian (56) di sampingnya, mis. [kg | gram] di samping kolom jumlah berat; bawaan tinggi sentuh 48. */
  fieldHeight?: boolean;
  /** Posisi tiap pilihan di dalam segmen (untuk panah tooltip yang menunjuk satu pilihan). */
  onItemLayout?: (value: T, layout: { x: number; width: number }) => void;
  /** Bagian dari kolom jumlah yang sedang diisi ([kg | gram]): keypad tetap terbuka saat ditekan. */
  keepKeypad?: boolean;
}

/**
 * Tombol segmen pilihan tunggal (C.2). Terpilih: Klasik latar `primary` solid + teks putih tebal +
 * centang (paling jelas bagi user awam, K-02 v2); Modern latar `secondaryContainer`. Yang tidak
 * terpilih tetap terbaca. Bentuk final [kg | gram] + tooltip di K-03.
 * Bilah selebar layar Klasik (bukan `compact`/`dense`/`fieldHeight`; Modern tanpa centang, Log Q-269): centang berupa lingkaran kecil di tengah garis tepi
 * BAWAH segmen terpilih (seperti penanda tab aktif; usul pemilik 17/11/2026, Log Q-249, Q-251), bukan di depan label,
 * supaya label mendapat seluruh lebarnya; label tetap di tengah segmen. Ruang setengah lingkaran di luar bilah disediakan
 * di bawahnya (tidak menutupi isi di bawahnya). Bilah kecil di
 * samping kolom tetap bercentang di depan label (tingginya harus sama dengan kolom).
 */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  onDisabledPress,
  accessibilityLabel,
  compact,
  dense,
  fieldHeight,
  onItemLayout,
  keepKeypad,
}: SegmentedProps<T>) {
  const { mode, t, fontLimit } = useAppTheme();
  const closeKeypad = useCloseKeypad();
  const klasik = mode === 'klasik';
  const selectedBg = klasik ? colors.primary : colors.secondaryContainer;
  const selectedFg = klasik ? colors.onPrimary : colors.onSecondaryContainer;
  const idleFg = klasik ? colors.onSurface : colors.onSurfaceVariant;
  // Tinggi total segmen = tinggi pilihan + bingkai atas & bawah (+ sisi timbul Klasik di bawah). Supaya totalnya sama
  // dengan kolom isian di sampingnya, tinggi pilihan = tinggi kolom dikurangi bingkai dan sisi timbul itu
  const itemHeight = fieldHeight ? size.field - 2 * t.border.button - (klasik ? RAISE : 0) : size.touchMin;
  // Lingkaran centang di garis tepi bawah hanya Klasik (user awam: tanda terpilih yang tidak bergantung warna). Modern tanpa
  // centang (pemilik 17/11/2026, Log Q-269): pilihan terpilih sudah berbeda jelas lewat latar `secondaryContainer` + huruf
  // tebal (tanda selain warna, WCAG 1.4.1), seperti tab Material; tanpa ruang setengah lingkaran, bilahnya lebih ringkas
  const edgeCheck = klasik && !compact && !dense && !fieldHeight;
  // Modern: bilah selebar layar juga tanpa centang di depan label (lihat di atas); bilah kecil di samping kolom tetap bercentang
  const inlineCheck = !dense && !edgeCheck && (klasik || compact || !!fieldHeight);
  // Angka (mis. jumlah produk di tab) berupa lingkaran kecil di sudut kanan atas segmen, menumpang garis tepi atas seperti tanda
  // pesan belum dibaca di WhatsApp (pemilik 18/11/2026, Log Q-275 b; sebelumnya di samping label membuat "Sedang Belanja" terpotong
  // 3 baris). Label mendapat seluruh lebar segmen; angka tetap terlihat di semua segmen, bukan hanya yang dipilih
  const hasCount = options.some((option) => !!option.count);
  // Lingkaran ikut membesar bersama angkanya saat Ukuran font Android diperbesar (pemilik 23/11/2026, Log Q-372: angka
  // membesar tetapi lingkarannya tetap, jadi angka keluar dari lingkaran). Angka dan lingkaran dibatasi 1,3× (`fontLimit.fixed`,
  // batas angka keypad & nominal) supaya tetap muat di sudut segmen
  const badgeScale = Math.min(useWindowDimensions().fontScale, fontLimit.fixed);
  const badge = Math.round(BADGE * badgeScale);
  // Bagian lingkaran angka yang menonjol di atas tepi segmen: ½ di layar biasa (Q-275 b); ¼ di layar pendek, karena jarak ke
  // kolom cari di atasnya rapat sehingga ½ menyinggung garis tepinya (pemilik 06/12/2026, Log Q-496, Q-500)
  const isShortScreen = useIsShortScreen();
  const badgeRise = Math.round(badge / (isShortScreen ? 4 : 2));
  // Posisi segmen perlu diukur untuk centang (Klasik) dan untuk angka
  const measure = edgeCheck || hasCount;
  // Posisi mendatar setiap segmen (dari onLayout) untuk meletakkan lingkaran centang tepat di tengah segmen terpilih
  const [spots, setSpots] = useState<Record<string, { x: number; width: number }>>({});
  const spot = spots[value];

  const group = (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={accessibilityLabel}
      style={[
        styles.group,
        // Sudut sedikit tumpul, sama dengan kolom isian (pemilik 11/11/2026, Log Q-200; sebelumnya ujung bulat penuh)
        { borderRadius: t.radius.field },
        // Latar bingkai = warna bingkai: di sambungan sudut bulat antara bingkai dan segmen (dipotong mengikuti sudut),
        // Android menghaluskan tepi dan memperlihatkan latar di belakang; tanpa ini tampak garis putih tipis
        { borderWidth: t.border.button, borderColor: klasik ? colors.primary : colors.outline, backgroundColor: klasik ? colors.primary : colors.outline },
        // Klasik: seluruh segmen timbul seperti tombol hijau lain (yang timbul = bisa ditekan); pilihan aktif tertekan
        klasik && raised('primary', false, t.border.button),
        compact ? styles.compact : styles.full,
      ]}
    >
      {options.map((option, i) => {
        const selected = option.value === value;
        const off = !!option.disabled && !selected;
        const pad = dense ? t.space.sm : t.space.md;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected, disabled: off }}
            aria-checked={selected}
            aria-disabled={off}
            accessibilityLabel={option.a11y ?? option.label}
            onPressIn={off ? undefined : () => pressFeedback(mode)}
            // Terkunci tetap bisa ditekan untuk menjelaskan alasannya ("jangan pernah diam"), tanpa getar
            onPress={() => {
              if (!keepKeypad) closeKeypad();
              if (off) onDisabledPress?.(option.value);
              else onChange(option.value);
            }}
            onLayout={
              onItemLayout || measure
                ? (event) => {
                    const { x, width } = event.nativeEvent.layout;
                    onItemLayout?.(option.value, { x, width });
                    if (measure && (spots[option.value]?.x !== x || spots[option.value]?.width !== width)) setSpots((cur) => ({ ...cur, [option.value]: { x, width } }));
                  }
                : undefined
            }
            style={[
              styles.item,
              { minHeight: itemHeight },
              // Label satu kata tidak ikut menyusut (selebar katanya), supaya tidak terpatah "Renca|na" saat bagian lain
              // panjang atau huruf HP lebih besar (temuan pemilik 17/11/2026); label berspasi boleh turun baris di spasinya
              compact ? { minWidth: 64 } : option.label.includes(' ') ? styles.grow : styles.growWhole,
              { paddingHorizontal: pad },
              // Lingkaran centang di tepi bawah masuk setengahnya ke dalam segmen: isian atas = bawah = setengah lingkaran,
              // jadi label 2 baris ("Sedang Belanja (5)") tidak tertutup centang dan label tetap di tengah (temuan pemilik
              // 17/11/2026, Log Q-266 a, Q-268). Segmen 1 baris tetap 48 dp karena isinya jauh lebih pendek dari itu
              edgeCheck && { paddingVertical: CHECK / 2 },
              i > 0 && { borderLeftWidth: t.border.button, borderLeftColor: klasik ? colors.primary : colors.outline },
              { backgroundColor: selected ? selectedBg : off ? colors.surfaceContainer : colors.surfaceContainerLowest },
              // Pilihan aktif tampak tertekan masuk (seperti tombol radio/tape lama yang tetap turun), K-03c
              klasik && selected && styles.pressedIn,
            ]}
          >
            {selected && inlineCheck && <Icon name="check" size={18} color={selectedFg} />}
            {/* Gembok di kedua mode (pemilik 03/11/2026): user Modern juga perlu tahu pilihannya terkunci */}
            {off && !dense && <Icon name="lock-outline" size={18} color={colors.onSurfaceVariant} />}
            {option.icon && !off && <Icon name={option.icon} size={20} color={selected ? selectedFg : idleFg} />}
            {/* Label tidak pernah terpotong: bila tidak muat (mis. huruf Sangat besar), turun baris sebanyak yang perlu (Log Q-80 a);
                bila tetap terpatah di tengah kata / lebih dari 2 baris, kembali ke ukuran Normal (Log Q-486) */}
            <ButtonLabel
              variant={dense ? 'caption' : 'button'}
              style={[
                styles.label,
                { color: selected ? selectedFg : off ? colors.onSurfaceVariant : idleFg, fontFamily: selected ? fonts.bodyBold : fonts.bodySemiBold },
              ]}
            >
              {option.label}
            </ButtonLabel>
          </Pressable>
        );
      })}
    </View>
  );
  if (!measure) return group;
  return (
    // Ruang setengah lingkaran di bawah untuk centang Klasik; di atas ruang bagian angka yang menonjol (½ atau ¼, `badgeRise`). Ruang
    // atas diimbangi margin negatif, jadi letak bilah tidak bergeser (angka menumpang isian halaman di atas bilah)
    <View style={{ paddingBottom: edgeCheck ? CHECK / 2 : 0, paddingTop: hasCount ? badgeRise : 0, marginTop: hasCount ? -badgeRise : 0 }}>
      {group}
      {hasCount &&
        options.map((option) => {
          const at = spots[option.value];
          if (!option.count || !at) return null;
          // Hiasan saja: pembaca layar sudah mendengar angkanya dari label segmen (a11y). Ditambatkan 8 dp dari tepi KANAN
          // segmen (wadah selebar segmen, isi rata kanan): angka 2 digit melebar ke kiri, tidak lagi melewati garis pemisah
          // antarsegmen (pemilik 06/12/2026, Log Q-500)
          return (
            <View
              key={option.value}
              pointerEvents="none"
              importantForAccessibility="no-hide-descendants"
              accessibilityElementsHidden
              style={[styles.badgeSlot, { left: at.x + t.border.button, width: at.width, paddingRight: 8 }]}
            >
              <View style={[styles.badge, { minWidth: badge, height: badge, borderRadius: badge / 2 }]}>
                <AppText variant="caption" num capped style={{ color: colors.onPrimary, fontFamily: fonts.bodyBold, fontSize: klasik ? 13 : 12, lineHeight: klasik ? 15 : 14 }}>
                  {option.count}
                </AppText>
              </View>
            </View>
          );
        })}
      {edgeCheck && spot && (
        // Hiasan saja (pembaca layar sudah mendengar "terpilih" dari segmennya); di atas garis tepi bawah bilah. Posisi x segmen
        // diukur di dalam bilah yang berbingkai, jadi ditambah tebal bingkainya
        <View
          pointerEvents="none"
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
          style={[
            styles.check,
            {
              left: spot.x + t.border.button + spot.width / 2 - CHECK / 2,
              borderColor: colors.surfaceContainerLowest,
            },
          ]}
        >
          <Icon name="check" size={12} color={colors.onPrimary} />
        </View>
      )}
    </View>
  );
}

/** Diameter lingkaran centang di garis tepi bawah. */
// 18 dp (sebelumnya 22 + isian bawah di setiap segmen): label tetap di tengah dengan jarak atas = bawah (temuan pemilik
// 17/11/2026, Log Q-266), dan setengah lingkaran yang masuk ke segmen tetap berjarak ±5 dp dari tulisan
const CHECK = 18;

/** Diameter lingkaran angka di sudut kanan atas segmen (Log Q-275 b), termasuk cincin putih 2 dp. */
const BADGE = 20;

const styles = StyleSheet.create({
  group: { flexDirection: 'row', overflow: 'hidden' },
  // Lingkaran angka di sudut kanan atas, menumpang garis tepi atas (Log Q-275 b; ¼ di layar pendek, Q-496/Q-500); cincin
  // putih memisahkannya dari garis tepi
  badgeSlot: { position: 'absolute', top: 0, alignItems: 'flex-end' },
  badge: {
    paddingHorizontal: 4,
    borderWidth: 2,
    borderColor: colors.surfaceContainerLowest,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  check: {
    position: 'absolute',
    bottom: 0,
    width: CHECK,
    height: CHECK,
    borderRadius: CHECK / 2,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
  },
  pressedIn: { boxShadow: 'inset 0 3px 4px 0 rgba(0,0,0,0.30)' },
  full: { alignSelf: 'stretch' },
  compact: { flexGrow: 0, flexShrink: 0 },
  item: {
    minHeight: size.touchMin,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  // Lebar mengikuti isi (bukan sama rata), sisa ruang dibagi rata
  grow: { flexGrow: 1, flexShrink: 1, flexBasis: 'auto', minWidth: 0 },
  growWhole: { flexGrow: 1, flexShrink: 0, flexBasis: 'auto' },
  label: { flexShrink: 1, textAlign: 'center' },
});
