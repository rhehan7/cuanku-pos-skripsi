import { useEffect, useState, type ReactNode } from 'react';
import { Animated, BackHandler, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppTheme } from '@/theme/ThemeContext';
import { colors, size } from '@/theme/tokens';
import { AppButton } from './AppButton';
import { AppText } from './AppText';
import { SCRIM } from './ConfirmDialog';
import { pressFeedback } from './feedback';
import { Icon, ICON_INSET, type IconName } from './Icon';
import { NavBarSimulation } from './NavBarSimulation';
import { PressOverlay } from './PressOverlay';
import { ToastHost } from './Toast';
import { useKeyboardHeight } from './useKeyboardHeight';

interface SheetFrameProps {
  visible: boolean;
  /** Tombol kembali HP atau menekan lapisan gelap di luar panel. */
  onClose: () => void;
  children: ReactNode;
  /** Tinggi tetap (maks.) supaya panel tidak memendek/memanjang mengikuti isi, mis. selama hasil pencarian berubah. */
  fill?: boolean;
  /** Tinggi maks. 95%: sheet berisi keypad (mis. Diskon tambahan) yang tidak muat dalam 85% di HP 360–393. */
  tall?: boolean;
  /**
   * Digambar di dalam halaman (lapisan di atas isi), bukan jendela Modal terpisah. Untuk lembar PIN (Log Q-180): di Android
   * Modal adalah jendela sendiri yang tidak ikut terlindung dari screenshot / rekam layar, sedangkan lapisan di dalam
   * halaman ikut terlindung. Pemanggil menaruhnya sebagai anak terakhir akar halaman (menutupi seluruh halaman).
   */
  inline?: boolean;
  /**
   * Jarak di bawah isi panel hanya 4 dp (di atas ruang bilah navigasi HP), untuk lembar pilihan yang diakhiri [Batal]:
   * pemilik 05/12/2026 (Log Q-490) "jarak di bawah tombol 'batal' terlalu tinggi". Di HP area bilah navigasi ikut berwarna
   * panel, jadi jarak 8 + 4 dp di atasnya terlihat seperti ruang kosong yang tinggi.
   */
  tightBottom?: boolean;
}

/**
 * Dasar panel dari bawah (K-05b/c): lapisan gelap, panel naik dari bawah, selebar isi halaman di tablet,
 * tinggi maks. 85% ruang yang tersedia (layar, atau di atas keyboard saat mengetik), ruang aman di bawah (tombol navigasi HP).
 */
function SheetFrame({ visible, onClose, children, fill, tall, inline, tightBottom }: SheetFrameProps) {
  if (inline)
    return visible ? (
      <InlineFrame onClose={onClose} fill={fill} tall={tall}>
        {children}
      </InlineFrame>
    ) : null;
  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      {/*
       * Ruang aman di dalam Modal dibaca dari jendela Modal itu sendiri, bukan dari halaman (anjuran
       * react-native-safe-area-context untuk Modal). Bug HP pemilik 08/11/2026 (Log Q-127): ruang tombol navigasi HP
       * terhitung dua kali, jadi di bawah [Batal] ada ruang kosong yang terlalu tinggi.
       */}
      <SafeAreaProvider>
        {/* Alat uji web (Log Q-283): tiruan bilah navigasi juga di jendela lembar; di HP tidak berbuat apa-apa */}
        <NavBarSimulation>
          <SheetPanel visible={visible} onClose={onClose} fill={fill} tall={tall} tightBottom={tightBottom} isOwnWindow>
            {children}
          </SheetPanel>
          {/* Pesan dari dalam lembar tampil di atas lembar (toast halaman tertutup jendela Modal ini, Log Q-200) */}
          <ToastHost />
        </NavBarSimulation>
      </SafeAreaProvider>
    </Modal>
  );
}

/** Lapisan di dalam halaman (lihat `inline`): tombol kembali HP menutup lembar dulu, seperti Modal. */
function InlineFrame({ onClose, children, fill, tall }: Omit<SheetFrameProps, 'visible' | 'inline'>) {
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [onClose]);
  return (
    <View style={styles.inline}>
      <SheetPanel visible onClose={onClose} fill={fill} tall={tall}>
        {children}
      </SheetPanel>
    </View>
  );
}

/**
 * isOwnWindow: lembar di jendela Modal sendiri, jadi ruang keyboard diatur di sini. Lembar di dalam halaman (`inline`)
 * sudah ikut memendek bersama halaman (KeyboardRoom di akar aplikasi), jadi tidak ditambah lagi.
 */
