import { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, View, useWindowDimensions, type TextLayoutEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ownerPin } from '@/build/edition';
import { mark } from '@/build/ukur';
import { raised } from '@/theme/raised';
import { NormalTextTheme, useAppTheme } from '@/theme/ThemeContext';
import { colors, fonts, size, state } from '@/theme/tokens';
import { AppText } from './AppText';
import { hasBrokenWord } from './textLines';
import { pressFeedback } from './feedback';
import { Icon, ICON_INSET, type IconName } from './Icon';
import { PressOverlay } from './PressOverlay';
import { useUat } from './UatChoices';
import { useIsShortScreen } from './layout';
import { useRepeatGuard } from './useRepeatGuard';
import { fitTitleSize } from './titleFit';

/**
 * Tinggi baris judul header (× ukuran huruf) = tinggi asli huruf Plus Jakarta Sans (ascent 1038 + descent 222 per 1000),
 * lihat `titleStyle`.
 */
const HEADER_TITLE_LINE = 1.26;

interface HeaderAction {
  icon: IconName;
  /** Label pendek yang tampil ("Edit"). */
  label: string;
  /** Nama lengkap untuk pembaca layar ("Edit Pelanggan"). */
  accessibilityLabel?: string;
  onPress?: () => void;
  /** Ikon ambigu/tidak familiar: di Modern tetap tampil bersama label (B.4, Q-21b). Default: ikon saja di Modern. */
  ambiguous?: boolean;
  /** Membuka halaman lain: di Modern label diberi tanda › di akhir, sama dengan tautan teks (pemilik 03/11/2026, Log Q-83). */
  navigate?: boolean;
  /** Aksi berbahaya (mis. Kosongkan keranjang): merah di kedua mode; Klasik tetap berlatar putih (Log Q-116). */
  danger?: boolean;
}

interface AppHeaderProps {
  title: string;
  /**
   * Lanjutan judul yang turun utuh ke baris kedua bila judul tidak muat satu baris, mis. " · Indomie Goreng" pada "Ubah
   * Item · Indomie Goreng" (pemilik 06/12/2026, Log Q-507: "yang dibuat turun ke baris kedua itu 'poin' + semua teks nama
   * produknya"). Muat satu baris → tampil sebaris dengan `title`.
   */
  titleTail?: string;
  onBack?: () => void;
  action?: HeaderAction;
}

/**
 * Tombol header Klasik: ikon besar + label kecil di bawahnya (seperti tombol menu bawah). Berbingkai dan timbul seperti
 * tombol lain di Klasik ("yang timbul = bisa ditekan", pemilik 02/11/2026, Log Q-71f); ukuran dan letaknya tetap.
 * Bingkai sewarna isinya: abu-abu untuk Kembali, hijau untuk aksi (seperti tombol sekunder).
 */
function StackedButton({ icon, label, accessibilityLabel, onPress, color, border, iconOnly }: HeaderAction & { color: string; border: string; iconOnly?: boolean }) {
  const { mode, t } = useAppTheme();
  // Layar pendek: ikon 24 (bukan 30), supaya header tidak memakan ruang (Log Q-481)
  const isShort = useIsShortScreen();
  // Pengaman ketukan ganda: ← Kembali tidak mundur dua halaman sekaligus (useRepeatGuard)
  const guard = useRepeatGuard();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      onPressIn={() => pressFeedback(mode)}
      onPress={() => guard(onPress)}
      style={({ pressed }) => [
        styles.stacked,
        // Pembanding UAT Q-286 A: ikon saja = tombol persegi 48 dp (header lebih pendek)
        iconOnly && styles.iconOnly,
        // Layar biasa 56 dp seperti semula (pemilik 06/12/2026, Log Q-509); layar pendek pas ikon + label (min 48 dp)
        !isShort && !iconOnly && styles.stackedTall,
        { borderRadius: t.radius.button, borderWidth: t.border.button, borderColor: border },
        raised('neutral', pressed, t.border.button),
      ]}
    >
      {({ pressed }) => (
        <>
          <Icon name={icon} size={iconOnly ? 28 : isShort ? 24 : 30} color={color} />
          {!iconOnly && (
            <AppText style={[styles.stackedLabel, { color }]}>
              {label}
            </AppText>
          )}
          {pressed && <PressOverlay contentColor={color} radius={t.radius.button - t.border.button} />}
        </>
      )}
    </Pressable>
  );
}

