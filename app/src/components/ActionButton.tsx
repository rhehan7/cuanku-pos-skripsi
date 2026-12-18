import { Pressable, StyleSheet } from 'react-native';

import { raised } from '@/theme/raised';
import { useAppTheme } from '@/theme/ThemeContext';
import { colors, size } from '@/theme/tokens';
import { AppText } from './AppText';
import { pressFeedback } from './feedback';
import { useRepeatGuard } from './useRepeatGuard';
import { useCloseKeypad } from './keypadClose';
import { Icon, type IconName } from './Icon';
import { PressOverlay } from './PressOverlay';

interface ActionButtonProps {
  icon: IconName;
  /** Label: tampil di Klasik, menjadi accessibilityLabel di Modern (kecuali `accessibilityLabel` diisi). */
  label: string;
  /** Label pembaca layar yang lebih lengkap, mis. "Hapus Kopi ABC" saat tombolnya berulang di setiap baris daftar. */
  accessibilityLabel?: string;
  onPress?: () => void;
  /** Aksi berbahaya/permanen: merah; Klasik berlatar merah sangat muda (Log Q-108 c). */
  danger?: boolean;
  /**
   * Aksi yang paling sering dipakai di baris (mis. [Ubah] Keranjang): hijau; Klasik berlatar hijau sangat muda, supaya
   * lebih menonjol dari aksi lain di baris yang sama (pemilik 08/11/2026, Log Q-114 b).
   */
  primary?: boolean;
  /**
   * Modern juga berbingkai (sudut sama dengan kolom isian), mis. ikon kalender di samping bilah periode: tanpa bingkai
   * ikon itu tidak tampak bisa ditekan (pemilik 11/11/2026, Log Q-200). Klasik selalu berbingkai.
   */
  outlined?: boolean;
  /**
   * Bingkai berlatar hijau muda (`secondaryContainer`) = sedang dipakai, mis. tombol kalender Laporan saat periode pilihan /
   * periode aktif dipakai (Log Q-269). Tanpa ini tombol berbingkai berlatar putih.
   */
  selected?: boolean;
  /**
   * Terlihat nonaktif (rata, abu-abu) tetapi tetap bisa ditekan untuk menjelaskan alasannya ("jangan pernah diam"), mis.
   * [Batalkan] Barang Masuk yang bukan terakhir (pemilik 11/11/2026, Log Q-200). Tanpa getar saat ditekan.
   */
  inactive?: boolean;
  /**
   * Label juga tampil di Modern, untuk ikon yang tidak umum (aturan Modern Q-21b: label bila ikonnya ambigu), mis. [Tidak
   * dapat] Sedang Belanja (pemilik 14/11/2026: sebelumnya tombol besar dengan jarak dalam terlalu lebar).
   */
  labeled?: boolean;
}

/**
 * Tombol ikon / aksi kecil K-01b. Klasik: ikon + label dalam bingkai `outline`, timbul seperti tombol lain ("yang timbul =
 * bisa ditekan"); [Hapus] berlatar `errorContainer`. Modern: ikon datar saja tanpa latar, dengan accessibilityLabel (brief
 * 1.5), supaya tidak lebih menonjol dari informasi di sekitarnya (pemilik 08/11/2026, Log Q-110 a; ikon timbul Q-109 a
 * dibatalkan). Target 48 × 48.
 */
export function ActionButton({ icon, label, accessibilityLabel, onPress, danger: dangerProp, primary: primaryProp, outlined, selected, inactive, labeled }: ActionButtonProps) {
  const { mode, t } = useAppTheme();
  const klasik = mode === 'klasik';
  // Nonaktif: warna peringatan/utama dilepas supaya tampak abu-abu
  const danger = dangerProp && !inactive;
  const primary = primaryProp && !inactive;
  const fg = inactive ? colors.outline : danger ? colors.error : primary ? colors.primary : klasik ? colors.onSurface : colors.onSurfaceVariant;
  const radius = klasik ? t.radius.button : outlined ? t.radius.field : 999;
  const closeKeypad = useCloseKeypad();
  const guard = useRepeatGuard();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      // Pembaca layar mengumumkan "nonaktif", tetapi tombol tetap bisa ditekan untuk mendengar alasannya
      accessibilityState={inactive ? { disabled: true } : undefined}
      onPressIn={inactive ? undefined : () => pressFeedback(mode)}
      onPress={() => {
        closeKeypad();
        guard(onPress);
      }}
      style={({ pressed }) => [
        styles.base,
        { borderRadius: radius },
        klasik && {
          // Sangat rapat (pemilik 08/11/2026: [Ubah]/[Hapus] terlalu besar, Log Q-109 d, Q-110 b); tinggi tetap 48 dp
          // (batas bidang tekan)
          paddingHorizontal: t.space.xs,
          borderWidth: t.border.button,
          borderColor: inactive ? colors.outlineVariant : danger ? colors.error : primary ? colors.primary : colors.outline,
          backgroundColor: inactive ? colors.surfaceContainer : danger ? colors.errorContainer : primary ? colors.primarySoft : colors.surfaceContainerLowest,
        },
        // Nonaktif tetap rata (yang timbul = bisa ditekan)
        klasik && !inactive && raised(danger ? 'danger' : primary ? 'primary' : 'neutral', pressed, t.border.button),
        // Modern berlabel: jarak dalam sedikit supaya tulisan tidak menempel di tepi bingkai
        !klasik && labeled && { paddingHorizontal: t.space.sm },
        !klasik &&
          outlined && {
            borderWidth: t.border.button,
            borderColor: danger ? colors.error : primary || selected ? colors.primary : colors.outline,
            backgroundColor: selected ? colors.secondaryContainer : colors.surfaceContainerLowest,
          },
      ]}
    >
      {({ pressed }) => (
        <>
          <Icon name={icon} size={24} color={fg} />
          {(klasik || labeled) && (
            <AppText variant="button" style={{ color: fg }}>
              {label}
            </AppText>
          )}
          {pressed && <PressOverlay contentColor={fg} radius={radius} />}
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minWidth: size.touchMin,
    minHeight: size.touchMin,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    overflow: 'hidden',
  },
});