function SheetPanel({ visible, onClose, children, fill, tall, tightBottom, isOwnWindow }: SheetFrameProps & { isOwnWindow?: boolean }) {
  const { mode, t } = useAppTheme();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardHeight(!!isOwnWindow);
  const [slide] = useState(() => new Animated.Value(1));

  useEffect(() => {
    if (!visible) return;
    slide.setValue(1);
    Animated.timing(slide, { toValue: 0, duration: 200, useNativeDriver: true }).start();
  }, [visible, slide]);

  return (
    // Panel naik di atas keyboard HP (edge-to-edge: halaman tidak diperkecil Android, Log Q-459), sehingga tombol bawah
    // seperti [Tambah Pelanggan] tetap terlihat saat mengetik
    <View style={[styles.backdrop, { paddingBottom: keyboard.height }]}>
      <Pressable style={StyleSheet.absoluteFill} onPressIn={() => pressFeedback(mode)} onPress={onClose} accessibilityLabel="Tutup" />
      <Animated.View
        accessibilityViewIsModal
        style={[
          styles.panel,
          {
            // Persen dari ruang yang tersedia (bukan tinggi layar): saat keyboard muncul ruangnya menyusut, jadi panel
            // ikut memendek dan judul + kolom cari tetap terlihat di atas keyboard (bug HP pemilik 31/10/2026)
            maxHeight: tall ? '95%' : '85%',
            height: fill ? '85%' : undefined,
            // Sheet berkeypad: panel keypad sudah memberi ruang aman bawahnya sendiri. Keyboard terbuka: bilah navigasi HP
            // ada di bawah keyboard, jadi ruang amannya tidak perlu lagi
            paddingBottom: tall ? 0 : (keyboard.height ? 0 : insets.bottom) + (tightBottom ? t.space.xs : t.space.sm),
            borderTopLeftRadius: t.radius.dialog,
            borderTopRightRadius: t.radius.dialog,
            transform: [{ translateY: slide.interpolate({ inputRange: [0, 1], outputRange: [0, 400] }) }],
          },
        ]}
      >
        {children}
      </Animated.View>
    </View>
  );
}

export interface SheetAction {
  label: string;
  icon: IconName;
  onPress: () => void;
  /** Aksi berbahaya (mis. Hapus Produk): ikon dan teks merah. */
  danger?: boolean;
}

interface ActionSheetProps {
  visible: boolean;
  /** Yang sedang dipilih, mis. nama produk "Kopi ABC" (Fitur 1 §1.2). */
  title: string;
  actions: SheetAction[];
  onClose: () => void;
}

/**
 * Action sheet K-05b (Fitur 1 §1.2): judul (nama produk), daftar aksi berikon + berlabel, garis pemisah,
 * [Batal] di bawah. Menekan aksi menutup sheet lalu menjalankan aksinya.
 */
export function ActionSheet({ visible, title, actions, onClose }: ActionSheetProps) {
  const { mode, t } = useAppTheme();
  const klasik = mode === 'klasik';
  return (
    <SheetFrame visible={visible} onClose={onClose} tightBottom>
      <View style={[styles.sheetHead, { paddingHorizontal: size.screenGutter, paddingVertical: t.space.md }]}>
        <AppText variant="section" accessibilityRole="header">
          {title}
        </AppText>
      </View>
      {actions.map((a) => {
        const textColor = a.danger ? colors.error : colors.onSurface;
        return (
          <Pressable
            key={a.label}
            accessibilityRole="button"
            accessibilityLabel={a.label}
            onPressIn={() => pressFeedback(mode)}
            onPress={() => {
              onClose();
              a.onPress();
            }}
            style={[styles.action, { paddingHorizontal: size.screenGutter, gap: t.space.md }]}
          >
            {({ pressed }) => (
              <>
                <Icon name={a.icon} size={26} color={textColor} />
                <AppText variant="bodyStrong" style={[styles.flex, { color: textColor }]}>
                  {a.label}
                </AppText>
                {pressed && <PressOverlay contentColor={textColor} radius={0} />}
              </>
            )}
          </Pressable>
        );
      })}
      <View style={styles.divider} />
      {klasik ? (
        // Klasik: [Batal] bergaris, supaya terlihat sebagai tombol, bukan tulisan biasa (K-01 v2)
        <View style={{ padding: size.screenGutter, paddingBottom: 0 }}>
          <AppButton label="Batal" variant="secondary" onPress={onClose} />
        </View>
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Batal"
          onPressIn={() => pressFeedback(mode)}
          onPress={onClose}
          style={[styles.action, styles.center]}
        >
          {({ pressed }) => (
            <>
              <AppText variant="button" style={{ color: colors.primary }}>
                Batal
              </AppText>
              {pressed && <PressOverlay contentColor={colors.primary} radius={0} />}
            </>
          )}
        </Pressable>
      )}
    </SheetFrame>
  );
}

