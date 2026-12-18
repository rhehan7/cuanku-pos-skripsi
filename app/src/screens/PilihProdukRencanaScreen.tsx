import { router } from 'expo-router';
import { memo, useCallback, useDeferredValue, useMemo, useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PageList } from '@/components/PageList';
import { AppHeader } from '@/components/AppHeader';
import { AppText } from '@/components/AppText';
import { LIST_PRESS_DELAY, pressFeedback } from '@/components/feedback';
import { Icon } from '@/components/Icon';
import { contentStyle } from '@/components/layout';
import { noBreak } from '@/components/noBreak';
import { PressOverlay } from '@/components/PressOverlay';
import { lookOf } from '@/components/productLook';
import { SearchField } from '@/components/SearchField';
import { StatusBadge, type BadgeKind } from '@/components/StatusBadge';
import { useToast } from '@/components/Toast';
import { useFocusData } from '@/components/useFocusData';
import { shoppingPlaceMap } from '@/db/belanja';
import { listProducts } from '@/db/produk';
import { formatStock, searchProductsOrCategory, sortByName, stockStatus, type Product } from '@/domain/produk';
import { planBlock } from '@/domain/rencana-belanja';
import { raised } from '@/theme/raised';
import { useAppTheme } from '@/theme/ThemeContext';
import { colors, size } from '@/theme/tokens';

/** Satu produk di daftar: data produk + tanda tempatnya di alur belanja. */
interface Choice {
  product: Product;
  /** Badge kanan: Menipis / Habis, atau tempatnya di alur belanja (Sudah ada di Rencana / Sedang dibelanjakan / …). */
  badge: BadgeKind | null;
  /** Sudah ada di Rencana: tidak bisa dipilih lagi (anti-duplikasi §4.1); ditekan → alasannya. */
  blockedReason: string | null;
}

// Daftar dibaca saat halaman dibuat dan setiap kali tampil lagi (setelah [Simpan] di halaman isian, produk itu langsung
// bertanda "Sudah ada di Rencana")
function loadChoices(): Choice[] {
  const places = shoppingPlaceMap();
  return sortByName(listProducts()).map((product) => {
    const place = places[product.id] ?? [];
    const block = planBlock(place);
    const status = stockStatus(product);
    return {
      product,
      // Tempat di alur belanja lebih penting dari Menipis/Habis (produk itu memang sedang diurus)
      badge: block?.badge ?? (status === 'available' ? null : status),
      // Hanya "sudah di Rencana" yang dicegah; yang sedang dibelanjakan / belum masuk stok boleh dipilih dan ditanya dulu
      // saat disimpan (pemilik 19/11/2026, Log Q-312 B)
      blockedReason: place.includes('rencana') ? (block?.reason ?? null) : null,
    };
  });
}

/**
 * R-02a Pilih produk untuk Rencana Belanja (pemilik 20/11/2026, Log Q-328): langkah pertama [+ Tambah] di tab Rencana,
 * polanya sama dengan Catat Transaksi → Isi Jumlah. Daftar kartu ringkas semua produk (foto/ikon, nama, stok & minimum,
 * badge), urut nama, cari bila produk lebih dari 8. Tekan kartu → R-02 dengan produk terkunci; setelah [Simpan] kembali ke
 * sini, jadi beberapa produk bisa ditambahkan berturut-turut. Versi lama (kolom Produk + lembar Pilih produk di R-02) tetap
 * ada sebagai pembanding UAT (Pembanding UAT R-02).
 */
