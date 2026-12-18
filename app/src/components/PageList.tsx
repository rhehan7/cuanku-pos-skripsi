import { useCallback, useEffect, useImperativeHandle, useRef, useState, type ComponentType, type Ref } from 'react';
import { FlatList, StyleSheet, View, type FlatListProps, type ViewStyle } from 'react-native';

import { useListWatch } from '@/build/ukur-daftar';

import { useAfterTransition } from './useAfterTransition';

/** Isi panggilan `onViewableItemsChanged` FlatList (tipe ViewToken tidak diekspor langsung oleh react-native 0.88). */
type ViewableChange<T> = Parameters<NonNullable<FlatListProps<T>['onViewableItemsChanged']>>[0];

/**
 * Baris baru disiapkan dalam kelompok kecil yang lebih sering (bawaan FlatList: 10 baris tiap 50 ms). Satu kelompok besar
 * dibuat sekaligus membuat layar tersendat ±300–380 ms saat daftar panjang digulir cepat (Kelola Produk 500 produk
 * berfoto: 83% frame patah, diukur di HP 01/12/2026, Log Q-439). Pemakai tetap bisa mengatur sendiri lewat props.
 */
const BATCH_SIZE = 4;
const BATCH_PERIOD_MS = 25;
/**
 * Baris yang disiapkan setelah animasi: ±3 layar di atas dan di bawah layar (bawaan FlatList 21 = 10 layar di atas dan
 * bawah). Dengan bawaan, Riwayat Transaksi (data setahun) mengisi cadangan itu ±700 baris sekaligus setelah gulir jauh:
 * thread tampilan Android membuat ±4.600 tampilan dalam 5 detik dan layar macet sampai 2 detik (jejak atrace di HP pemilik
 * 01/12/2026, Log Q-439). Lebih kecil = lebih sedikit tampilan yang dibuat, diatur, dan disimpan di memori; dokumentasi
 * React Native menganjurkan menurunkan `windowSize` untuk daftar panjang.
 */
const WINDOW_SIZE = 7;

/**
 * Baris dianggap "terlihat" hanya bila utuh di layar: pita yang mulai tergeser keluar di atas sudah tidak terlihat, jadi
 * pita mengambang langsung menggantikannya di tempat yang sama (tampak menempel tanpa lompatan).
 */
const FULLY_VISIBLE = { itemVisiblePercentThreshold: 100 };
/** Gaya isi daftar yang menentukan letak mendatar baris; pita mengambang memakai yang sama supaya sejajar dengan barisnya. */
const HORIZONTAL_KEYS = ['width', 'maxWidth', 'alignSelf', 'marginHorizontal', 'paddingHorizontal', 'paddingLeft', 'paddingRight', 'paddingStart', 'paddingEnd'] as const;

/**
 * Jarak antarbaris dari `gap` / `rowGap` di `contentContainerStyle` dijadikan pemisah baris (Log Q-445). FlatList menghitung
 * pemisah sebagai bagian barisnya, sedangkan `gap` membuat celah kosong DI LUAR baris. Pencari baris FlatList
 * (`elementsThatOverlapOffsets`) mencari baris yang memuat suatu posisi gulir; bila posisi tepi jendela jatuh tepat di celah,
 * tidak ada baris yang cocok dan FlatList menganggapnya baris 0, lalu menggambar SEMUA baris dari atas sekaligus (Catat
 * Transaksi Klasik: 127–300 kartu dalam satu frame, macet 250–940 ms; dicatat di HP pemilik 02/12/2026). Jarak tampilannya
 * sama persis: antarbaris = pemisah setinggi gap, kepala/kaki daftar = margin setinggi gap.
 */
const NO_GAP: ViewStyle = { gap: 0, rowGap: 0 };
const gapSeparators = new Map<number, ComponentType>();
/** Pemisah setinggi `height`, dibuat sekali per tinggi supaya tetap sama antar-render (FlatList menggambar ulang bila berganti). */
function gapSeparator(height: number): ComponentType {
  let separator = gapSeparators.get(height);
  if (!separator) {
    const style = { height };
    separator = function GapSeparator() {
      return <View style={style} />;
    };
    gapSeparators.set(height, separator);
  }
  return separator;
}