interface BottomSheetProps {
  visible: boolean;
  /** Judul yang menjelaskan tujuan, mis. "Pilih kategori". */
  title: string;
  onClose: () => void;
  children: ReactNode;
  /** Bagian bawah yang selalu terlihat (tidak ikut digulir), mis. [Tambah kategori baru]. */
  footer?: ReactNode;
  /** Bagian atas di bawah judul yang tidak ikut digulir, mis. kolom cari. Ada isinya → tinggi panel tetap (`fill`). */
  top?: ReactNode;
  /** Keypad yang menempel di dasar sheet, tanpa jarak tepi (keypad punya latar dan jarak sendiri); sheet jadi `tall`. */
  dock?: ReactNode;
  /** Digambar di dalam halaman, bukan Modal (lihat SheetFrame `inline`), mis. lembar PIN. */
  inline?: boolean;
}

/**
 * Bottom sheet K-05c: judul + tombol tutup berlabel di kanan atas (brief §8: tombol batal mudah ditemukan;
 * K-01b: Klasik ikon + label "Tutup", Modern ikon saja), isi bisa digulir, bagian bawah opsional.
 */
export function BottomSheet({ visible, title, onClose, children, footer, top, dock, inline }: BottomSheetProps) {
  const { mode, t } = useAppTheme();
  const klasik = mode === 'klasik';
  return (
    <SheetFrame visible={visible} onClose={onClose} fill={!!top} tall={!!dock} inline={inline}>
      <View
        style={[
          styles.sheetHead,
          styles.headRow,
          {
            paddingLeft: size.screenGutter,
            // Tepi kanan yang terlihat sejajar tepi isi 16 dp (Log Q-119/Q-123): Klasik = bingkai [Tutup]; Modern = gambar ✕
            // (tombol 48 dp, ikon di tengah: kotak ikon 12 dp dari tepi tombol, gambarnya 4 dp lagi ke dalam)
            paddingRight: klasik ? size.screenGutter : size.screenGutter - (size.touchMin - 24) / 2 - ICON_INSET,
            paddingVertical: t.space.sm,
            gap: t.space.sm,
          },
        ]}
      >
        <AppText variant="section" accessibilityRole="header" style={styles.flex}>
          {title}
        </AppText>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Tutup"
          onPressIn={() => pressFeedback(mode)}
          onPress={onClose}
          style={[
            styles.close,
            klasik
              ? { borderWidth: t.border.button, borderColor: colors.outline, borderRadius: t.radius.button, paddingHorizontal: t.space.md }
              : { borderRadius: 999, width: size.touchMin },
          ]}
        >
          {({ pressed }) => (
            <>
              <Icon name="close" size={24} color={colors.onSurface} />
              {klasik && <AppText variant="button">Tutup</AppText>}
              {pressed && <PressOverlay contentColor={colors.onSurface} radius={klasik ? t.radius.button : 999} />}
            </>
          )}
        </Pressable>
      </View>
      {top ? <View style={{ paddingHorizontal: size.screenGutter, paddingTop: size.screenGutter }}>{top}</View> : null}
      <ScrollView
        // Lembar berkeypad (`dock`): isi boleh mengecil dan digulir bila ruang di atas keypad kurang. Tanpa ini isinya melewati
        // batas dan tertimpa keypad, mis. "Dibayar dengan [Tunai | QRIS]" Bayar Hutang Klasik 360×640 huruf 1,3 (uji
        // 06/12/2026, Log Q-497)
        style={top ? styles.flex : dock ? styles.shrink : undefined}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: size.screenGutter, gap: t.space.sm }}
      >
        {children}
      </ScrollView>
      {footer ? <View style={[styles.footer, { padding: size.screenGutter, paddingBottom: t.space.sm }]}>{footer}</View> : null}
      {dock}
    </SheetFrame>
  );
}

const styles = StyleSheet.create({
  shrink: { flexShrink: 1 },
  backdrop: { flex: 1, backgroundColor: SCRIM, justifyContent: 'flex-end' },
  // Di atas semua isi halaman, termasuk bar bawah yang menempel (zIndex web, elevation Android)
  inline: { ...StyleSheet.absoluteFill, zIndex: 1000, elevation: 1000 },
  panel: {
    width: '100%',
    maxWidth: size.contentMax,
    alignSelf: 'center',
    backgroundColor: colors.surfaceContainerLowest,
    overflow: 'hidden',
    elevation: 8,
  },
  sheetHead: { borderBottomWidth: size.line, borderBottomColor: colors.outlineVariant },
  headRow: { flexDirection: 'row', alignItems: 'center' },
  action: { minHeight: size.listItemMin - 16, flexDirection: 'row', alignItems: 'center', overflow: 'hidden' },
  center: { justifyContent: 'center' },
  divider: { height: 1, backgroundColor: colors.outlineVariant },
  close: { minHeight: size.touchMin, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, overflow: 'hidden' },
  footer: { borderTopWidth: size.line, borderTopColor: colors.outlineVariant },
  flex: { flex: 1, minWidth: 0 },
});
