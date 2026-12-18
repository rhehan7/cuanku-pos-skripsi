import { Pressable, StyleSheet, View } from 'react-native';

import { useAppTheme } from '@/theme/ThemeContext';
import { raised } from '@/theme/raised';
import { colors, fonts, size, state } from '@/theme/tokens';
import { AppText } from './AppText';
import { ButtonLabel } from './ButtonLabel';
import { useCloseKeypad } from './keypadClose';
import { pressFeedback } from './feedback';
import { Icon, ICON_INSET, type IconName } from './Icon';
import { LineIcon } from './LineIcon';
import { PressOverlay } from './PressOverlay';
import { useToast } from './Toast';
import { useRepeatGuard } from './useRepeatGuard';

export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'dangerOutline' | 'warningOutline' | 'text';

interface AppButtonProps {
  label: string;
  /** Nama untuk pembaca layar bila lebih lengkap dari label (mis. [Lihat] → "Hutang sebelumnya Rp…. Lihat transaksinya"). */
  accessibilityLabel?: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  /** Ikon hanya tampil di Modern (Klasik: label saja, K-01a). */
  icon?: IconName;
  disabled?: boolean;
  /**
   * Alasan tombol nonaktif (brief §3.3, "jangan pernah diam"): tampil tepat di bawah tombol, dan muncul sebagai pesan
   * singkat bila tombol nonaktif tetap ditekan.
   */
  disabledReason?: string;
  /**
   * false = alasan tidak ditulis di bawah tombol, hanya muncul saat tombol ditekan. Untuk Modern bila petunjuk yang
   * sama sudah terlihat di layar (mis. P-03). Bawaan: ditulis.
   */
  reasonBelow?: boolean;
  /** Untuk pratinjau keadaan ditekan di layar Fondasi visual. */
  forcePressed?: boolean;
  /** Tinggi minimum tombol bila lebih dari tinggi bawaan (mis. disamakan dengan tombol di sebelahnya, lihat ConfirmDialog). */
  minHeight?: number;
  /** Tinggi label (teks) setelah tampil, mis. untuk menyamakan tinggi tombol yang berdampingan. */
  onLabelLayout?: (height: number) => void;
  /** Tombol teks yang membuka halaman/isi lain: di Modern diberi tanda › di akhir (Log Q-80 b). */
  navigate?: boolean;
  /** Tautan Modern di ujung kanan baris: jarak dalam dipindah ke kiri supaya ujung tulisan sejajar tepi kanan isi. */
  edge?: 'start' | 'end';
  /**
   * Tombol teks Klasik yang rapat (jarak dalam 4 dp, tinggi 48 dp), untuk tombol kecil di dalam baris, mis. [Tambah
   * Diskon] Keranjang (pemilik 08/11/2026: terlalu besar, Log Q-109 d, Q-110 b).
   */
  compact?: boolean;
  /**
   * Jarak ikon ke tulisan (dp). Bawaan: tautan teks Modern rapat 2 dp (Log Q-108 e), tombol lain 8 dp. Dipakai bila tautan
   * harus seragam dengan baris ikon + teks di dekatnya (pemilik 01/12/2026: "Backup mana yang aman?" di bawah status ✓).
   */
  iconGap?: number;
  /**
   * Tautan Modern yang saat ditekan diberi latar (lapisan tekan), bukan memudar: jarak dalam 8 dp di kiri dan kanan supaya
   * latarnya tidak menempel di tepi tulisan. Pemanggil menaruh tautan ini rata dengan tepi komponen di atasnya, jadi latar
   * tidak melewati tepi itu (mis. "Lihat transaksi hari ini" di bawah kotak stok menipis, pemilik 09/11/2026, Log Q-169).
   */
  pressFill?: boolean;
  /** Ukuran ikon (bawaan 22), mis. 24 supaya sama dengan ikon baris di atasnya (Log Q-171). */
  iconSize?: number;
  /**
   * Isian kiri & kanan tombol berbingkai/berisi bila lebih kecil dari bawaan, mis. dua tombol berdampingan yang labelnya
   * panjang ([Batalkan Belanja] [Selesaikan Belanja], Log Q-260 f): label muat sebaris di HP 393.
   */
  paddingX?: number;
  /** Tautan teks Modern berhuruf biasa (bukan setengah tebal), untuk halaman yang tautannya banyak, mis. Laporan (Log Q-357). */
  quiet?: boolean;
  /** Label pendek bila `label` tidak muat 2 baris (lihat ButtonLabel `fallback`, Log Q-503). */
  fallbackLabel?: string;
}

