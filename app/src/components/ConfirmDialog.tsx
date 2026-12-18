import { useEffect, useRef, type ComponentRef, type ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppTheme } from '@/theme/ThemeContext';
import { colors, size, state } from '@/theme/tokens';
import { AppButton } from './AppButton';
import { AppText } from './AppText';
import { pressFeedback } from './feedback';
import { Icon, type IconName } from './Icon';
import { ToastHost } from './Toast';
import { useEqualButtons } from './useEqualButtons';
import { useKeyboardHeight } from './useKeyboardHeight';
import { useScrollFocusedIntoView } from './useScrollFocusedIntoView';

/** Lapisan gelap semi-transparan di belakang dialog dan sheet (brief §8): `scrim` (#000) dengan `state.scrim`. */
export const SCRIM = `rgba(0,0,0,${state.scrim})`;

interface ConfirmDialogProps {
  visible: boolean;
  /** Judul yang menjelaskan tujuan, mis. "Hapus Produk?" (brief §8). */
  title: string;
  /** Isi: teks biasa atau beberapa paragraf/butir. */
  children: ReactNode;
  /** Label tombol aksi, mis. "Hapus", "Tetap simpan". Tidak ada → dialog info dengan satu tombol [OK]. */
  confirmLabel?: string;
  onConfirm?: () => void;
  /** Label tombol batal (default "Batal"; dialog info: "OK"). */
  cancelLabel?: string;
  /** [Batal], tombol kembali HP, atau menekan di luar dialog. */
  onCancel: () => void;
  /** Aksi berbahaya (hapus, batal transaksi): tombol aksi merah + ikon peringatan di judul (brief §8 🔒). */
  danger?: boolean;
  /**
   * Tombol bersusun selebar dialog (aksi di atas, lalu tombol kedua), untuk label panjang yang berupa dua pilihan setara,
   * mis. [Gunakan Data Riwayat] / [Ya, Pembelian Lain] (§1.8). Bawaan: berdampingan, [Batal] di kiri.
   */
  stacked?: boolean;
  /** Tombol aksi belum bisa ditekan + alasannya (tampil di bawah tombol), mis. belum ada pilihan yang dipilih. */
  confirmDisabledReason?: string;
  /**
   * Tombol kembali HP / ketuk di luar dialog, bila berbeda dari tombol kedua (mis. tombol kedua juga menyimpan, sedangkan
   * menutup dialog tidak boleh menyimpan apa pun). Bawaan: sama dengan `onCancel`.
   */
  onDismiss?: () => void;
  /**
   * Aksi ketiga di tampilan bersusun, di antara aksi utama dan tombol batal, mis. [Buang Perubahan] di dialog "Simpan
   * perubahan dulu?" (§1.6: [Buang] [Batal] [Simpan & Lanjut]).
   */
  extraAction?: { label: string; onPress: () => void; danger?: boolean };
}

/**
 * Dialog konfirmasi K-05a: biasa, aksi berbahaya, atau info (hanya [OK]). Lapisan gelap di belakang,
 * judul menjelaskan tujuan, [Batal] selalu ada di kiri dan mudah ditemukan; aksi di kanan.
 */