/** Tambah `extra` ke margin `side` gaya kepala/kaki daftar (margin pemakai tetap dihitung, tidak tertimpa). */
function withMargin(style: FlatListProps<unknown>['ListHeaderComponentStyle'], side: 'marginTop' | 'marginBottom', extra: number) {
  const flat = (StyleSheet.flatten(style) ?? {}) as ViewStyle;
  const own = typeof flat[side] === 'number' ? (flat[side] as number) : 0;
  return [style, { [side]: own + extra }];
}

function horizontalStyle(style: FlatListProps<unknown>['contentContainerStyle']): ViewStyle {
  const flat = (StyleSheet.flatten(style) ?? {}) as ViewStyle;
  const out: Record<string, unknown> = {};
  // `padding` (semua sisi) juga menggeser baris ke dalam; diambil bagian mendatarnya saja
  if (flat.padding != null) out.paddingHorizontal = flat.padding;
  for (const key of HORIZONTAL_KEYS) if (flat[key] != null) out[key] = flat[key];
  return out as ViewStyle;
}

/**
 * Daftar halaman (FlatList) yang tidak membebani animasi masuk halaman (Log Q-438, Q-439). Selama animasi hanya baris yang
 * terlihat yang digambar (`windowSize` 1); setelah animasi selesai, baris di depan/belakang layar disiapkan seperti biasa
 * (`windowSize` dari pemakai, bawaan di sini 7) supaya menggulir tetap mulus.
 *
 * Alasan: FlatList langsung menyiapkan kelompok baris berikutnya setelah baris pertama tergambar. Dengan data banyak
 * (data uji toko ramai setahun) itu terjadi di tengah animasi masuk, sehingga animasinya macet ±100–130 ms dan frame
 * hilang (diukur di HP pemilik 01/12/2026). Props dan ref sama persis dengan FlatList.
 *
 * `stickyHeaderIndices` (pita tanggal yang menempel di atas) TIDAK diteruskan ke FlatList, tetapi digambar sendiri sebagai
 * satu pita mengambang di atas daftar (Log Q-439). Alasan: di arsitektur baru React Native (Fabric) Android, setiap pita
 * tempel bawaan memperbarui letaknya lewat JS setiap ±15 ms selama digulir (`ScrollViewStickyHeader`). Saat Riwayat
 * Transaksi data setahun digulir jauh, antrean pembaruan itu lebih cepat daripada yang sanggup dikerjakan thread tampilan:
 * memori native naik sampai ±940 MB lalu "aplikasi tidak merespons" (ANR, jejak tumpukan di HP pemilik 01/12/2026).
 * Pita mengambang hanya digambar ulang saat hari di baris teratas berganti. Bedanya dengan bawaan: pita hari berikutnya
 * tidak mendorong pita lama ke atas, tetapi langsung menggantikannya. Pita tempel juga tidak pernah dipakai bersama
 * `onViewableItemsChanged` milik pemakai (tidak ada yang memakainya); bila kelak perlu, gabungkan di sini.
 */
