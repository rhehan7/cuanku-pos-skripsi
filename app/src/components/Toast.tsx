import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppTheme } from '@/theme/ThemeContext';
import { colors, size } from '@/theme/tokens';
import { AppText } from './AppText';
import { pressFeedback } from './feedback';
import { Icon, type IconName } from './Icon';
import { useUat } from './UatChoices';

export type ToastTone = 'success' | 'error' | 'info';

const TONE: Record<ToastTone, { icon: IconName; color: string }> = {
  success: { icon: 'check-circle', color: colors.inversePrimary },
  error: { icon: 'alert-circle', color: colors.errorContainer },
  info: { icon: 'information-outline', color: colors.inverseOnSurface },
};

/**
 * Lama tampil mengikuti panjang pesan (pemilik 19/11/2026, Log Q-301: 3–7 detik terasa terlalu lama): ±0,8 detik untuk
 * melihat + 40 ms per huruf (kecepatan baca pelan), paling singkat 2 detik, paling lama 5 detik. Klasik 1,2× lebih lama
 * (user awam / lansia membaca lebih pelan). Pesan yang ingin dibaca lebih lama bisa ditahan (lihat ToastLayer); ketuk di
 * luar toast menutupnya lebih cepat.
 */
export const toastDuration = (text: string, klasik = false) => {
  const factor = klasik ? 1.2 : 1;
  return Math.round(Math.min(5000, Math.max(2000, 800 + text.length * 40)) * factor);
};

interface ToastApi {
  /** Tampilkan pesan singkat yang hilang sendiri, mis. show('Perubahan disimpan'). */
  show: (text: string, tone?: ToastTone) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

/** Keadaan toast yang sedang tampil, dibaca lapisan penggambarnya (di halaman atau di dalam jendela Modal). */
interface ToastState {
  toast: { text: string; tone: ToastTone; id: number } | null;
  fade: Animated.Value;
  hide: () => void;
  /** Hentikan hitung mundur selama toast ditahan jari (dilepas = ditutup). */
  pause: () => void;
  /** Mulai pudar masuk toast `id`, sekali saja per toast (lapisan yang terpasang ulang tidak mengulanginya). */
  appear: (id: number) => void;
}
const ToastStateContext = createContext<ToastState | null>(null);

/*
 * Tumpukan jendela Modal yang sedang terbuka (lembar, dialog). Di Android jendela Modal menutupi semua isi halaman,
 * termasuk toast, jadi pesan "jangan pernah diam" dari dalam lembar tidak terlihat (temuan pemilik 11/11/2026, Log Q-200).
 * Karena itu toast digambar di lapisan teratas: di dalam Modal terakhir yang terbuka (`ToastHost`), atau di halaman bila
 * tidak ada Modal. Disimpan di luar React (store kecil + useSyncExternalStore) karena dibagi oleh komponen yang terpisah.
 */
let hosts: number[] = [];
let nextHostId = 1;
const hostListeners = new Set<() => void>();
const setHosts = (next: number[]) => {
  hosts = next;
  hostListeners.forEach((hostListener) => hostListener());
};
const subscribeHosts = (listener: () => void) => {
  hostListeners.add(listener);
  return () => hostListeners.delete(listener);
};
const topHost = () => hosts.at(-1) ?? 0;

/**
 * Toast / snackbar K-05d (spesifikasi C.5: notifikasi sukses singkat yang hilang sendiri, mis.
 * "✓ Perubahan disimpan"; brief §8: sukses dan gagal selalu terlihat). Satu toast sekaligus; toast baru
 * menggantikan yang lama. Ditutup lebih cepat dengan mengetuk di luar toast atau mengetuk toast (ditahan = tetap tampil).
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const { mode } = useAppTheme();
  const [toast, setToast] = useState<{ text: string; tone: ToastTone; id: number } | null>(null);
  const [fade] = useState(() => new Animated.Value(0));
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // Ada toast yang tampil: dibaca saat layar disentuh (ketuk di luar toast menutupnya), tanpa menggambar ulang halaman
  const visible = useRef(false);
  // Nomor toast yang sedang tampil: pudar keluar yang terhenti tetap menghapus toast ini, kecuali sudah diganti toast baru
  const currentId = useRef<number | null>(null);

  const hide = useCallback(() => {
    clearTimeout(timer.current);
    visible.current = false;
    const hidingId = currentId.current;
    // Toast dihapus setelah pudar, juga bila pudarnya terhenti, KECUALI sudah diganti toast baru (toast baru di tengah
    // pudar menghentikan animasi ini dan tidak boleh ikut terhapus). Pudar bisa terhenti saat lapisan toast pindah, mis.
    // ketukan di luar toast membuka lembar (toast pindah ke dalam lembar): dulu toast lalu tertinggal tampil selamanya
    // (temuan uji 19/11/2026, Log Q-301)
    Animated.timing(fade, { toValue: 0, duration: 150, useNativeDriver: false }).start(() => {
      if (currentId.current === hidingId) {
        currentId.current = null;
        setToast(null);
      }
    });
  }, [fade]);

  const show = useCallback(
    (text: string, tone: ToastTone = 'success') => {
      clearTimeout(timer.current);
      const id = Date.now();
      currentId.current = id;
      setToast({ text, tone, id });
      visible.current = true;
      // Pudar masuk dimulai oleh lapisan toast SETELAH kotaknya terpasang (lihat ToastLayer), bukan di sini
      fade.setValue(0);
      AccessibilityInfo.announceForAccessibility(text);
      timer.current = setTimeout(hide, toastDuration(text, mode === 'klasik'));
    },
    [fade, hide, mode],
  );
  const pause = useCallback(() => clearTimeout(timer.current), []);

  // Toast yang sudah mulai pudar masuk: lapisan yang terpasang ulang (mis. lembar dibuka saat toast tampil) tidak
  // mengulanginya, supaya tidak menabrak pudar keluar yang sedang berjalan
  const appeared = useRef<number | null>(null);
  const appear = useCallback(
    (id: number) => {
      if (appeared.current === id) return;
      appeared.current = id;
      Animated.timing(fade, { toValue: 1, duration: 150, useNativeDriver: false }).start();
    },
    [fade],
  );

  useEffect(() => () => clearTimeout(timer.current), []);
  const api = useMemo(() => ({ show }), [show]);
  const state = useMemo(() => ({ toast, fade, hide, pause, appear }), [toast, fade, hide, pause, appear]);
  const top = useSyncExternalStore(subscribeHosts, topHost);

  return (
    <ToastContext.Provider value={api}>
      <ToastStateContext.Provider value={state}>
        {/* Ketuk di mana saja di luar toast (pemilik 19/11/2026, Log Q-301): toast langsung ditutup, dan ketukannya tetap
            diteruskan ke tombol/daftar yang disentuh (`return false` = tidak merebut sentuhan). Toast digambar di luar
            pembungkus ini, jadi menyentuh toast tidak ikut menutupnya di sini */}
        <View
          style={styles.flex}
          onStartShouldSetResponderCapture={() => {
            if (visible.current) hide();
            return false;
          }}
        >
          {children}
        </View>
        {top === 0 && <ToastLayer />}
      </ToastStateContext.Provider>
    </ToastContext.Provider>
  );
}

