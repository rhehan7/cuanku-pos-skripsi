import { useNavigation } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Animated, BackHandler, Keyboard, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context';

import { convertEntry, emptyEntry, entryToCount, entryToGram, type JumlahEntry, type JumlahUnit } from '@/domain/jumlah';
import type { ProductUnit } from '@/domain/produk';
import { useAppTheme } from '@/theme/ThemeContext';
import { pressFeedback } from './feedback';
import { KeypadCloseContext } from './keypadClose';
import { KeypadJumlah } from './KeypadJumlah';
import { KeypadKode } from './KeypadKode';
import { KeypadPersen } from './KeypadPersen';
import { KeypadRupiah } from './KeypadRupiah';
import { FloatingTip, useFloatArea } from './FloatingTip';
import { SHORT_SCREEN, type DoneAction, type SideKey } from './KeypadPanel';
import { KeypadTipContext, type KeypadTip } from './KeypadTip';
import { contentStyle } from './layout';
import { PageHintsProvider } from './PageHints';
import { useScrollFocusedIntoView } from './useScrollFocusedIntoView';

/**
 * Jenis kolom: jumlah (pcs/kg/gram, Keypad Jumlah), uang (Keypad Rupiah, K-04), persen (MDR QRIS, U-02), atau kode angka
 * apa adanya (Barcode, Keypad Kode, Log Q-532).
 */
export type AmountUnit = JumlahUnit | 'rupiah' | 'persen' | 'kode';

/** Isi kolom jumlah/uang: teks yang diketik + satuan yang dipilih. */
export interface Amount {
  entry: JumlahEntry;
  unit: AmountUnit;
}

/**
 * Isian kolom jumlah → angka tersimpan: pcs untuk produk pcs, gram untuk produk kg (kolomnya bisa dalam kg atau gram).
 * Kosong = 0; halaman yang membedakan "belum diisi" memeriksa `entry.text === ''` lebih dulu.
 */
export function amountToQty(productUnit: ProductUnit, amount: Amount): number {
  return productUnit === 'kg' ? entryToGram(amount.entry.text, amount.unit === 'gram' ? 'gram' : 'kg') : entryToCount(amount.entry.text);
}

/**
 * Pola form dengan Keypad Jumlah (Fitur 1 §1.4, C.1): keypad tersembunyi, naik dari bawah saat kolom
 * jumlah ditekan, turun lewat [Selesai] atau tombol kembali HP; halaman bergeser supaya kolom aktif
 * (dan tooltip di atasnya) tidak tertutup keypad. Dipakai semua layar form, termasuk layar pratinjau.
 *
 * Pemakaian: bungkus isi dengan <KeypadFormScroll form={form}>, beri setiap kolom
 * `<View ref={form.fieldRef(id)}><JumlahField {...form.fieldProps(id)} label=… /></View>`.
 */
