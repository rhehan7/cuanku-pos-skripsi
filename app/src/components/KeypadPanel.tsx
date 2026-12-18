import * as Haptics from 'expo-haptics';
import { useNavigation } from 'expo-router';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { NormalTextTheme, useAppTheme } from '@/theme/ThemeContext';
import { raised } from '@/theme/raised';
import { colors, fontScaleFactor, fonts, size, state } from '@/theme/tokens';
import { AppButton } from './AppButton';
import { AppText } from './AppText';
import { fitButtonLabel } from './buttonLabelFit';
import { pressFeedback, vibrationLevel } from './feedback';
import { noBreak } from './noBreak';
import { Icon, type IconName } from './Icon';
import { LineIcon } from './LineIcon';
import { SHORT_SCREEN, useGutter, useIsCrampedScreen } from './layout';
import { PressOverlay } from './PressOverlay';

/** Lama pesan tampil: cukup untuk dibaca pelan (user awam), lebih lama untuk pesan panjang. */
export const hintDuration = (text: string) => Math.min(10000, Math.max(5000, text.length * 70));

export type ActionKeyName = 'hapus' | 'kosongkan';

interface KeypadPanelProps<K extends string> {
  /** Grid tombol per baris; null = tempat kosong (posisi tombol lain tidak bergeser). */
  layout: (K | null)[][];
  /** Tombol nonaktif tetap terlihat abu-abu (C.1). Default: semua aktif. */
  isEnabled?: (key: K) => boolean;
  /** Nama tombol untuk pembaca layar (mis. "koma", "tiga nol"). */
  keyLabel?: (key: K) => string;
  /**
   * Proses satu tekanan. Kembalikan teks pesan bila tombol ditolak (dijelaskan ke user, Q-06), atau null
   * bila diterima.
   */
  onKey: (key: K | ActionKeyName) => string | null;
  /** Pesan penolakan hilang sendiri bila nilai ini berubah (mis. satuan kg ↔ gram diganti). */
  hintScope?: string;
  /** Ada → versi form dengan [Tutup keypad] (Log Q-321, Q-325). Tidak ada → versi dialog (keypad selalu tampil). */
  onDone?: () => void;
  /**
   * Keypad di dalam sheet yang tujuannya hanya mengisi satu angka (mis. Diskon tambahan, Log Q-115): tombol bawah menjadi
   * tombol utama sheet, mis. [Simpan Diskon] berwarna, menggantikan [Selesai] berbingkai.
   */
  done?: DoneAction;
  /**
   * Label tombol bawah berbingkai yang hanya menutup keypad. Bawaan "⌄ Tutup" (pemilik 19/11/2026, Log Q-293 lalu Q-321):
   * halaman yang memakai keypad punya tombol utamanya sendiri ([Simpan], [Tambah ke Keranjang]), jadi "Selesai" terbaca
   * seperti tombol penyelesai kedua; "Tutup" jelas dan menyebut aksinya. Sejak 20/11/2026 "⌄ Tutup keypad" (pemilik, Log
   * Q-325): menyebut apa yang ditutup, supaya tidak tertukar dengan [Tutup] lembar pilihan / dialog yang tampil di halaman
   * yang sama. "✓ Selesai" hanya bila menutup keypad memang
   * menyimpan isiannya dan tidak ada tombol simpan (mis. MDR QRIS di Pengaturan Toko).
   */
  closeLabel?: DoneAction;
  /**
   * Kolom ke-4 di sisi kanan grid, satu tombol per baris dari atas (mis. tombol cepat Uang Diterima di Pembayaran, versi
   * coba Log Q-135). Baris tanpa tombol samping dibiarkan kosong supaya tombol angka tidak bergeser.
   */
  side?: SideKey[];
  /**
   * Paksa susunan ringkas (seperti layar pendek) di semua tinggi layar: untuk sheet yang isinya di atas keypad cukup
   * banyak (Bayar Hutang), supaya isi pentingnya tidak tertutup keypad di HP biasa (Log Q-165). Tombol tetap 56 dp (C.1).
   */
  compact?: boolean;
}

/** Tombol samping keypad: `label` singkat (muat di lebar ±76 dp), `accessibilityLabel` lengkap (mis. "Rp170.000"). */
export interface SideKey {
  label: string;
  accessibilityLabel: string;
  onPress: () => void;
}