/** Tombol header Modern: ikon saja (ikon familiar, mis. ← ✏️), atau ikon + label pendek bila ikonnya ambigu. */
function InlineButton({ icon, label, accessibilityLabel, onPress, showLabel, navigate, danger, edge }: HeaderAction & { showLabel: boolean; edge: 'start' | 'end' }) {
  const { mode, t } = useAppTheme();
  const color = danger ? colors.error : showLabel ? colors.primary : colors.onSurface;
  /*
   * Penjajaran yang terlihat mata (pemilik 08/11/2026, Log Q-119):
   * - Ikon saja: gambar ikon MaterialCommunityIcons berjarak ±4 dp di dalam kotak 24 dp-nya, jadi tombol digeser 4 dp ke
   *   tepi layar supaya gambar ← / ✏️ tepat di garis tepi isi (16 dp), bukan kotak tak terlihatnya.
   * - Ikon + label: huruf label lebih kecil dari judul, jadi bila sama-sama di tengah, garis dasar label ±4 dp lebih tinggi.
   *   Diturunkan sebesar ±2/3 selisih ukuran huruf (judul − label; ikut membesar bila Ukuran huruf diperbesar), supaya
   *   tulisan label segaris dengan tulisan judul.
   */
  const optical = showLabel
    ? { transform: [{ translateY: Math.round(((t.text.title - t.text.button) * 2) / 3) }] }
    : edge === 'start'
      ? { marginLeft: -ICON_INSET }
      : { marginRight: -ICON_INSET };
  const guard = useRepeatGuard();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      onPressIn={() => pressFeedback(mode)}
      onPress={() => guard(onPress)}
      // Tombol berlabel (mis. [Riwayat ›]) = tautan: saat ditekan memudar tanpa latar, sama dengan tautan teks Modern
      // (pemilik 03/11/2026, Log Q-83); tombol ikon saja (←) tetap berlatar bulat
      style={({ pressed }) => [styles.inline, optical, showLabel && pressed && { opacity: state.linkPressed }]}
    >
      {({ pressed }) => (
        <>
          <Icon name={icon} size={24} color={color} />
          {showLabel && (
            <AppText variant="button" style={{ color }}>
              {label}
            </AppText>
          )}
          {showLabel && navigate ? <Icon name="chevron-right" size={22} color={color} /> : null}
          {pressed && !showLabel && <PressOverlay contentColor={color} radius={999} />}
        </>
      )}
    </Pressable>
  );
}

/**
 * Header K-01c. Klasik (v2): satu baris, tombol bertumpuk ikon + label. Modern: ← + judul + aksi berikon
 * (label hanya bila ikonnya ambigu, B.4).
 * Judul panjang turun ke baris kedua di kedua mode, tidak pernah dipotong "…" (pemilik 03/11/2026, Log Q-80 a:
 * aturannya satu, teks tidak pernah dipotong; menggantikan judul Modern satu baris dari Q-78).
 *
 * Header juga mengisi area status bar HP dengan warnanya sendiri (pemilik 03/11/2026: warna status bar berbeda dari
 * header), jadi halaman ber-header memakai SafeAreaView tanpa sisi atas (`edges={['left', 'right']}`).
 */
export function AppHeader(props: AppHeaderProps) {
  return (
    <>
      {/* Isi top app bar (judul, ← / Kembali, tombol aksi) tetap ukuran huruf Normal, berapa pun Ukuran huruf aplikasi dan
          huruf HP (pemilik 05/12/2026, Log Q-487), seperti keypad (Q-485). Pita pengingat PIN di bawahnya tetap ikut
          membesar: kalimat yang dibaca */}
      <NormalTextTheme>
        <HeaderBar {...props} />
      </NormalTextTheme>
      {ownerPin && <ownerPin.PinRememberBanner />}
    </>
  );
}