export default function PilihProdukRencanaScreen() {
  const { t } = useAppTheme();
  const toast = useToast();
  const [choices] = useFocusData(loadChoices);
  const [query, setQuery] = useState('');
  // Ketikan langsung tampil; kartu disaring sesudahnya dan boleh disela ketikan berikutnya (useDeferredValue, Log Q-439)
  const trimmedQuery = useDeferredValue(query).trim();
  // Aturan cari sama dengan Kelola Produk & Stok (Log Q-444): setiap kata cocok dengan nama atau kategori, atau barcode
  const shown = useMemo(() => {
    if (!trimmedQuery) return choices;
    const found = new Set(searchProductsOrCategory(choices.map((choice) => choice.product), trimmedQuery));
    return choices.filter((choice) => found.has(choice.product));
  }, [choices, trimmedQuery]);

  // Tetap sama antar-render (useCallback): kartu yang tidak berubah tidak digambar ulang saat disaring (memo)
  const choose = useCallback(
    (choice: Choice) => {
      if (choice.blockedReason) {
        toast.show(noBreak(`${choice.product.name}: ${choice.blockedReason.charAt(0).toLowerCase()}${choice.blockedReason.slice(1)}`), 'info');
        return;
      }
      router.navigate({ pathname: '/r02', params: { produk: choice.product.id } });
    },
    [toast],
  );

  const empty = trimmedQuery ? `Tidak ada produk bernama “${trimmedQuery}”.` : 'Belum ada produk. Tambahkan dulu di Kelola Produk & Stok.';

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: t.screenBackground }]} edges={['left', 'right', 'bottom']}>
      <AppHeader title="Tambah ke Rencana Belanja" onBack={() => router.back()} />
      <PageList<Choice>
        style={styles.flex}
        data={shown}
        keyExtractor={(choice) => choice.product.id}
        // Hanya sebanyak kartu yang muat di layar HP (aturan "Efisien"; kartu ringkas ±80 dp)
        initialNumToRender={8}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[contentStyle, { paddingHorizontal: size.screenGutter, paddingTop: t.space.md, paddingBottom: 48, gap: t.space.sm }]}
        ListHeaderComponent={
          // Kolom cari dan keterangan di bawahnya rapat (4 dp, pemilik 06/12/2026, Log Q-495)
          <View style={{ gap: t.space.xs, marginBottom: t.space.xs }}>
            {choices.length > 8 && <SearchField value={query} onChangeText={setQuery} placeholder="Cari nama produk" accessibilityLabel="Cari nama produk" />}
            <AppText variant="caption">Pilih produk yang ingin dibeli.</AppText>
          </View>
        }
        ListEmptyComponent={<AppText color="onSurfaceVariant">{empty}</AppText>}
        renderItem={({ item }) => <ChoiceCard choice={item} onChoose={choose} />}
      />
    </SafeAreaView>
  );
}

/** Badge yang dibacakan pembaca layar (yang sudah di Rencana dibacakan lewat alasannya). */
const BADGE_SPOKEN: Partial<Record<BadgeKind, string>> = {
  low: 'Menipis',
  out: 'Habis',
  shopping: 'Sedang dibelanjakan',
  boughtPending: 'Sudah dibeli, belum masuk stok',
};

/**
 * Kartu ringkas: foto/ikon 48, nama, "Stok 4 kg · Min 5 kg", badge. Klasik timbul (bisa ditekan, aturan B.4); yang sudah di
 * Rencana rata dan redup (tidak bisa dipilih, ditekan → alasannya).
 */
const ChoiceCard = memo(function ChoiceCard({ choice, onChoose }: { choice: Choice; onChoose: (choice: Choice) => void }) {
  const { mode, t } = useAppTheme();
  const klasik = mode === 'klasik';
  const { product, badge, blockedReason } = choice;
  const look = lookOf(product.category);
  const stock = `Stok ${formatStock(product)} · Min ${formatStock({ unit: product.unit, stock: product.minStock })}`;
  const blocked = !!blockedReason;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${product.name}, ${stock.replace('·', ',')}${blockedReason ? `. ${blockedReason}` : badge ? `, ${BADGE_SPOKEN[badge] ?? ''}` : ''}`}
      accessibilityState={{ disabled: blocked }}
      onPressIn={() => pressFeedback(mode)}
      // Jeda: jari yang mulai menggulir daftar tidak membuat HP bergetar (Log Q-290)
      unstable_pressDelay={LIST_PRESS_DELAY}
      onPress={() => onChoose(choice)}
      style={({ pressed }) => [
        styles.card,
        { borderRadius: t.radius.card, borderWidth: t.border.card, borderColor: colors.outline, padding: t.space.sm, gap: t.space.md },
        klasik && !blocked && raised('neutral', pressed),
        blocked && styles.dim,
      ]}
    >
      {({ pressed }) => (
        <>
          <View style={[styles.photo, { borderRadius: t.radius.card, backgroundColor: product.photo ? colors.surfaceContainerLowest : colors.surfaceContainer }]}>
            {product.photo ? <Image source={{ uri: product.photo }} style={styles.image} resizeMode="contain" /> : <Icon name={look.icon} size={28} color={colors.onSurfaceVariant} />}
          </View>
          <View style={[styles.flex, { gap: 2 }]}>
            <AppText variant="bodyStrong">{product.name}</AppText>
            <AppText num color="onSurfaceVariant">
              {stock}
            </AppText>
            {badge && <StatusBadge kind={badge} />}
          </View>
          {/* Klasik: baris sudah timbul (= bisa ditekan), jadi tanpa › (sama dengan Hutang & Riwayat, Log Q-449) */}
          {!blocked && !klasik && <Icon name="chevron-right" size={24} color={colors.onSurfaceVariant} />}
          {pressed && !blocked && <PressOverlay contentColor={colors.onSurface} radius={t.radius.card} />}
        </>
      )}
    </Pressable>
  );
});

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  card: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surfaceContainerLowest, minHeight: size.listItemMin },
  photo: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  image: { width: '100%', height: '100%' },
  dim: { opacity: 0.6 },
});