/** Tombol utama di dasar keypad (lihat `done`). */
export interface DoneAction {
  label: string;
  icon?: IconName;
  /**
   * Label pendek saat tombol berbagi baris [Kosongkan] … [Hapus] di HP pendek yang sempit (mis. "Simpan" untuk "Simpan
   * Pembayaran"): tetap satu baris, dan keypad tidak bertambah satu baris yang bisa menutupi kolom (pemilik 05/12/2026,
   * Log Q-482). Konteksnya jelas dari judul lembar (Bayar Hutang, Diskon).
   */
  shortLabel?: string;
}

/** Tinggi tombol angka: Klasik sedikit lebih tinggi; keduanya ≥56 (C.1). */
const KEY_HEIGHT = { klasik: 60, modern: size.keypadKey } as const;
/**
 * Layar pendek (tinggi < 720 dp, mis. HP 360×640): keypad diringkas supaya kolom yang diisi tetap terlihat,
 * tetap dalam batas spesifikasi C.1: tombol 56, jarak 8, jarak ekstra sebelum [Kosongkan]/[Hapus] 16.
 * Juga batas "layar kecil" untuk tooltip mengambang di form ber-keypad (KeypadForm, pemilik 04/11/2026).
 */
export { SHORT_SCREEN };
/**
 * Batas layar sangat pendek (dp), mis. HP 360×640 (pemilik 05/12/2026, Log Q-480): memindah [Tutup keypad] saja belum
 * cukup, kolom Jumlah di Isi Jumlah Klasik masih terpotong header. Di bawah batas ini tombol angka setinggi 48 dp (ukuran
 * sentuh minimum, tetap mudah ditekan) dan baris [Kosongkan]/[Hapus] lebih rapat ke grid.
 */
const VERY_SHORT_SCREEN = 680;

/**
 * Panel keypad bersama Keypad Jumlah (K-02, C.1) dan Keypad Rupiah (K-04, C.3): grid tombol, pesan
 * penolakan, [Kosongkan]/[Hapus], [Selesai]. Setiap tekanan: tombol berubah warna sesaat +
 * getar halus; tombol ditolak: getar peringatan + pesan di atas keypad.
 */
