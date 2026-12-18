import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PageList } from '@/components/PageList';
import { ActionButton } from '@/components/ActionButton';
import { AppButton } from '@/components/AppButton';
import { AppText } from '@/components/AppText';
import { ShoppingBand, ShoppingRow } from '@/components/ShoppingParts';
import { Icon } from '@/components/Icon';
import { contentStyle, underTabBar } from '@/components/layout';
import { Segmented } from '@/components/Segmented';
import { useFocusData } from '@/components/useFocusData';
import { historySessions, type ShoppingItem, type ShoppingSession } from '@/db/belanja';
import { historyTitles, historyVisible, shoppingCost } from '@/domain/rencana-belanja';
import { useAppTheme } from '@/theme/ThemeContext';
import { colors, size } from '@/theme/tokens';
import type { BelanjaTabProps } from './belanja-tab';

type Filter = 'belum' | 'semua';
type Line = { key: string; head: ShoppingSession; title: string; pending: number } | { key: string; item: ShoppingItem; first: boolean; last: boolean };


/**
 * R-04 tab Riwayat (Fitur 4 §4.6, Log Q-209, di halaman bertab `BelanjaScreen`, Log Q-224): satu halaman berkelompok per kegiatan dengan pita menempel
 * "Belanja 5 Okt 2026 · Rp86.000", saringan [Belum masuk stok | Semua] (bawaan Belum masuk stok). Setiap produk: [Edit]
 * (Didapat & Total Biaya) dan [Masukkan ke stok] (P-10 Sesuaikan Stok mode Riwayat, data terkunci; label sejalan dengan
 * [Masukkan semua ke stok], pemilik 17/11/2026, Log Q-243), atau "✓ Stok Sudah Disesuaikan".
 * ≥ 2 produk belum masuk stok (satu kelompok atau lebih): satu [Masukkan semua ke stok] menempel di bawah layar (Log Q-219,
 * Q-241; tombol per kelompok dihapus, pemilik 17/11/2026, Log Q-266). Satu produk cukup lewat tombol di kartunya (Log Q-238).
 * `sorot` = item yang disorot.
 */