function HeaderBar({ title: baseTitle, titleTail, onBack, action }: AppHeaderProps) {
  // Alat ukur kinerja (build EXPO_PUBLIC_UKUR=1 saja, Log Q-439): saat halaman ini tergambar pertama kali
  useEffect(() => mark(`tergambar: ${baseTitle}`), [baseTitle]);
  /*
   * `titleTail` (Log Q-507): digambar dulu sebaris; bila onTextLayout membaca lebih dari satu baris, digambar ulang dengan
   * pindah baris tepat sebelum lanjutannya, jadi baris 2 berisi "· nama produk" utuh. Disimpan bersama judulnya supaya
   * judul lain dinilai ulang. Web tidak punya onTextLayout: tetap sebaris (dibungkus biasa)
   */
  const [tailWrappedFor, setTailWrappedFor] = useState<string | null>(null);
  const oneLineTitle = baseTitle + (titleTail ?? '');
  const isTailWrapped = !!titleTail && tailWrappedFor === oneLineTitle;
  const title = isTailWrapped ? `${baseTitle}\n${titleTail.trimStart()}` : oneLineTitle;
  const { mode, t, fontLimit } = useAppTheme();
  const klasik = mode === 'klasik';
  const insets = useSafeAreaInsets();
  const { fontScale } = useWindowDimensions();
  // Lebar ruang judul (di antara tombol kiri dan kanan), diukur sekali saat header digambar
  const [titleWidth, setTitleWidth] = useState(0);
  const titleSize = fitTitleSize(title, titleWidth, t.text.title, Math.min(fontScale, fontLimit.text));
  const back: HeaderAction = { icon: 'arrow-left', label: 'Kembali', onPress: onBack };
  // Pembanding UAT (pemilik 18/11/2026, Log Q-286 A, Q-01): Kembali Klasik ikon ← saja, tanpa tulisan "Kembali"
  const { choices } = useUat();
  /*
   * Judul yang di antara tombol kiri-kanan menjadi 3 baris atau lebih (huruf HP diperbesar, pemilik 04/12/2026, Log Q-477:
   * "Kelola Produk & Stok" 3 baris di Klasik huruf 1,3) disusun 2 baris: baris 1 judul selebar header, baris 2 sisa
   * judul di tengah di antara [Kembali] dan tombol aksi. Langkahnya: 'normal' → (judul ≥ 3 baris) 'ukur' (judul utuh
   * selebar header untuk membaca kata mana yang muat di baris 1) → 'pecah'. Hanya Android/iOS (web tidak punya
   * onTextLayout); judul pendek tidak pernah melewati langkah ini.
   */
  const [split, setSplit] = useState<{ title: string; phase: 'ukur' | 'pecah'; first: string; rest: string } | null>(null);
  const splitPhase = split?.title === title ? split.phase : null;
  /*
   * Tinggi baris judul pas setinggi hurufnya (pemilik 06/12/2026, Log Q-495, Q-501): 1,26× ukuran huruf = tinggi asli font,
   * bukan 1,35× seperti judul bagian. Lebih kecil dari itu memotong ekor huruf j g p y di Android (1,15× pada Q-495:
   * "Keranjang", "Laporan" terpotong di foto HP), karena Android membagi kekurangan tinggi baris ke atas dan bawah huruf.
   * Dibulatkan ke atas supaya tidak kurang sepersekian dp
   */
  const titleStyle = { fontSize: titleSize, lineHeight: Math.ceil(titleSize * HEADER_TITLE_LINE) };
  const onNormalTitleLines = (event: TextLayoutEvent) => {
    const lines = event.nativeEvent.lines;
    if (titleTail && !isTailWrapped && lines.length > 1) {
      setTailWrappedFor(oneLineTitle);
      return;
    }
    // Judul dipisah hanya bila bersama tombol kiri-kanan lebih dari 2 baris (pemilik 05/12/2026, Log Q-487: "Catat Transaksi"
    // 2 baris tetap sebaris dengan ← dan Riwayat), atau bila sebuah kata terpatah di tengah ("Keranjan / g", Log Q-484)
    if (splitPhase === null && (lines.length > 2 || hasBrokenWord(lines, title))) setSplit({ title, phase: 'ukur', first: '', rest: '' });
  };
  const onFullWidthTitleLines = (event: TextLayoutEvent) => {
    if (splitPhase !== 'ukur') return;
    // Baris pertama selebar header; sisanya (bisa kosong bila judul muat satu baris) ke tengah baris 2
    const first = event.nativeEvent.lines[0]?.text ?? title;
    setSplit({ title, phase: 'pecah', first: first.trim(), rest: title.slice(first.length).trim() });
  };
  const backButton =
    onBack &&
    (klasik ? (
      <StackedButton {...back} color={colors.onSurface} border={colors.outline} iconOnly={choices.header === 'ikon'} />
    ) : (
      <InlineButton {...back} showLabel={false} edge="start" />
    ));
  const actionButton =
    action &&
    (klasik ? (
      <StackedButton {...action} color={action.danger ? colors.error : colors.primary} border={action.danger ? colors.error : colors.primary} />
    ) : (
      <InlineButton {...action} showLabel={!!action.ambiguous} edge="end" />
    ));
  /*
   * Tinggi header. Layar pendek: pas dengan isinya (pemilik 06/12/2026, Log Q-501: "space di atas & di bawah baris teks dan
   * icon … buat pas saja"): Modern 48 dp (tombol ikon 48 dp = ukuran sentuh minimum) tanpa jarak atas-bawah. Layar biasa:
   * tinggi semula (pemilik 06/12/2026, Log Q-509: "tinggi header di ukuran layar normal yang dibuat lebih pendek ini tidak
   * cocok"): Modern 56 dp dengan jarak 4 dp di atas-bawah. Judul 2 baris menambah tinggi. Klasik: jarak 4 dp di atas dan
   * bawah tombol bertumpuk (untuk bayangan timbulnya); tinggi tombolnya lihat `stacked`
   */
  const isShortScreen = useIsShortScreen();
  const barPadding = klasik
    ? { paddingHorizontal: size.screenGutter, paddingBottom: t.space.xs, paddingTop: insets.top + t.space.xs, borderBottomWidth: size.line, borderBottomColor: colors.outlineVariant }
    : isShortScreen
      ? { paddingHorizontal: t.space.xs, paddingTop: insets.top, minHeight: size.touchMin + insets.top }
      : { paddingHorizontal: t.space.xs, paddingBottom: t.space.xs, paddingTop: insets.top + t.space.xs, minHeight: 56 + insets.top };

  if (splitPhase) {
    return (
      <>
        <View style={[styles.splitBar, barPadding, { gap: t.space.xs }]}>
          {/* Baris 1: judul selebar header (pembaca layar mendengar judul utuh di sini) */}
          <AppText
            variant="title"
            style={[styles.splitFirst, titleStyle]}
            accessibilityRole="header"
            accessibilityLabel={title}
            onTextLayout={onFullWidthTitleLines}
          >
            {splitPhase === 'ukur' ? title : split?.first}
          </AppText>
          {/* Baris 2: [Kembali] · sisa judul di tengah · aksi */}
          <View style={[styles.splitRow, { gap: 16 }]}>
            {backButton}
            <AppText variant="title" style={[styles.splitRest, titleStyle]} importantForAccessibility="no-hide-descendants">
              {splitPhase === 'ukur' ? '' : split?.rest}
            </AppText>
            {actionButton}
          </View>
        </View>
      </>
    );
  }

  return (
    <>
    <View
      style={[
        styles.bar,
        // Klasik: tepi tombol berbingkai sejajar tepi isi halaman (16 dp) di kiri dan kanan (pemilik 08/11/2026, Log Q-118).
        // Modern 56 dp (sebelumnya 64; pemilik 17/11/2026, Log Q-263: ruang untuk isi utama); judul 2 baris tetap menambah
        // tinggi; tombol ikonnya tanpa bingkai, ikonnya sudah jatuh tepat di 16 dp (jarak 4 + jarak dalam tombol 12)
        barPadding,
        // Tanpa tombol kembali (mis. layar pertama Aktivasi Toko): judul sejajar isi halaman
        !onBack && { paddingLeft: size.screenGutter },
        // Tanpa tombol di kanan: judul yang panjang tidak menempel ke tepi layar
        !action && { paddingRight: size.screenGutter },
      ]}
    >
      {backButton}
      <AppText
        variant="title"
        style={[styles.title, titleStyle]}
        accessibilityRole="header"
        onLayout={(event) => setTitleWidth(Math.round(event.nativeEvent.layout.width))}
        onTextLayout={Platform.OS === 'web' ? undefined : onNormalTitleLines}
      >
        {title}
      </AppText>
      {actionButton}
    </View>
    {/* Pita "PIN diingat" (Log Q-179): hanya tampil selama PIN pemilik sedang diingat; edisi skripsi tanpa PIN (Q-412) */}
    </>
  );
}