export function KeypadPanel<K extends string>({ layout, isEnabled, keyLabel, onKey, hintScope = '', onDone, done, closeLabel, side, compact }: KeypadPanelProps<K>) {
  const { mode, t, fontScale } = useAppTheme();
  const klasik = mode === 'klasik';
  const insets = useSafeAreaInsets();
  // Ringkas di layar pendek, dan lebih awal saat Ukuran huruf diperbesar (teks kolom + tooltip lebih tinggi,
  // K-03 v9): tombol tetap 56 (C.1), hanya jaraknya yang dirapatkan
  const window = useWindowDimensions();
  const short = compact || window.height < SHORT_SCREEN * fontScaleFactor[fontScale];
  const veryShort = window.height < VERY_SHORT_SCREEN * fontScaleFactor[fontScale];
  // Tablet: latar panel selebar layar, tombol selebar isi halaman
  const gutter = useGutter();
  // Lebar satu tombol saat ada kolom samping (4 kolom, jarak 8): untuk menghitung ukuran huruf label samping. Lebar
  // tombol = lebar layar dikurangi `gutter` kiri-kanan (di tablet `gutter` sudah memuat sisa di luar isi 600 dp, jadi tidak
  // dibatasi contentMax lagi; sebelumnya terpotong dua kali sehingga angka tombol cepat mengecil di tablet, Log Q-370)
  /*
   * Layar sesak (layar kecil + huruf besar, aturan yang sama dengan Isi Jumlah Q-483): keypad dirapatkan supaya judul kolom,
   * kolom, dan keterangannya terlihat bersamaan di atasnya (pemilik 05/12/2026, Log Q-488: "update bagian keypadnya agar
   * ketiganya bisa terlihat bersamaan"). Tombol angka 44 dp (batas minimum WCAG 2.5.5; tombolnya tetap lebar ±100 dp),
   * jarak antartombol 6, bantalan panel 4. Layar biasa tidak berubah
   */
  const isCramped = useIsCrampedScreen(fontScaleFactor[fontScale]);
  const keyGap = isCramped ? 6 : 8;
  const sideKeyWidth = (window.width - 2 * gutter - 3 * keyGap) / 4;
  const keyHeight = isCramped ? 44 : veryShort ? size.touchMin : short ? size.keypadKey : KEY_HEIGHT[mode];
  /*
   * [Tutup keypad] selalu di tengah baris [Kosongkan] … [Hapus], di semua ukuran layar (pemilik 06/12/2026, Log Q-502:
   * "dijadikan satu baris saja … labelnya kalau tidak muat satu baris, dibuat menjadi 2 baris"; sebelumnya hanya di layar
   * pendek, Q-370/Q-480). Keypad lebih pendek satu baris, jadi kolom yang diisi lebih lega di atasnya. Tombol simpan sheet
   * (`done`, mis. [Simpan Diskon]) tetap baris sendiri di layar biasa: tombol utama selebar layar
   */
  const closeInRow = !done || short;
  // HP (lebar < 600): tiga tombol berbagi satu baris, jadi jarak dalam [Kosongkan]/[Hapus] dirapatkan supaya tombol tengah
  // cukup lebar untuk labelnya (2 baris bila perlu)
  const isNarrowRow = closeInRow && window.width < size.contentMax;
  const rowCloseLabel = closeLabel?.label ?? 'Tutup keypad';
  // Jarak dari grid ke baris [Kosongkan]/[Hapus] dan ke tombol simpan sheet: 16 dp (batas C.1), Modern sebelumnya 24
  // (audit jarak pemilik 06/12/2026, Log Q-504); layar pendek tetap jaraknya sendiri
  const actionsGap = Math.min(t.space.lg, 16);
  const [hintState, setHintState] = useState<{ scope: string; text: string } | null>(null);
  const hint = hintState?.scope === hintScope ? hintState.text : '';
  const hintTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(hintTimer.current), []);

  // Pesan penolakan di atas keypad + getar peringatan; hilang sendiri setelah cukup waktu untuk dibaca
  const showHint = (text: string) => {
    // Getar peringatan (berbeda dari getar tekan); tidak bergetar bila Getar saat menekan = Mati (Log Q-290)
    if (vibrationLevel(mode) !== 'mati') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    setHintState({ scope: hintScope, text });
    clearTimeout(hintTimer.current);
    hintTimer.current = setTimeout(() => setHintState(null), hintDuration(text));
  };

  const press = (key: K | ActionKeyName) => {
    const rejected = onKey(key);
    if (rejected) {
      showHint(rejected);
      return;
    }
    pressFeedback(mode);
    setHintState(null);
  };

  /*
   * Keyboard laptop di pratinjau web (pemilik 31/10/2026, Log Q-58): hanya tombol yang ada di keypad ini yang bisa
   * diketik, lewat jalur yang sama dengan menekan tombol di layar (aturan dan pesan penolakannya sama).
   *   0–9 → angka · koma/titik → koma (hanya keypad yang punya koma) · Backspace → [Hapus] · Delete → [Kosongkan]
   *   Enter/Esc → [Selesai] (versi form). Huruf/simbol lain → pesan "hanya angka". Pecahan ¼ ½ ¾ tetap lewat tombol layar.
   * Tidak aktif saat yang sedang diketik adalah kolom teks biasa (mis. Nama Produk), dan Ctrl/Alt/Cmd dibiarkan
   * untuk pintasan browser. Di HP (Android/iOS) bagian ini tidak dipakai.
   */
  const onKeyboard = useEffectEvent((event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const target = event.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
    const keys = layout.flat().filter((key): key is K => key !== null);
    const hasComma = keys.includes(',' as K);
    let key: K | ActionKeyName | null = null;
    if (/^[0-9]$/.test(event.key) && keys.includes(event.key as K)) key = event.key as K;
    else if ((event.key === ',' || event.key === '.') && hasComma) key = ',' as K;
    else if (event.key === 'Backspace') key = 'hapus';
    else if (event.key === 'Delete') key = 'kosongkan';
    else if ((event.key === 'Enter' || event.key === 'Escape') && onDone) {
      event.preventDefault();
      onDone();
      return;
    }
    if (key) {
      event.preventDefault();
      press(key);
    } else if (event.key.length === 1 && event.key !== ' ') {
      // Satu karakter yang tidak ada di keypad (huruf, simbol): dijelaskan, bukan diam ("jangan pernah diam")
      event.preventDefault();
      showHint(`Kolom ini hanya bisa diisi angka${hasComma ? ' dan koma' : ''}. Huruf dan simbol tidak bisa dipakai.`);
    }
  });
  /*
   * Hanya selama halamannya tampil di depan: halaman di belakang (mis. Tambah Produk saat P-05 dibuka) tetap terpasang,
   * dan tanpa ini ketikan di halaman depan ikut masuk ke kolomnya (bug pemilik 02/11/2026: Harga Jual 2000 → 20005068).
   * Fokus dicek saat tombol ditekan (`navigation.isFocused()`), bukan lewat useIsFocused, supaya panel tidak digambar
   * ulang setiap halaman berganti fokus (pengukuran 02/11/2026: halaman ber-keypad ±30% lebih lambat dibuka).
   */
  const navigation = useNavigation();
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const listener = (event: KeyboardEvent) => {
      if (navigation.isFocused()) onKeyboard(event);
    };
    document.addEventListener('keydown', listener);
    return () => document.removeEventListener('keydown', listener);
  }, [navigation]);

  const keyRadius = t.radius.button;

  return (
    <View
      style={[
        styles.panel,
        {
          // Modern: latar panel lebih muda (pemilik 08/11/2026: abu-abu Modern terlalu kuat, Log Q-108 g); Klasik tetap,
          // tombolnya sudah berbingkai jelas
          backgroundColor: klasik ? colors.surfaceContainerHighest : colors.surfaceContainer,
          paddingHorizontal: gutter,
          paddingTop: isCramped ? t.space.xs : short ? t.space.sm : t.space.md,
          paddingBottom: (onDone && !closeInRow ? actionsGap : isCramped ? t.space.xs : t.space.sm) + (onDone ? insets.bottom : 0),
        },
      ]}
    >
      {/* Pesan melayang tepat di atas keypad: tombol tidak bergeser saat pesan muncul/hilang,
          supaya user tidak salah tekan (K-02 v3) */}
      {hint ? (
        <View
          pointerEvents="none"
          accessibilityLiveRegion="polite"
          style={[styles.hint, { left: gutter, right: gutter, bottom: '100%', marginBottom: t.space.sm }]}
        >
          <LineIcon name="information-outline" color={colors.onSurface} />
          <AppText variant="caption" color="onSurface" style={styles.flex}>
            {hint}
          </AppText>
        </View>
      ) : null}

      {/* Tulisan tombol keypad tetap seukuran huruf Normal (usul pemilik 05/12/2026, Log Q-485); pesan di atas tetap ikut
          membesar karena kalimat yang harus dibaca */}
      <NormalTextTheme>
      <View style={[styles.grid, { gap: keyGap }]}>
        {layout.map((row, rowIndex) => (
          <View key={rowIndex} style={[styles.row, { gap: keyGap }]}>
            {row.map((key, columnIndex) => {
              // Tempat kosong ikut menghitung tebal bingkai tombol (transparan); tanpa itu tombol sebarisnya lebih lebar dari
              // tombol di atasnya, jadi tepinya tidak lurus (Log Q-514)
              if (!key) return <View key={columnIndex} style={[styles.flex, styles.emptyKey, { borderWidth: klasik ? t.border.button : 0 }]} />;
              const enabled = isEnabled ? isEnabled(key) : true;
              const fg = enabled ? colors.onSurface : klasik ? colors.onSurfaceVariant : `rgba(23,29,30,${state.disabledContent})`;
              return (
                <Pressable
                  key={columnIndex}
                  accessibilityRole="button"
                  accessibilityLabel={keyLabel?.(key) ?? key}
                  accessibilityState={{ disabled: !enabled }}
                  onPress={() => press(key)}
                  style={({ pressed }) => [
                    styles.key,
                    {
                      height: keyHeight,
                      borderRadius: keyRadius,
                      backgroundColor: enabled ? colors.surfaceContainerLowest : `rgba(23,29,30,${state.disabledContainer / 2})`,
                      borderWidth: klasik && enabled ? t.border.button : 0,
                      borderColor: colors.outline,
                    },
                    // Modern: bayangan tipis menggantikan beda warna latar yang kini lebih kecil, supaya tombol tetap
                    // jelas terpisah dari panel (boxShadow tergambar di Android dan web, elevation hanya Android)
                    enabled && !klasik && styles.modernKey,
                    // Klasik: tombol timbul seperti tombol kalkulator; tombol nonaktif tetap rata
                    klasik && enabled && raised('neutral', pressed),
                  ]}
                >
                  {({ pressed }) => (
                    <>
                      <AppText
                        variant="keypad"
                        style={{ color: fg, fontFamily: fonts.bodySemiBold }}
                      >
                        {key}
                      </AppText>
                      {pressed && enabled && <PressOverlay contentColor={colors.onSurface} radius={keyRadius} />}
                    </>
                  )}
                </Pressable>
              );
            })}
            {side && (side[rowIndex] ? <SideButton k={side[rowIndex]} height={keyHeight} radius={keyRadius} width={sideKeyWidth} /> : <View style={[styles.flex, styles.emptyKey, { borderWidth: t.border.button }]} />)}
          </View>
        ))}
      </View>

      {/* Baris bawah: [Kosongkan] ujung kiri, [Hapus] ujung kanan, jarak ekstra ≥16 dari grid (C.1); [Tutup keypad] (dan di
          layar pendek tombol simpan sheet) di tengahnya, Log Q-502 */}
      <View style={[styles.actions, { marginTop: isCramped ? keyGap : veryShort ? t.space.sm : actionsGap }, closeInRow && { gap: isNarrowRow ? t.space.sm : t.space.md }]}>
        <ActionKey label="Kosongkan" onPress={() => press('kosongkan')} isTight={isNarrowRow} />
        {closeInRow && onDone && (
          // Baris sempit: jarak dalam tombol tengah dirapatkan (4 dp) supaya tulisannya mendapat lebar terbesar (Log Q-483).
          // Tombol simpan memakai label utuh 2 baris bila muat ("Simpan / Pembayaran"), bila tidak label pendeknya
          // ("Simpan"), pemilik 06/12/2026, Log Q-503. Layar sesak langsung label pendek: baris kedua menutupi isi lembar
          // (pilihan "Dibayar dengan" Bayar Hutang Klasik, Log Q-514)
          <View style={styles.flex}>
            {done ? (
              <AppButton label={isCramped ? (done.shortLabel ?? done.label) : done.label} fallbackLabel={isNarrowRow ? done.shortLabel : undefined} accessibilityLabel={done.label} icon={done.icon} onPress={onDone} compact={isNarrowRow} paddingX={isNarrowRow ? t.space.xs : undefined} />
            ) : (
              // Berbingkai (latar putih), bukan tombol utama: hanya menutup keypad, tombol utama halaman ([Simpan], [Tambah
              // ke Keranjang]) ada di halamannya; dua tombol berwarna sama membuat user ragu (pemilik 04/11/2026, Log Q-95).
              // Ikon ˅ tepat di sebelah tulisan (pemilik 07/12/2026, Log Q-517): kotak ikonnya sudah berjarak kosong ±5 dp
              <AppButton label={rowCloseLabel} icon={closeLabel?.icon ?? 'chevron-down'} iconGap={2} variant="secondary" onPress={onDone} compact={isNarrowRow} paddingX={isNarrowRow ? t.space.xs : undefined} />
            )}
          </View>
        )}
        <ActionKey label="Hapus" icon="backspace-outline" onPress={() => press('hapus')} isTight={isNarrowRow} />
      </View>

      {/* Tombol simpan sheet di layar biasa: baris sendiri selebar layar (tombol utama) */}
      {onDone && done && !closeInRow && (
        <View style={{ marginTop: actionsGap }}>
          <AppButton label={done.label} icon={done.icon} onPress={onDone} />
        </View>
      )}
      </NormalTextTheme>
    </View>
  );
}