export function useKeypadForm<Id extends string>(
  initial: Record<Id, Amount>,
  onActiveChange?: (open: boolean) => void,
  options?: {
    /** Kolom yang langsung aktif (keypad terbuka) saat halaman dibuka, mis. Jumlah di Isi Jumlah T-03 (Log Q-85). */
    initialActive?: Id;
    /** Tooltip satuan selalu mengambang, di layar setinggi apa pun (Isi Jumlah). Bawaan: hanya di layar kecil. */
    floatTip?: boolean;
    /** Kolom tombol samping Keypad Rupiah per kolom isian (mis. tombol cepat Uang Diterima, Log Q-135); undefined = tanpa. */
    rupiahSide?: (id: Id) => SideKey[] | undefined;
    /**
     * Kolom aktif (beserta baris di atasnya dalam wadah `fieldRef`, mis. Total di Pembayaran) selalu ditempatkan di atas
     * area terlihat, 16 dp di bawah header, walau sudah terlihat. Keterangan di bawah kolom yang muncul belakangan lalu
     * hanya mendorong isi di bawahnya; baris atas tetap diam (pemilik 08/11/2026, Log Q-141).
     */
    alignTop?: boolean;
    /** Label tombol penutup keypad; bawaan "⌄ Tutup" (Log Q-321), mis. "✓ Selesai" untuk MDR QRIS yang tersimpan saat ditutup. */
    closeLabel?: DoneAction;
  },
) {
  const { t } = useAppTheme();
  const [amounts, setAmounts] = useState(initial);
  const [active, setActive] = useState<Id | null>(options?.initialActive ?? null);
  const [keypadHeight, setKeypadHeight] = useState(0);
  // Keypad baru digambar saat pertama kali dibuka, lalu tetap terpasang (Log Q-363): halaman formulir tidak perlu menggambar
  // ±46 elemen keypad yang belum tentu dipakai, jadi lebih cepat dibuka. Tetap terpasang sesudahnya supaya animasi turun
  // saat ditutup dan pembukaan berikutnya secepat dulu (hanya pembukaan pertama yang ikut menggambar keypad)
  const [hasKeypad, setHasKeypad] = useState(!!options?.initialActive);
  // Tinggi area gulir (alignTop: ruang bawah minimal setinggi ini)
  const [scrollHeight, setScrollHeight] = useState(0);
  const [tip, setTip] = useState<KeypadTip | null>(null);
  const [scrollTick, setScrollTick] = useState(0);
  // Keypad yang sudah terbuka sejak awal tidak dianimasikan naik
  const [slide] = useState(() => new Animated.Value(options?.initialActive ? 1 : 0));

  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const fieldRefs = useRef<Partial<Record<Id, ComponentRef<typeof View> | null>>>({});
  const scrollY = useRef(0);

  useEffect(() => {
    Animated.timing(slide, { toValue: active ? 1 : 0, duration: 180, useNativeDriver: true }).start();
    onActiveChange?.(active !== null);
  }, [active, slide, onActiveChange]);

  /*
   * Pindah ke halaman lain (mis. [Atur harga paket]) menutup keypad, supaya saat kembali form tampil tanpa keypad
   * yang masih terbuka dari tadi (aturan tumpukan halaman: dialog/sheet/keypad tertutup). Cukup satu pendengar "blur",
   * bukan useFocusEffect: pengukuran 02/11/2026 menunjukkan useFocusEffect membuat halaman ber-keypad ±30% lebih lambat dibuka.
   */
  const navigation = useNavigation();
  useEffect(() => navigation.addListener('blur', () => setActive(null)), [navigation]);

  // Tombol kembali HP menutup keypad dulu, seperti keyboard bawaan
  useEffect(() => {
    if (!active) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setActive(null);
      return true;
    });
    return () => sub.remove();
  }, [active]);

  /*
   * Keyboard HP dan keypad tidak boleh terbuka bersamaan (bug HP pemilik 31/10/2026: keduanya tampil bertumpuk dan
   * mengetik di kolom teks menggulir layar ke kolom angka). Selama keypad terbuka: begitu keyboard HP muncul (kolom teks
   * seperti Nama Produk diketuk), keypad ditutup. Di web (pratinjau) tidak ada kejadian keyboard, jadi yang dipantau
   * adalah kolom teks yang mendapat fokus. Arah sebaliknya ada di `open`: membuka keypad menutup keyboard dulu.
   */
  useEffect(() => {
    if (!active) return;
    const shown = Keyboard.addListener('keyboardDidShow', () => setActive(null));
    if (Platform.OS !== 'web') return () => shown.remove();
    const onFocus = (event: FocusEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) setActive(null);
    };
    document.addEventListener('focusin', onFocus);
    return () => {
      shown.remove();
      document.removeEventListener('focusin', onFocus);
    };
  }, [active]);

  // Kolom teks yang sedang diketik digulir ke atas keyboard HP dan ke atas bagian bawah tetap formulir (Log Q-459, Q-462)
  useScrollFocusedIntoView(scrollRef, scrollY, t.space.md);

  // Wadah isi + bagian bawah tetap + keypad (KeypadFormScroll); juga wadah tooltip mengambang
  const floatArea = useFloatArea();

  // Posisi diukur di layar (measureInWindow) + posisi scroll sekarang; measureLayout terhadap wadah
  // tidak bisa diandalkan (di web mengukur dari induk langsung)
  const scrollToField = (id: Id) => {
    const field = fieldRefs.current[id];
    const scroll = scrollRef.current;
    const area = floatArea.areaProps.ref.current;
    if (!field || !scroll || !area) return;
    field.measureInWindow((_fx: number, fieldY: number, _fw: number, fieldH: number) => {
      scroll.measureInWindow((_sx: number, scrollTop: number) => {
        area.measureInWindow((_ax: number, areaY: number, _aw: number, areaH: number) => {
          // Ruang yang masih terlihat di atas keypad. Keypad menempel di dasar wadah, jadi ikut menutupi bagian bawah tetap
          // (mis. [Simpan Transaksi] Pembayaran); dihitung dari dasar wadah, bukan dasar area gulir. Dulu dari dasar area
          // gulir: ruang dianggap ±80 dp lebih pendek, sehingga keterangan di bawah kolom yang muncul menggulir halaman dan
          // Total terdorong mepet header (pemilik 08/11/2026, Log Q-141).
          const visible = areaY + areaH - keypadHeight - t.space.sm - scrollTop;
          const top = scrollY.current + fieldY - scrollTop;
          const gap = options?.alignTop ? t.space.md : t.space.sm;
          const fits = fieldH + gap <= visible;
          if (options?.alignTop && fits) {
            // Sudah di tempatnya → tidak digulir lagi (baris atas diam saat keterangan muncul)
            if (Math.abs(fieldY - scrollTop - gap) < 1) return;
          } else if (fieldY >= scrollTop && fieldY + fieldH <= scrollTop + visible) {
            // Kolom (beserta tooltip di atasnya) sudah terlihat utuh di atas keypad → tidak digulir, supaya isi di atasnya
            // (mis. harga dan stok di Isi Jumlah T-03) tidak ikut tersembunyi
            return;
          }
          // Normal: label (dan tooltip) di atas area terlihat. Layar pendek: bila tidak muat semua,
          // utamakan kolomnya (bagian bawah) tetap terlihat; bagian atas tooltip boleh terpotong.
          const targetY = fits ? top - gap : top + fieldH - visible;
          scroll.scrollTo({ y: Math.max(0, targetY), animated: true });
        });
      });
    });
  };

  // Kolom aktif terbaru, untuk pemeriksaan ulang yang berjalan setelah jeda (diperbarui setelah render)
  const activeRef = useRef(active);
  useEffect(() => {
    activeRef.current = active;
  });
  const open = (id: Id) => {
    // Keyboard HP ditutup dulu (kolom teks kehilangan fokus), supaya hanya keypad yang tampil
    Keyboard.dismiss();
    setHasKeypad(true);
    setActive(id);
    // Timer, bukan requestAnimationFrame: tetap jalan walau layar belum sempat digambar ulang
    setTimeout(() => scrollToField(id), 60);
    // Pemeriksaan ulang setelah keypad selesai naik dan guliran pertama berhenti (pemilik 04/11/2026, layar kecil): isi
    // halaman bisa bergeser selama itu (mis. baris lain disembunyikan, keterangan hilang), sehingga label/kolom terdorong
    // ke bawah header. Bila kolom sudah terlihat utuh, scrollToField tidak menggulir apa pun.
    setTimeout(() => {
      if (activeRef.current === id) scrollToField(id);
    }, 450);
  };
  // Tetap (useCallback): dibagikan ke semua tombol/pilihan di form lewat KeypadCloseContext tanpa membuatnya digambar ulang
  const close = useCallback(() => setActive(null), []);

  // Tooltip satuan mengambang (FloatingTip) di layar kecil, atau di semua layar bila `floatTip`; aturan pasti dari tinggi
  // layar, bukan hitungan "muat atau tidak" (Q-19). Layar normal: kolom menggambar tooltip di atas labelnya sendiri.
  const screenHeight = useWindowDimensions().height;
  const float = !!options?.floatTip || screenHeight < SHORT_SCREEN;
  const tipSpace = useMemo(() => ({ setTip, float, scrollTick }), [float, scrollTick]);

  const setEntry = (id: Id, entry: JumlahEntry) => setAmounts((a) => ({ ...a, [id]: { ...a[id], entry } }));
  const changeUnit = (id: Id, to: 'kg' | 'gram') =>
    setAmounts((a) => {
      const cur = a[id];
      if (cur.unit !== 'kg' && cur.unit !== 'gram') return a;
      if (cur.unit === to) return a;
      return { ...a, [id]: { unit: to, entry: convertEntry(cur.entry, cur.unit, to) } };
    });

  /** Props untuk JumlahField kolom `id` (kolom jumlah; kolom uang memakai `rupiahProps`). */
  const fieldProps = (id: Id) => {
    const unit = amounts[id].unit as JumlahUnit;
    return {
      entry: amounts[id].entry,
      unit,
      active: active === id,
      onPress: () => open(id),
      onUnitChange: unit === 'pcs' ? undefined : (to: 'kg' | 'gram') => changeUnit(id, to),
      // Pembanding UAT ✕ di kolom (Log Q-286 D)
      onClear: () => setEntry(id, emptyEntry),
    };
  };
  /** Props untuk RupiahField kolom `id` (K-04), juga kolom persen (`kind="persen"`). */
  const rupiahProps = (id: Id) => ({
    entry: amounts[id].entry,
    active: active === id,
    onPress: () => open(id),
    onClear: () => setEntry(id, emptyEntry),
  });
  const fieldRef = (id: Id) => (ref: ComponentRef<typeof View> | null) => {
    fieldRefs.current[id] = ref;
  };

  const current = active ? amounts[active] : null;

  const scrollProps = {
    ref: scrollRef,
    keyboardShouldPersistTaps: 'handled' as const,
    scrollEventThrottle: 16,
    // Tinggi area gulir juga bisa berubah saat keypad terbuka (mis. baris pilihan mode di layar pratinjau disembunyikan)
    onLayout: (event: { nativeEvent: { layout: { height: number } } }) => {
      setScrollHeight(event.nativeEvent.layout.height);
      if (active) setTimeout(() => scrollToField(active), 60);
    },
    onScroll: (event: { nativeEvent: { contentOffset: { y: number } } }) => {
      scrollY.current = event.nativeEvent.contentOffset.y;
      // Tooltip mengambang ikut bergeser: kolom mengukur ulang posisi tombol satuan
      if (tip) setScrollTick((current) => current + 1);
    },
    // Isi halaman berubah tinggi selama keypad terbuka (ruang untuk keypad dipasang, tooltip muncul/hilang, pesan
    // muncul): geser lagi supaya kolom aktif tetap terlihat
    onContentSizeChange: () => {
      if (active) scrollToField(active);
    },
    // flexGrow: isi yang pendek tetap memenuhi tinggi layar (lihat bottomSpace)
    contentContainerStyle: [contentStyle, styles.grow],
  };

  const keypad = hasKeypad && (
    <Animated.View
      pointerEvents={active ? 'auto' : 'none'}
      onLayout={(event) => setKeypadHeight(event.nativeEvent.layout.height)}
      style={[
        styles.dock,
        {
          opacity: slide,
          transform: [{ translateY: slide.interpolate({ inputRange: [0, 1], outputRange: [keypadHeight || 400, 0] }) }],
        },
      ]}
    >
      {/* Keypad mengikuti jenis kolom aktif: uang → Keypad Rupiah, kode → Keypad Kode, jumlah → Keypad Jumlah */}
      {current?.unit === 'rupiah' ? (
        <KeypadRupiah entry={current.entry} onChange={(value) => active && setEntry(active, value)} onDone={close} closeLabel={options?.closeLabel} side={active ? options?.rupiahSide?.(active) : undefined} />
      ) : current?.unit === 'kode' ? (
        <KeypadKode entry={current.entry} onChange={(value) => active && setEntry(active, value)} onDone={close} closeLabel={options?.closeLabel} />
      ) : current?.unit === 'persen' ? (
        <KeypadPersen entry={current.entry} onChange={(value) => active && setEntry(active, value)} onDone={close} closeLabel={options?.closeLabel} />
      ) : (
        <KeypadJumlah
          entry={current?.entry ?? emptyEntry}
          unit={current?.unit ?? 'kg'}
          onChange={(value) => active && setEntry(active, value)}
          onDone={close}
          closeLabel={options?.closeLabel}
        />
      )}
    </Animated.View>
  );

  /*
   * Ruang kosong di bawah isi (setinggi keypad saat terbuka) dipasang di DALAM area ketuk KeypadFormScroll, bukan sebagai
   * jarak wadah gulir: mengetuk ruang kosong tepat di atas keypad ikut menutup keypad (bug pemilik 08/11/2026, Log Q-136).
   */
  // alignTop: ruang setinggi area gulir, supaya kolom paling bawah pun bisa digulir sampai ke atas. Bila kurang, guliran
  // tertahan di ujung lalu "menyusul" beberapa dp saat keterangan muncul menambah tinggi isi (Klasik 360×800, Log Q-141).
  const bottomSpace = active ? Math.max(keypadHeight + 24, options?.alignTop ? scrollHeight : 0) : 48;

  return { amounts, setAmounts, active, open, close, fieldProps, rupiahProps, fieldRef, scrollProps, bottomSpace, keypad, tipSpace, tip, floatArea };
}