const styles = StyleSheet.create({
  // Jarak tombol–judul 16 dp (pemilik 03/11/2026, Log Q-77 c pilihan A; sebelumnya 8 dp, terasa terlalu rapat)
  bar: { flexDirection: 'row', alignItems: 'center', gap: 16, backgroundColor: colors.surfaceContainerLowest },
  title: { flex: 1, minWidth: 0 },
  // Judul 2 baris (Log Q-477): baris 1 selebar header, baris 2 = tombol kiri, sisa judul di tengah, tombol kanan
  splitBar: { backgroundColor: colors.surfaceContainerLowest },
  splitFirst: { alignSelf: 'stretch', textAlign: 'center' },
  splitRow: { flexDirection: 'row', alignItems: 'center' },
  splitRest: { flex: 1, minWidth: 0, textAlign: 'center' },
  // Layar pendek: tinggi = ikon + label + bingkai, minimal 48 dp ukuran sentuh (Log Q-481, Q-501); layar biasa 56 dp
  // (`stackedTall`, Log Q-509)
  stacked: {
    minWidth: 64,
    minHeight: size.touchMin,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceContainerLowest,
    overflow: 'hidden',
  },
  stackedTall: { minHeight: 56 },
  iconOnly: { minWidth: size.touchMin, minHeight: size.touchMin, paddingHorizontal: 0 },
  // "Kembali" satu kata tanpa huruf berekor bawah dan tidak pernah terbungkus, jadi boleh lebih rapat dari aturan lineRatio
  stackedLabel: { fontFamily: fonts.bodyBold, fontSize: 14, lineHeight: 17 },
  inline: {
    minWidth: size.touchMin,
    minHeight: size.touchMin,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 999,
    overflow: 'hidden',
  },
});