/** Tombol samping (kolom ke-4): bergaris dan bertulisan hijau supaya berbeda dari tombol angka; Klasik timbul. */
function SideButton({ k: sideKey, height, radius, width }: { k: SideKey; height: number; radius: number; width: number }) {
  const { mode, t, fontLimit } = useAppTheme();
  const klasik = mode === 'klasik';
  const numeric = /\d/.test(sideKey.label);
  const { fontScale } = useWindowDimensions();
  /*
   * Angka tidak boleh terpatah ("100.00 / 0", HP 320–360 dan Ukuran font Android terbesar): ukuran huruf dihitung dari
   * ruang tulisan sebenarnya (lebar tombol dikurangi bingkai + jarak dalam) dan pembesaran huruf sistem; tulisan seperti
   * "Uang Pas" boleh dua baris dengan jarak baris rapat dan harus muat di tinggi tombol (Log Q-371, buttonLabelFit.ts).
   */
  const paddingX = numeric ? 2 : t.space.sm;
  const label = fitButtonLabel(
    sideKey.label,
    // Tinggi dikurangi cadangan 6 dp: dua baris yang pas sekali dengan ruang dalam tombol terpotong ekornya di Android ("penuh"
    // pada [Bayar penuh], tombol 44 dp layar sesak, uji 06/12/2026, Log Q-497). Tombol 56 dp tidak berubah ukurannya
    { width: width - 2 * t.border.button - 2 * paddingX, height: height - 2 * t.border.button - 6 },
    t.text.caption,
    Math.min(fontScale, fontLimit.text),
  );
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={sideKey.accessibilityLabel}
      onPressIn={() => pressFeedback(mode)}
      onPress={sideKey.onPress}
      style={({ pressed }) => [
        styles.key,
        // Tanpa jarak dalam di tombolnya: di Android jarak dalam ikut menambah lebar tombol flex (tombol "Bayar penuh"
        // tampak lebih lebar dari tombol nominal di bawahnya, pemilik 09/11/2026, Log Q-165). Jarak dalam dipindah ke tulisan.
        { height, borderRadius: radius, borderWidth: t.border.button, borderColor: colors.primary, backgroundColor: colors.surfaceContainerLowest },
        klasik && raised('neutral', pressed),
      ]}
    >
      {({ pressed }) => (
        <>
          <AppText
            num
            numberOfLines={2}
            // Tulisan (bukan angka) berjarak 8 dp dari bingkai supaya tidak mepet: "Bayar penuh" turun jadi dua baris
            // (Log Q-162); angka 2 dp karena ukurannya sudah dihitung dari lebar tombol
            style={{ color: colors.primary, textAlign: 'center', fontFamily: fonts.bodyBold, ...label, paddingHorizontal: paddingX }}
          >
            {numeric ? noBreak(sideKey.label) : sideKey.label}
          </AppText>
          {pressed && <PressOverlay contentColor={colors.primary} radius={radius} />}
        </>
      )}
    </Pressable>
  );
}