/** Bagian form yang dibutuhkan KeypadFormScroll (tidak bergantung pada jenis id kolom). */
export type KeypadFormApi = Pick<ReturnType<typeof useKeypadForm<string>>, 'scrollProps' | 'bottomSpace' | 'close' | 'active' | 'keypad' | 'tipSpace' | 'tip' | 'floatArea'>;

/**
 * ScrollView + keypad menempel di bawah. Menekan area di luar kolom jumlah menutup keypad (gelembung tooltip tidak).
 * Sekaligus satu "kunjungan halaman" untuk petunjuk (PageHintsProvider) dan wadah tooltip mengambang.
 */
/**
 * `hasBottomBarBelow`: halaman menaruh bilah tombolnya sendiri di BAWAH wadah ini (Isi Jumlah di layar biasa), dan bilah itu
 * yang menanggung tinggi bilah navigasi HP. Keypad dan isi wadah lalu tidak menambahkannya lagi: dulu terhitung dua kali,
 * keypad ±48 dp lebih tinggi dengan ruang kosong di bawah [Kosongkan] [Tutup] [Hapus], sehingga kolom Jumlah dan judulnya
 * terdorong ke balik header (uji 05/12/2026, 360×640 Modern dengan pesan stok kurang 3 baris, Log Q-489).
 */