export function PageList<T>({
  ref,
  windowSize,
  stickyHeaderIndices,
  maxToRenderPerBatch = BATCH_SIZE,
  updateCellsBatchingPeriod = BATCH_PERIOD_MS,
  style,
  ...props
}: FlatListProps<T> & { ref?: Ref<FlatList<T>> }) {
  const isAfterTransition = useAfterTransition();
  // FlatList dipegang PageList sendiri lalu diteruskan ke ref pemakai (scrollToOffset dll. tetap jalan); build pengukur
  // membacanya untuk mencatat rentang baris yang digambar ke log HP (Log Q-445)
  const listRef = useRef<FlatList<T>>(null);
  // Tanpa daftar ketergantungan: FlatList bisa dibuat ulang (daftar berpita berganti pembungkus), ref pemakai selalu yang terbaru
  useImperativeHandle(ref, () => listRef.current as FlatList<T>);
  useListWatch(listRef);
  const hasSticky = !!stickyHeaderIndices?.length;
  // Indeks pita dalam `data` (indeks tempel FlatList ikut menghitung ListHeaderComponent sebagai anak pertama)
  const headerOffset = props.ListHeaderComponent ? 1 : 0;
  const bandIndexes = useRef<readonly number[]>([]);
  useEffect(() => {
    bandIndexes.current = (stickyHeaderIndices ?? []).map((i) => i - headerOffset);
  }, [stickyHeaderIndices, headerOffset]);
  // Pita yang sedang mengambang (indeks dalam data), null = tidak ada (pita aslinya masih utuh terlihat / daftar di atas)
  const [floatingIndex, setFloatingIndex] = useState<number | null>(null);
  // Harus tetap sama selama daftar ada (aturan FlatList): membaca indeks pita terbaru lewat ref
  const onViewableItemsChanged = useCallback(({ viewableItems }: ViewableChange<T>) => {
    const first = viewableItems.reduce<number | null>((min, token) => (token.index != null && (min == null || token.index < min) ? token.index : min), null);
    let band: number | null = null;
    // Pita terdekat di atas baris teratas yang utuh terlihat. Bila baris teratas itu sendiri pita (pita hari berikutnya sudah
    // sampai di atas), tidak ada pita mengambang: pita aslinya yang tampil dan sisa baris hari sebelumnya keluar di atasnya.
    // Tanpa ini pita hari sebelumnya bertumpuk di atas pita hari berikutnya (temuan Pesanan di HP, 01/12/2026)
    if (first != null && !bandIndexes.current.includes(first)) {
      for (const index of bandIndexes.current) if (index < first && (band == null || index > band)) band = index;
    }
    setFloatingIndex(band);
  }, []);

  const contentFlat = (StyleSheet.flatten(props.contentContainerStyle) ?? {}) as ViewStyle;
  const rawGap = contentFlat.rowGap ?? contentFlat.gap;
  const rowGap = typeof rawGap === 'number' ? rawGap : 0;
  const list = (
    <FlatList<T>
      ref={listRef}
      {...props}
      {...(rowGap > 0 && {
        contentContainerStyle: [props.contentContainerStyle, NO_GAP],
        ItemSeparatorComponent: props.ItemSeparatorComponent ?? gapSeparator(rowGap),
        ListHeaderComponentStyle: props.ListHeaderComponent ? withMargin(props.ListHeaderComponentStyle, 'marginBottom', rowGap) : props.ListHeaderComponentStyle,
        ListFooterComponentStyle: props.ListFooterComponent ? withMargin(props.ListFooterComponentStyle, 'marginTop', rowGap) : props.ListFooterComponentStyle,
      })}
      style={hasSticky ? styles.fill : style}
      maxToRenderPerBatch={maxToRenderPerBatch}
      updateCellsBatchingPeriod={updateCellsBatchingPeriod}
      windowSize={isAfterTransition ? (windowSize ?? WINDOW_SIZE) : 1}
      viewabilityConfig={hasSticky ? FULLY_VISIBLE : props.viewabilityConfig}
      onViewableItemsChanged={hasSticky ? onViewableItemsChanged : props.onViewableItemsChanged}
    />
  );
  if (!hasSticky) return list;
  const data = props.data as ArrayLike<T> | null | undefined;
  const band = floatingIndex != null && data && floatingIndex < data.length ? data[floatingIndex] : null;
  return (
    <View style={[styles.fill, style]}>
      {list}
      {/* Pita mengambang baru tampil setelah animasi masuk selesai (pita tempel di tengah animasi membuat frame hilang) */}
      {isAfterTransition && band != null && props.renderItem && (
        <View pointerEvents="box-none" style={[styles.floating, horizontalStyle(props.contentContainerStyle)]}>
          {props.renderItem({ item: band, index: floatingIndex as number, separators: NO_SEPARATORS })}
        </View>
      )}
    </View>
  );
}

const NO_SEPARATORS = { highlight: () => {}, unhighlight: () => {}, updateProps: () => {} };

const styles = StyleSheet.create({
  fill: { flex: 1 },
  floating: { position: 'absolute', top: 0, left: 0, right: 0 },
});
