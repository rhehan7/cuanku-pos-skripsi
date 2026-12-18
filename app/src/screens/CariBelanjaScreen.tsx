import { router } from 'expo-router';
import { useDeferredValue, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PageList } from '@/components/PageList';
import { AppHeader } from '@/components/AppHeader';
import { AppText } from '@/components/AppText';
import { contentStyle } from '@/components/layout';
import { SearchField } from '@/components/SearchField';
import { useFocusData } from '@/components/useFocusData';
import { historySessions, type ShoppingItem } from '@/db/belanja';
import { historyTitles, searchShoppingHistory, shoppingCost } from '@/domain/rencana-belanja';
import { useAppTheme } from '@/theme/ThemeContext';
import { size } from '@/theme/tokens';
import { ShoppingBand, ShoppingRow } from '@/components/ShoppingParts';

type Line = { key: string; title: string } | { key: string; item: ShoppingItem; first: boolean; last: boolean };


/**
 * Cari Riwayat Belanja (pemilik 19/11/2026, Log Q-306): dibuka dari tombol Cari di samping saringan [Belum masuk stok |
 * Semua] tab Riwayat. Halaman sendiri supaya layar Riwayat tidak menyempit oleh kolom cari, dan Kembali langsung
 * menutupnya. Cari nama produk atau nama toko di SEMUA belanja yang sudah selesai (sudah maupun belum masuk stok), mis.
 * "kapan terakhir beli gula, di toko mana, berapa Total Biayanya". Hasil per belanja dengan kartu yang sama seperti tab
 * Riwayat ([Edit] dan [Masukkan ke stok] tetap bisa dipakai).
 */
export default function CariBelanjaScreen() {
  const { t } = useAppTheme();
  const [sessions] = useFocusData(historySessions);
  const [query, setQuery] = useState('');
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  // Kolom cari langsung aktif saat halaman dibuka: halaman ini hanya untuk mencari
  useEffect(() => {
    const id = setTimeout(() => inputRef.current?.focus(), 300);
    return () => clearTimeout(id);
  }, []);

  // Ketikan langsung tampil; hasil dihitung sesudahnya dan boleh disela ketikan berikutnya (React useDeferredValue, Log
  // Q-439): pencarian menelusuri semua produk di semua belanja, makin banyak seiring waktu
  const searchQuery = useDeferredValue(query);
  const titles = useMemo(
    () => historyTitles(sessions.map((session) => ({ id: session.id, finishedAt: new Date(session.finishedAt ?? session.startedAt), total: shoppingCost(session.items), pending: 0, place: session.place }))),
    [sessions],
  );
  const { hits, lines, stickyBands } = useMemo(() => {
    const found = searchShoppingHistory(sessions, searchQuery);
    const list: Line[] = [];
    for (const { session, items } of found) {
      list.push({ key: `h${session.id}`, title: titles.get(session.id) ?? '' });
      items.forEach((item, i) => list.push({ key: item.id, item, first: i === 0, last: i === items.length - 1 }));
    }
    return { hits: found, lines: list, stickyBands: list.flatMap((line, i) => ('title' in line ? [i] : [])) };
  }, [sessions, searchQuery, titles]);
  const itemCount = hits.reduce((total, hit) => total + hit.items.length, 0);
  const searching = searchQuery.trim() !== '';
  const caption = !searching
    ? sessions.length
      ? 'Ketik nama produk atau nama toko.'
      : 'Belum ada riwayat belanja. Belanja yang diselesaikan muncul di sini.'
    : hits.length
      ? `${itemCount} produk dari ${hits.length} belanja`
      : `Tidak ada belanja dengan produk atau toko “${searchQuery.trim()}”.`;

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: t.screenBackground }]} edges={['left', 'right', 'bottom']}>
      <AppHeader title="Cari Riwayat Belanja" onBack={() => router.back()} />
      <View style={[contentStyle, { paddingHorizontal: size.screenGutter, paddingTop: t.space.sm, gap: t.space.xs }]}>
        <SearchField value={query} onChangeText={setQuery} placeholder="Nama produk atau toko" accessibilityLabel="Cari nama produk atau nama toko" inputRef={inputRef} />
        <AppText variant="caption" accessibilityLiveRegion="polite">
          {caption}
        </AppText>
      </View>
      <PageList
        data={lines}
        keyExtractor={(line) => line.key}
        keyboardShouldPersistTaps="handled"
        // Pita belanja menempel saat digulir, sama dengan tab Riwayat
        stickyHeaderIndices={stickyBands}
        // Android: pita menempel + lepas baris di luar layar membuat aplikasi berhenti (temuan Riwayat 11/11/2026)
        removeClippedSubviews={false}
        initialNumToRender={8}
        contentContainerStyle={[contentStyle, { paddingHorizontal: size.screenGutter, paddingBottom: t.space.xl }]}
        renderItem={({ item: line }) => ('title' in line ? <ShoppingBand title={line.title} /> : <ShoppingRow item={line.item} first={line.first} last={line.last} highlighted={false} />)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
});