/** Button K-01a: tinggi 56, selebar layar (kecuali tombol teks). */
export function AppButton({ label, accessibilityLabel, onPress, variant = 'primary', icon, disabled, disabledReason, reasonBelow = true, forcePressed, minHeight, onLabelLayout, navigate, edge = 'start', compact,
  pressFill, iconSize = 22, paddingX, quiet, iconGap, fallbackLabel }: AppButtonProps) {
  const { mode, t } = useAppTheme();
  const klasik = mode === 'klasik';
  const toast = useToast();
  // Klasik: alasan selalu diawali "Tombol sedang tidak aktif." supaya user awam tahu kenapa tombol tidak bereaksi (Q-35)
  const reason = disabledReason && klasik ? `Tombol sedang tidak aktif. ${disabledReason}` : disabledReason;
  // Nonaktif dengan alasan: tetap bisa ditekan untuk menjelaskan, tanpa efek tekan dan getar (bukan aksi)
  const explain = disabled && reason ? () => toast.show(reason, 'info') : undefined;
  const closeKeypad = useCloseKeypad();
  // Pengaman ketukan ganda: aksi tidak terjadi dua kali (useRepeatGuard)
  const guard = useRepeatGuard();

  const look = {
    // Tombol berisi warna: garis tepi sewarna isinya, bukan transparan (di Android latar tidak selalu digambar di
    // bawah garis transparan, sehingga tampak garis putih di tepi tombol)
    primary: { bg: colors.primary, fg: colors.onPrimary, border: colors.primary },
    secondary: { bg: colors.surfaceContainerLowest, fg: colors.primary, border: colors.primary },
    danger: { bg: colors.error, fg: colors.onError, border: colors.error },
    dangerOutline: { bg: colors.surfaceContainerLowest, fg: colors.error, border: colors.error },
    // Tombol di dalam baris peringatan kuning (mis. [Lihat] stok menipis): latar kuning dan bingkai + tulisan cokelat
    // sewarna barisnya supaya menyatu, tetap timbul di Klasik (pemilik 09/11/2026, Log Q-165/Q-166)
    warningOutline: { bg: colors.warningContainer, fg: colors.onWarningContainer, border: colors.onWarningContainer },
    // Klasik: tombol ringan tetap berbingkai supaya terlihat bisa ditekan (K-01 v2)
    text: klasik
      ? { bg: colors.surfaceContainerLowest, fg: colors.onSurface, border: colors.outline }
      : { bg: 'transparent', fg: colors.primary, border: 'transparent' },
  }[variant];

  const isText = variant === 'text';
  const link = isText && !klasik && !pressFill;
  // Tautan Modern berlatar saat ditekan (`pressFill`)
  const fillLink = isText && !klasik && !!pressFill;
  const filled = variant === 'primary' || variant === 'danger';
  // Nonaktif: Modern mengikuti MD3 (38%); Klasik label tetap terbaca (onSurfaceVariant 7,4:1) + gembok
  const fg = disabled ? (klasik ? colors.onSurfaceVariant : `rgba(23,29,30,${state.disabledContent})`) : look.fg;
  // Tautan teks Modern nonaktif tanpa latar abu-abu (MD3: tombol teks tidak punya wadah), karena tautan tidak punya jarak
  // dalam di kiri sehingga latarnya menempel di tepi tulisan (temuan pemilik 10/11/2026, [Putuskan printer])
  const bg = disabled ? (isText && !klasik ? 'transparent' : `rgba(23,29,30,${state.disabledContainer})`) : look.bg;
  const shownIcon: IconName | undefined = disabled && klasik ? 'lock-outline' : klasik ? undefined : icon;

  return (
    <View style={!isText || klasik ? styles.full : undefined}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: !!disabled }}
        // Eksplisit: tombol nonaktif yang tetap bisa ditekan (untuk menjelaskan) tetap dibacakan "nonaktif"
        aria-disabled={!!disabled}
        accessibilityLabel={accessibilityLabel ?? label}
        disabled={disabled && !explain}
        // Getar juga untuk tombol nonaktif yang menjelaskan alasannya: ditekan → pesan alasan (bukan diam, Log Q-290)
        onPressIn={disabled && !explain ? undefined : () => pressFeedback(mode)}
        onPress={() => {
          // Tombol lain di form ber-keypad menutup keypad dulu (keypadClose.ts)
          closeKeypad();
          if (disabled) {
            explain?.();
            return;
          }
          guard(onPress);
        }}
        style={({ pressed }) => [
          styles.base,
          {
            minHeight: Math.max(isText && (!klasik || compact) ? size.touchMin : size.buttonPrimary, minHeight ?? 0),
            // Tombol teks Modern = tautan rata kiri (pemilik 03/11/2026, Log Q-80 b): tanpa jarak dalam di kiri, jadi tulisan dan
            // bidang tekannya sejajar tepi kiri isi halaman; Klasik tetap tombol berbingkai timbul, jarak dalamnya 16 dp
            // (pemilik 03/11/2026: 24 dp terlalu lebar)
            // `edge="end"`: tautan di ujung kanan baris (mis. [Tambah Diskon] Keranjang) → tanpa jarak dalam di kanan, jadi
            // ujung tulisannya sejajar dengan angka di baris atas/bawah (pemilik 08/11/2026, Log Q-109 c)
            paddingLeft: isText ? (klasik ? (compact ? t.space.xs : t.space.lg) : fillLink || edge === 'end' ? t.space.sm : 0) : (paddingX ?? t.space.lg),
            paddingRight: isText ? (klasik ? (compact ? t.space.xs : t.space.lg) : fillLink || edge !== 'end' ? t.space.sm : 0) : (paddingX ?? t.space.lg),
            // Jarak atas-bawah hanya terasa saat label terbungkus 2 baris (1 baris tetap setinggi minHeight)
            paddingVertical: t.space.sm,
            borderRadius: t.radius.button,
            // `pressFill`: tanpa garis tepi (transparan pun memakan tempat), supaya ikon dan latar tekan mulai tepat di tepi
            // yang sama dengan komponen di atasnya (Log Q-171)
            borderWidth: fillLink ? 0 : t.border.button,
            borderColor: disabled ? 'transparent' : look.border,
            backgroundColor: bg,
            elevation: filled && !disabled ? t.elevation.button : 0,
            // `edge="end"`: menempel ke kanan (Klasik juga), jadi tepi kanannya sejajar dengan angka di atas/bawahnya
            // (temuan pemilik 11/11/2026, Log Q-201: [Lihat rincian] Klasik sebelumnya di kiri)
            alignSelf: isText ? (edge === 'end' ? 'flex-end' : 'flex-start') : 'stretch',
          },
          // Tautan teks Modern: ikon lebih rapat ke tulisannya (pemilik 08/11/2026, Log Q-108 e); bidang tekan tetap 48 dp
          (link || fillLink) && styles.linkGap,
          iconGap !== undefined && { gap: iconGap },
          // Klasik: tombol yang bisa ditekan tampak timbul; tombol nonaktif tetap rata (claymorphism)
          klasik && !disabled && raised(variant === 'primary' ? 'primary' : variant === 'danger' ? 'danger' : variant === 'warningOutline' ? 'warning' : 'neutral', pressed || !!forcePressed, t.border.button),
          // Tautan teks Modern (rata kiri, tanpa jarak dalam): saat ditekan tulisannya memudar, bukan diberi latar, supaya
          // tidak ada latar yang menempel di tepi tulisan (pemilik 03/11/2026, Log Q-83)
          link && (pressed || !!forcePressed) && !disabled && { opacity: state.linkPressed },
        ]}
      >
        {({ pressed }) => (
          <>
            {shownIcon && <Icon name={shownIcon} size={iconSize} color={fg} />}
            {/* Label yang terbungkus 2 baris (tombol sempit, mis. dua tombol berdampingan di dialog) tetap di tengah */}
            {/* `quiet`: tautan teks Modern berhuruf biasa (tidak setengah tebal), tetap berwarna utama + › supaya jelas bisa
                ditekan, tetapi tidak sama menonjolnya dengan judul dan angka. Hanya di Laporan (pemilik 21/11/2026, Log Q-357);
                tautan lain, mis. kartu ringkasan Dashboard, tetap setengah tebal. Tidak dibuat abu-abu: abu-abu = nonaktif */}
            {/* Terpatah di tengah kata / lebih dari 2 baris saat huruf diperbesar → ukuran Normal (Log Q-486) */}
            <ButtonLabel style={[styles.label, { color: fg }, link && quiet && styles.linkLabel]} fallback={fallbackLabel} onLayout={onLabelLayout && ((event) => onLabelLayout(event.nativeEvent.layout.height))}>
              {label}
            </ButtonLabel>
            {/* Ruang kosong bawaan di kanan ikon › dihapus pada tautan rata kanan, supaya ujung › sejajar ujung angka */}
            {navigate && isText && !klasik ? <Icon name="chevron-right" size={22} color={fg} style={edge === 'end' ? { marginRight: -ICON_INSET } : undefined} /> : null}
            {(pressed || forcePressed) && !disabled && !link && <PressOverlay contentColor={fg} radius={t.radius.button - t.border.button} />}
          </>
        )}
      </Pressable>
      {disabled && reason && reasonBelow ? (
        <View style={[styles.reason, { marginTop: t.space.sm, gap: t.space.xs }]}>
          {/* Ikon di tengah baris pertama alasan (Log Q-341) */}
          <LineIcon name="information-outline" color={colors.onSurfaceVariant} />
          <AppText variant="caption" style={styles.flex}>
            {reason}
          </AppText>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  full: { alignSelf: 'stretch' },
  base: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, overflow: 'hidden' },
  label: { textAlign: 'center', flexShrink: 1 },
  linkLabel: { fontFamily: fonts.body },
  linkGap: { gap: 2 },
  reason: { flexDirection: 'row', alignItems: 'flex-start' },
  flex: { flex: 1 },
});