export function RiwayatTab({ sorot }: BelanjaTabProps) {
  const { mode, t } = useAppTheme();
  const insets = useSafeAreaInsets();
  const [sessions] = useFocusData(historySessions);
  // Dibuka dengan item tertentu disorot (mis. dari Sesuaikan Stok): saringan Semua supaya item itu pasti terlihat
  const [filter, setFilter] = useState<Filter>(sorot ? 'semua' : 'belum');
  const titles = historyTitles(sessions.map((session) => ({ id: session.id, finishedAt: new Date(session.finishedAt ?? session.startedAt), total: shoppingCost(session.items), pending: 0, place: session.place })));

  // Satu tombol bawah untuk semua produk belum masuk stok dari kelompok mana pun (Log Q-241, Q-266): muncul bila jumlahnya ≥ 2
  const pendingGroups = sessions.filter((session) => session.items.some((i) => !i.inStock));
  const pendingAll = pendingGroups.reduce((total, group) => total + group.items.filter((i) => !i.inStock).length, 0);
  // Tanpa tombol bawah, daftar sendiri yang menyisakan tempat bilah navigasi HP (Log Q-525)
  const hasBottomBar = pendingAll >= 2;
  const lines: Line[] = [];
  for (const session of sessions) {
    const pending = session.items.filter((i) => !i.inStock).length;
    if (!historyVisible({ pending }, filter)) continue;
    lines.push({ key: `h${session.id}`, head: session, title: titles.get(session.id) ?? '', pending });
    const shown = filter === 'belum' ? session.items.filter((i) => !i.inStock) : session.items;
    shown.forEach((item, i) => lines.push({ key: item.id, item, first: i === 0, last: i === shown.length - 1 }));
  }

  return (
    <View style={styles.flex}>
      {/* Rapat ke bilah tab di atasnya (pemilik 17/11/2026, Log Q-261): bilah tab Klasik sudah punya ruang centang di bawahnya;
          Modern tanpa centang (Log Q-269), lihat underTabBar */}
      <View style={[contentStyle, { paddingHorizontal: size.screenGutter, paddingTop: underTabBar(mode, t.space) }]}>
        {/* [Cari] di ujung kanan baris saringan, DI LUAR segmen, hanya saat Semua dipilih (pemilik 19/11/2026, Log Q-306):
            bukan di dalam segmen karena menekan segmen = memilihnya (dua sasaran sentuh bertumpuk). stretch: sama tinggi */}
        <View style={[styles.stretch, { gap: t.space.sm }]}>
          <View style={styles.flex}>
            <Segmented<Filter>
              accessibilityLabel="Tampilkan"
              options={[
                { value: 'belum', label: 'Belum masuk stok' },
                { value: 'semua', label: 'Semua' },
              ]}
              value={filter}
              onChange={setFilter}
            />
          </View>
          {filter === 'semua' && sessions.length > 0 && (
            <ActionButton icon="magnify" label="Cari" accessibilityLabel="Cari di riwayat belanja" outlined onPress={() => router.navigate('/r04-cari')} />
          )}
        </View>
      </View>
      <PageList
        data={lines}
        keyExtractor={(line) => line.key}
        // Pita kegiatan menempel saat digulir, sama dengan Riwayat Transaksi (Log Q-209)
        stickyHeaderIndices={lines.flatMap((line, i) => ('head' in line ? [i] : []))}
        // Android: pita menempel + lepas baris di luar layar membuat aplikasi berhenti (temuan Riwayat 11/11/2026)
        removeClippedSubviews={false}
        initialNumToRender={10}
        contentContainerStyle={[contentStyle, { paddingHorizontal: size.screenGutter, paddingBottom: t.space.xl + (hasBottomBar ? 0 : insets.bottom) }]}
        ListEmptyComponent={
          <View style={[styles.empty, { gap: t.space.md, paddingVertical: t.space.xl }]}>
            <Icon name="history" size={48} color={colors.onSurfaceVariant} />
            <AppText style={styles.center}>{sessions.length ? 'Semua belanja sudah masuk stok.' : 'Belum ada riwayat belanja. Belanja yang diselesaikan muncul di sini.'}</AppText>
            {sessions.length > 0 && filter === 'belum' && <AppButton label="Lihat semua" variant="secondary" onPress={() => setFilter('semua')} />}
          </View>
        }
        renderItem={({ item: line }) => {
          if ('head' in line) return <ShoppingBand title={line.title} />;
          return <ShoppingRow item={line.item} first={line.first} last={line.last} highlighted={line.item.id === sorot} />;
        }}
      />
      {/* Tombol utama tab (lintas kelompok, Log Q-241) di bawah layar seperti tombol utama halaman lain (pemilik 17/11/2026,
          Log Q-248), supaya bagian atas tidak penuh */}
      {hasBottomBar && (
        <View style={[styles.panel, { paddingHorizontal: size.screenGutter, paddingTop: t.panelPad, paddingBottom: insets.bottom + t.panelPad, borderTopWidth: size.line }]}>
          <View style={contentStyle}>
            <AppButton
              label={`Masukkan semua ke stok (${pendingAll})`}
              accessibilityLabel={pendingGroups.length > 1 ? `Masukkan semua ke stok, ${pendingAll} produk dari ${pendingGroups.length} belanja` : `Masukkan semua ke stok, ${pendingAll} produk`}
              icon="package-variant-closed-plus"
              onPress={() => router.navigate({ pathname: '/r04-stok', params: { sesi: 'semua' } })}
            />
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  stretch: { flexDirection: 'row', alignItems: 'stretch' },
  empty: { alignItems: 'center' },
  panel: { backgroundColor: colors.surfaceContainerLowest, borderTopColor: colors.outlineVariant },
  center: { textAlign: 'center' },
});