/** [Kosongkan] / [Hapus]: tombol teks (Klasik: berbingkai, K-01 v2). Selalu berlabel di kedua mode. */
/** `isTight`: berbagi baris dengan [Tutup] di HP pendek yang sempit, jadi jarak dalamnya dirapatkan (Log Q-480). */
function ActionKey({ label, icon, onPress, isTight }: { label: string; icon?: 'backspace-outline'; onPress: () => void; isTight?: boolean }) {
  const { mode, t } = useAppTheme();
  const klasik = mode === 'klasik';
  const fg = klasik ? colors.onSurface : colors.primary;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPressIn={() => pressFeedback(mode)}
      onPress={onPress}
      style={({ pressed }) => [
        styles.actionKey,
        {
          borderRadius: t.radius.button,
          paddingHorizontal: isTight ? (klasik ? t.space.md : t.space.xs) : t.space.lg,
          minWidth: isTight ? 0 : 96,
          borderWidth: klasik ? t.border.button : 0,
          borderColor: colors.outline,
          backgroundColor: klasik ? colors.surfaceContainerLowest : 'transparent',
        },
        klasik && raised('neutral', pressed),
      ]}
    >
      {({ pressed }) => (
        <>
          {icon && !klasik && <Icon name={icon} size={22} color={fg} />}
          <AppText variant="button" style={{ color: fg }}>
            {label}
          </AppText>
          {pressed && <PressOverlay contentColor={fg} radius={t.radius.button} />}
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  panel: {
    backgroundColor: colors.surfaceContainerHighest,
    borderTopWidth: size.line,
    borderTopColor: colors.outlineVariant,
  },
  grid: { gap: 8 },
  // Menutup tombol angka sepenuhnya (latar panel), supaya user tidak mencoba menekan tombol di bawahnya
  row: { flexDirection: 'row', gap: 8 },
  key: { flex: 1, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  modernKey: { boxShadow: '0 1px 2px 0 rgba(0,0,0,0.16)' },
  flex: { flex: 1 },
  emptyKey: { borderColor: 'transparent' },
  actions: { flexDirection: 'row', justifyContent: 'space-between' },
  actionKey: {
    minHeight: size.touchMin,
    minWidth: 96,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    overflow: 'hidden',
  },
  hint: {
    position: 'absolute',
    zIndex: 1,
    elevation: 4,
    borderWidth: size.line,
    borderColor: colors.warning,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 10,
    borderRadius: 8,
    backgroundColor: colors.warningContainer,
  },
});