/**
 * Taruh di dalam jendela Modal (lembar, dialog): selama Modal ini yang teratas, toast digambar di sini (di atas Modal)
 * dan di BAGIAN ATAS layar, supaya tidak menutupi tombol lembar di bawah.
 */
export function ToastHost() {
  const [id] = useState(() => nextHostId++);
  useEffect(() => {
    setHosts([...hosts, id]);
    return () => setHosts(hosts.filter((host) => host !== id));
  }, [id]);
  const top = useSyncExternalStore(subscribeHosts, topHost);
  return top === id ? <ToastLayer atTop /> : null;
}

/**
 * Gambar toast. Letak: di BAWAH layar kedua mode (Klasik sejak pemilik 19/11/2026, Log Q-301: dekat tombol yang baru
 * ditekan, tidak menutupi judul / Kembali); pembanding UAT Klasik `letakPesan: 'atas'` = di atas layar (keputusan lama
 * Log Q-200: mata user awam tertuju ke judul). Di dalam Modal selalu di atas (`atTop`).
 */
function ToastLayer({ atTop }: { atTop?: boolean }) {
  const { mode, t } = useAppTheme();
  const { choices } = useUat();
  const insets = useSafeAreaInsets();
  const state = useContext(ToastStateContext);
  const toast = state?.toast;
  const appear = state?.appear;
  /*
   * Pudar masuk dimulai setelah kotak toast terpasang. Sebelumnya dimulai saat show() (kotaknya belum ada) dengan
   * animasi native: di HP toast PERTAMA di satu halaman/lembar tetap tak terlihat (opacity 0), baru muncul di ketukan
   * kedua (temuan pemilik 11/11/2026, Log Q-202). Animasi JS (bukan native): pudar 150 ms, ringan, dan nilainya selalu
   * sama dengan yang digambar.
   */
  const toastId = toast?.id;
  useEffect(() => {
    if (toastId !== undefined) appear?.(toastId);
  }, [toastId, appear]);
  if (!state || !toast) return null;
  const look = TONE[toast.tone];
  const top = atTop || (mode === 'klasik' && choices.letakPesan === 'atas');
  return (
    <View
      pointerEvents="box-none"
      style={[styles.layer, top ? { top: insets.top + t.space.sm } : { bottom: insets.bottom + t.space.lg }, { paddingHorizontal: size.screenGutter }]}
    >
      <Animated.View style={[styles.wrap, { opacity: state.fade }]}>
        <Pressable
          accessibilityRole="alert"
          // Pesan yang sudah diakhiri titik tidak diberi titik lagi ("Belanja.. Ketuk" terbaca janggal)
          accessibilityLabel={`${toast.text.replace(/\.$/, '')}. Ketuk untuk menutup`}
          // Ditahan jari = tetap tampil (hitung mundur berhenti); dilepas = ditutup (pemilik 19/11/2026, Log Q-301).
          // onPressOut (bukan onPress): jari yang bergeser keluar toast tetap menutupnya, toast tidak tertinggal selamanya
          onPressIn={() => {
            pressFeedback(mode);
            state.pause();
          }}
          onPressOut={state.hide}
          style={[styles.toast, { borderRadius: t.radius.button, gap: t.space.sm, padding: t.space.md }]}
        >
          <Icon name={look.icon} size={24} color={look.color} />
          <AppText style={[styles.flex, { color: colors.inverseOnSurface }]}>{toast.text}</AppText>
        </Pressable>
      </Animated.View>
    </View>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast harus dipakai di dalam ToastProvider');
  return ctx;
}

const styles = StyleSheet.create({
  layer: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  wrap: { width: '100%', maxWidth: size.contentMax - 2 * size.screenGutter },
  toast: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.inverseSurface, elevation: 6 },
  flex: { flex: 1, minWidth: 0 },
});