export function KeypadFormScroll({ form, children, footer, hasBottomBarBelow }: { form: KeypadFormApi; children: ReactNode; footer?: ReactNode; hasBottomBarBelow?: boolean }) {
  const { mode } = useAppTheme();
  const insets = useSafeAreaInsets();
  const noBottomInset = useMemo(() => ({ ...insets, bottom: 0 }), [insets]);
  return (
    <PageHintsProvider>
    <KeypadTipContext.Provider value={form.tipSpace}>
    {/* Tombol, pilihan, dan kolom pilihan di form ini menutup keypad saat ditekan (keypadClose.ts) */}
    <KeypadCloseContext.Provider value={form.close}>
    <View style={styles.area} {...form.floatArea.areaProps}>
      <ScrollView {...form.scrollProps}>
        <Pressable
          accessible={false}
          onPress={() => {
            if (form.active) pressFeedback(mode);
            form.close();
            // Mengetuk di luar kolom juga menutup keyboard bawaan dan melepas fokus kolom teks, supaya isinya tersimpan
            // (onBlur, misalnya Nama toko di Pengaturan Toko; pemilik 01/12/2026, Log Q-435). Tanpa ini ketukan dianggap
            // sudah "ditangani" Pressable ini, sehingga ScrollView tidak menutup keyboard dan kolom tetap aktif.
            // Hanya di HP: di web ketukan PADA kolom teks ikut sampai ke Pressable ini, sehingga kolom langsung kehilangan
            // fokus dan ketikan tidak masuk (uji menyeluruh 03/12/2026, Log Q-456); browser sendiri sudah melepas fokus
            // saat yang diketuk di luar kolom
            if (Platform.OS !== 'web') Keyboard.dismiss();
          }}
          // Tanpa bilah bawah dan keypad tertutup, isi berakhir di dasar layar: tambah tinggi bilah navigasi HP (Log Q-383)
          style={[styles.grow, { paddingBottom: form.bottomSpace + (footer || form.active || hasBottomBarBelow ? 0 : insets.bottom) }]}
        >
          {children}
        </Pressable>
      </ScrollView>
      {/* Bagian bawah tetap (tidak ikut digulir) yang tertutup keypad selama keypad terbuka, mis. [Simpan Transaksi]
          Pembayaran versi B (Log Q-126). Tidak digambar sama sekali selama keypad terbuka: tombol utama Modern berbayangan
          (elevation), dan di Android tombol berbayangan digambar DI ATAS keypad yang tanpa bayangan, sehingga
          [Tambah ke Keranjang] menutupi [Kosongkan] [Tutup] [Hapus] (uji HP 05/12/2026, Log Q-493). Juga supaya pembaca layar
          tidak menjangkau tombol di balik keypad */}
      {form.active ? null : footer}
      {hasBottomBarBelow ? <SafeAreaInsetsContext.Provider value={noBottomInset}>{form.keypad}</SafeAreaInsetsContext.Provider> : form.keypad}
      <FloatingTip tip={form.tip} area={form.floatArea.area} />
    </View>
    </KeypadCloseContext.Provider>
    </KeypadTipContext.Provider>
    </PageHintsProvider>
  );
}

const styles = StyleSheet.create({
  // Memotong tooltip mengambang yang tergulir keluar dari area isi (tidak menimpa header)
  area: { flex: 1, overflow: 'hidden' },
  grow: { flexGrow: 1 },
  dock: { position: 'absolute', left: 0, right: 0, bottom: 0 },
});