export function ConfirmDialog({ visible, title, children, confirmLabel, onConfirm, cancelLabel, onCancel, danger, stacked, confirmDisabledReason, onDismiss, extraAction }: ConfirmDialogProps) {
  const dismiss = onDismiss ?? onCancel;
  const { mode, t } = useAppTheme();
  const klasik = mode === 'klasik';
  const info = !confirmLabel;
  // Dua tombol berdampingan sama tinggi tanpa label terpotong (lihat useEqualButtons)
  const { minHeight: buttonMin, track } = useEqualButtons();
  const keyboard = useKeyboardHeight(visible);
  // Jendela dialog digambar sampai ke balik status bar dan tombol navigasi HP (statusBarTranslucent + edge-to-edge): isi
  // yang tinggi (huruf 1,3, uji malam 04/12/2026) dulu tertutup jam di atas dan tombol navigasi di bawah
  const insets = useSafeAreaInsets();
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const scrollY = useRef(0);
  const contentHeight = useRef(0);
  // Isi baru hanya digulir ke tampilan bila muncul setelah user menyentuh isi dialog (memilih sesuatu), bukan karena isi
  // masih bertambah tinggi saat dialog baru dibuka (bagian atas dialog tidak boleh terlewat)
  const hasTouched = useRef(false);
  useScrollFocusedIntoView(scrollRef, scrollY, t.space.sm, visible);
  // Dicatat ulang setiap dialog dibuka (isinya bisa berbeda dari pembukaan sebelumnya)
  useEffect(() => {
    if (visible) return;
    contentHeight.current = 0;
    hasTouched.current = false;
  }, [visible]);

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={dismiss}>
      {/* Jarak atas-bawah kecil: saat keyboard muncul ruang layar menyempit, jadi dialog memakai hampir seluruh tinggi yang
          tersisa supaya isinya tidak terpotong (bug pemilik 08/11/2026, Log Q-125). Ruang keyboard ditambahkan sendiri di
          bawah: edge-to-edge membuat Android tidak memperkecil layar saat keyboard muncul (Log Q-459) */}
      <View
        style={[
          styles.backdrop,
          // Saat keyboard terbuka, ruang keyboard sudah mencakup tombol navigasi HP (seperti lembar, Sheet.tsx)
          { paddingHorizontal: t.space.lg, paddingTop: t.space.sm + insets.top, paddingBottom: t.space.sm + (keyboard.height || insets.bottom) },
        ]}
      >
        {/* Menekan di luar dialog = Batal */}
        <Pressable style={StyleSheet.absoluteFill} onPressIn={() => pressFeedback(mode)} onPress={dismiss} accessibilityLabel="Tutup dialog" />
        <View
          accessibilityViewIsModal
          style={[
            styles.dialog,
            {
              borderRadius: t.radius.dialog,
              padding: t.space.lg,
              gap: t.space.md,
              borderWidth: klasik ? t.border.card : 0,
            },
          ]}
        >
          <View style={[styles.titleRow, { gap: t.space.sm }]}>
            {danger && <Icon name="alert-circle-outline" size={28} color={colors.error} />}
            <AppText variant="section" accessibilityRole="header" style={styles.flex}>
              {title}
            </AppText>
          </View>
          {/* handled: dengan keyboard terbuka, ketukan pertama di kolom/tombol lain langsung berfungsi (dialog berisi dua kolom
              teks, mis. Tambah Pelanggan), bukan hanya menutup keyboard */}
          {/* persistentScrollbar: bila isi tetap tidak muat (HP kecil + keyboard), garis gulir selalu terlihat, jadi user tahu
              masih ada isi di bawah (Android; di web garis gulir bawaan browser) */}
          {/* Isi yang baru muncul karena pilihan user (mis. kolom "Tulis alasannya" setelah memilih Lainnya) ada di bagian
              bawah; bila dialog sudah penuh, isi itu tersembunyi di bawah garis gulir, jadi digulir sampai terlihat (uji malam
              huruf 1,3, 04/12/2026) */}
          <ScrollView
            ref={scrollRef}
            style={styles.body}
            contentContainerStyle={{ gap: t.space.sm }}
            keyboardShouldPersistTaps="handled"
            persistentScrollbar
            scrollEventThrottle={16}
            onScroll={(event) => {
              scrollY.current = event.nativeEvent.contentOffset.y;
            }}
            onTouchStart={() => {
              hasTouched.current = true;
            }}
            onContentSizeChange={(_width, height) => {
              if (hasTouched.current && contentHeight.current && height > contentHeight.current) scrollRef.current?.scrollToEnd({ animated: true });
              contentHeight.current = height;
            }}
          >
            {typeof children === 'string' ? <AppText>{children}</AppText> : children}
          </ScrollView>
          {stacked && !info ? (
            <View style={{ gap: t.space.sm }}>
              <AppButton label={confirmLabel} variant={danger ? 'danger' : 'primary'} onPress={onConfirm} disabled={!!confirmDisabledReason} disabledReason={confirmDisabledReason} />
              {extraAction && <AppButton label={extraAction.label} variant={extraAction.danger ? 'dangerOutline' : 'secondary'} onPress={extraAction.onPress} />}
              <AppButton label={cancelLabel ?? 'Batal'} variant="secondary" onPress={onCancel} />
            </View>
          ) : (
          <View style={[styles.actions, { gap: t.space.sm }]}>
            <View style={styles.flex}>
              <AppButton
                label={cancelLabel ?? (info ? 'OK' : 'Batal')}
                variant={info ? 'primary' : 'secondary'}
                onPress={onCancel}
                minHeight={info ? undefined : buttonMin}
                onLabelLayout={info ? undefined : track('cancel')}
              />
            </View>
            {!info && (
              <View style={styles.flex}>
                <AppButton
                  label={confirmLabel}
                  variant={danger ? 'danger' : 'primary'}
                  onPress={onConfirm}
                  minHeight={buttonMin}
                  onLabelLayout={track('confirm')}
                  disabled={!!confirmDisabledReason}
                  disabledReason={confirmDisabledReason}
                />
              </View>
            )}
          </View>
          )}
        </View>
      </View>
      {/* Toast tetap terlihat selama dialog terbuka (jendela Modal menutupi toast halaman, Log Q-200) */}
      <ToastHost />
    </Modal>
  );
}

/** Butir daftar di dalam dialog, mis. beberapa catatan singkat tanpa tombol. */
export function DialogBullet({ children }: { children: ReactNode }) {
  const { t } = useAppTheme();
  return (
    <View style={[styles.bullet, { gap: t.space.sm }]}>
      <AppText>•</AppText>
      {typeof children === 'string' ? <AppText style={styles.flex}>{children}</AppText> : <View style={styles.flex}>{children}</View>}
    </View>
  );
}

/**
 * Satu alasan + tombol pintas ke tempat masalahnya diselesaikan, mis. alasan "Produk Belum Bisa Dihapus" + [Buka Sesuaikan
 * Stok] (Log Q-48). Tanpa titik butir supaya tombolnya selebar dialog seperti [OK]; alasan berikutnya dipisah garis tipis.
 */
export function DialogReason({ children, action, separated }: { children: string; action: { label: string; icon: IconName; onPress: () => void }; separated?: boolean }) {
  const { t } = useAppTheme();
  return (
    <View style={{ gap: t.space.sm, paddingTop: separated ? t.space.xs : 0 }}>
      {separated && <View style={[styles.divider, { marginBottom: t.space.xs }]} />}
      <AppText>{children}</AppText>
      <AppButton label={action.label} variant="secondary" icon={action.icon} onPress={action.onPress} />
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: SCRIM, justifyContent: 'center', alignItems: 'center' },
  dialog: {
    width: '100%',
    maxWidth: 480,
    // Dibatasi jarak atas-bawah latar (lihat backdrop), bukan 85%: ruang saat keyboard terbuka dipakai penuh
    maxHeight: '100%',
    backgroundColor: colors.surfaceContainerLowest,
    borderColor: colors.outline,
    elevation: 6,
  },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start' },
  body: { flexGrow: 0 },
  actions: { flexDirection: 'row', minHeight: size.buttonPrimary },
  bullet: { flexDirection: 'row', alignItems: 'flex-start' },
  divider: { height: 1, backgroundColor: colors.outlineVariant },
  flex: { flex: 1, minWidth: 0 },
});
