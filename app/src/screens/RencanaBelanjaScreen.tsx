import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PageList } from '@/components/PageList';
import { ActionButton } from '@/components/ActionButton';
import { AppButton } from '@/components/AppButton';
import { AppText } from '@/components/AppText';
import { Fab, FAB_SPACE } from '@/components/Fab';
import { Icon } from '@/components/Icon';
import { dayGroupSpacing } from '@/components/RecordRow';
import { contentStyle, underTabBar } from '@/components/layout';
import { noBreak } from '@/components/noBreak';
import { useToast } from '@/components/Toast';
import { useFocusData } from '@/components/useFocusData';
import { useSafeSave } from '@/components/useSafeSave';
import { activeSessions, listPlan, removeFromPlan, type PlanItem } from '@/db/belanja';
import type { BelanjaTabProps } from './belanja-tab';
import { formatStock } from '@/domain/produk';
import { estimatedTotal, planEstimate } from '@/domain/rencana-belanja';
import { formatRupiah } from '@/domain/rupiah';
import { useAppTheme } from '@/theme/ThemeContext';
import { colors, size } from '@/theme/tokens';

/** Data halaman: Rencana aktif + banyak produk di Sedang Belanja (null = tidak ada belanja berjalan). Fungsi tetap untuk useFocusData. */
/**
 * Data halaman: Rencana aktif + banyak barang [Tidak dapat] di belanja yang berjalan (bisa dipindah ke belanja lain lewat
 * Mulai Belanja, Log Q-237). Kotak "Sedang belanja: n produk" tidak ada lagi (pemilik 17/11/2026, Log Q-257 a): angka di
 * label tab "Sedang Belanja (n)" sudah memberi tahu.
 */
const loadPage = () => ({
  plan: listPlan(),
  notObtained: activeSessions().reduce((total, session) => total + session.items.filter((i) => i.notObtained).length, 0),
});

/**
 * R-01 tab Rencana (Fitur 4 §4.1, di halaman bertab `BelanjaScreen`, Log Q-224): kartu produk (Target + Estimasi biaya)
 * dengan [Ubah] (hijau) dan [Hapus] (netral, tanpa dialog, Log Q-207), FAB [+] di atas Estimasi Total, lalu
 * [Mulai Belanja] → halaman Mulai Belanja (belanja baru atau ditambahkan ke belanja yang berjalan, Log Q-237) → tab Sedang
 * Belanja. `sorot` = produk yang disorot (Log Q-48).
 */
export function RencanaTab({ sorot, onChanged }: BelanjaTabProps) {
  const { mode, t } = useAppTheme();
  const klasik = mode === 'klasik';
  const toast = useToast();
  const safeSave = useSafeSave();
  const insets = useSafeAreaInsets();
  const [data, reloadPage] = useFocusData(loadPage);
  // Isi tab berubah → angka di label tab ikut diperbarui
  const reload = () => {
    reloadPage();
    onChanged();
  };
  // Tinggi panel bawah sebenarnya (berubah bila keterangan estimasi tampil / huruf besar): FAB selalu tepat di atasnya
  const [panelHeight, setPanelHeight] = useState(0);
  const { plan } = data;
  const estimate = estimatedTotal(plan.map((planItem) => planEstimate(planItem.unit, planItem.target, planItem.lastPrice, planItem.estimatedPrice)));

  const remove = (planItem: PlanItem) => {
    const saveResult = safeSave(() => removeFromPlan(planItem.id), 'Rencana Belanja');
    if (!saveResult) return;
    toast.show(noBreak(saveResult.ok ? `${planItem.name} dihapus dari Rencana Belanja.` : saveResult.message), saveResult.ok ? 'info' : 'error');
    reload();
  };
  // Pratinjau Log Q-230: [Mulai Belanja] membuka halaman Mulai Belanja (tempat belanja + produk yang dibeli kali ini);
  // setelah dimulai, halaman itu kembali ke sini di tab Sedang Belanja
  const start = () => router.navigate('/r05-mulai');
  // Belanja yang sedang berjalan tidak lagi menghalangi (Log Q-237); cukup ada produk di Rencana atau barang tidak didapat
  const startWhy = plan.length || data.notObtained ? undefined : 'Rencana Belanja masih kosong. Tambahkan produk dulu.';

  return (
    <View style={styles.flex}>
      <PageList
        style={styles.flex}
        data={plan}
        keyExtractor={(planItem) => planItem.id}
        // Kartu yang muat di layar HP (kinerja 31/10/2026)
        initialNumToRender={6}
        contentContainerStyle={[contentStyle, { paddingHorizontal: size.screenGutter, paddingTop: underTabBar(mode, t.space), paddingBottom: FAB_SPACE + t.space.md, gap: dayGroupSpacing(t) }]}
        ListEmptyComponent={
          <View style={[styles.empty, { gap: t.space.md, paddingVertical: t.space.xl }]}>
            <Icon name="clipboard-list-outline" size={klasik ? 64 : 48} color={colors.onSurfaceVariant} />
            <AppText variant="section" accessibilityRole="header" style={styles.center}>
              Rencana Belanja masih kosong
            </AppText>
            <AppText color="onSurfaceVariant" style={styles.center}>
              Tambahkan produk yang mau dibeli, atau centang produk di Stok Menipis.
            </AppText>
          </View>
        }
        renderItem={({ item }) => <PlanCard item={item} highlighted={item.productId === sorot} onEdit={() => router.navigate({ pathname: '/r02', params: { id: item.id } })} onRemove={() => remove(item)} />}
      />
      <Fab icon="plus" label="Tambah" bottomOffset={panelHeight || insets.bottom + 200} onPress={() => router.navigate('/r02-pilih')} />
      {/* Urutan bawah dipertahankan (§4.1): daftar → FAB [+] → Estimasi Total → [Mulai Belanja] */}
      <View
        onLayout={(event) => setPanelHeight(Math.round(event.nativeEvent.layout.height))}
        style={[styles.panel, { paddingHorizontal: size.screenGutter, paddingTop: t.panelPad, paddingBottom: insets.bottom + t.panelPad, gap: t.space.sm, borderTopWidth: size.line }]}
      >
        <View style={[contentStyle, { gap: t.space.sm }]}>
          <View style={[styles.row, { gap: t.space.sm }]}>
            <AppText variant="section" style={styles.flex}>
              Estimasi Total Belanja
            </AppText>
            <AppText variant="amount" num>
              {formatRupiah(estimate.total)}
            </AppText>
          </View>
          {/* Produk tanpa Harga Beli Terakhir belum ikut dihitung: dijelaskan supaya total tidak disangka lengkap */}
          {estimate.unknown > 0 && <AppText variant="caption">{`Belum termasuk ${estimate.unknown} produk yang belum punya harga beli. Isi perkiraannya lewat Ubah.`}</AppText>}
          <AppButton label="Mulai Belanja" icon="cart-arrow-right" onPress={start} disabled={!!startWhy} disabledReason={startWhy} reasonBelow={false} />
        </View>
      </View>
    </View>
  );
}

/** Kartu satu produk Rencana: informasi (rata), tombol [Hapus] di atas [Ubah] di kanan seperti baris Keranjang (Log Q-207). */
function PlanCard({ item, highlighted, onEdit, onRemove }: { item: PlanItem; highlighted: boolean; onEdit: () => void; onRemove: () => void }) {
  const { mode, t } = useAppTheme();
  const klasik = mode === 'klasik';
  const { cost, guessed } = planEstimate(item.unit, item.target, item.lastPrice, item.estimatedPrice);
  return (
    <View
      style={[
        styles.card,
        // Isian sama dengan baris produk tab Riwayat (`group.pad`, pemilik 22/11/2026, Log Q-364): di Modern 16 dp membuat
        // jarak bawah kartu terlihat lebih tinggi daripada di Riwayat; di Klasik nilainya sama (12 dp)
        { borderRadius: t.radius.card, borderWidth: klasik ? t.border.card : 0, elevation: t.elevation.card, padding: t.group.pad, gap: t.space.sm },
        // Disorot (dibuka dari dialog Hapus Produk): garis tepi tebal berwarna utama
        highlighted && { borderWidth: 3, borderColor: colors.primary },
      ]}
    >
      <View style={[styles.flex, { gap: t.space.xs }]}>
        <AppText variant="bodyStrong">{item.name}</AppText>
        <AppText num>{noBreak(`Target: ${formatStock({ unit: item.unit, stock: item.target })}`)}</AppText>
        <AppText num color="onSurfaceVariant">
          {noBreak(`Estimasi biaya: ${cost === null ? '—' : formatRupiah(cost)}${guessed ? ' (perkiraan)' : ''}`)}
        </AppText>
      </View>
      <View style={klasik ? [styles.actions, { gap: t.space.md }] : styles.iconCol}>
        <ActionButton icon="trash-can-outline" label="Hapus" accessibilityLabel={`Hapus ${item.name} dari Rencana`} onPress={onRemove} />
        <ActionButton icon="square-edit-outline" label="Ubah" accessibilityLabel={`Ubah Target ${item.name}`} primary onPress={onEdit} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  card: { flexDirection: 'row', alignItems: 'flex-start', backgroundColor: colors.surfaceContainerLowest, borderColor: colors.outline },
  empty: { alignItems: 'center' },
  center: { textAlign: 'center' },
  actions: { alignItems: 'stretch' },
  // Modern: kotak sentuh 48 dp ikon [Hapus]/[Ubah] menembus isian kartu (12 dp) sampai tepinya, jadi ikon 24 dp tetap
  // 12 dp dari tepi kanan kartu seperti teks di kiri
  iconCol: { marginVertical: -12, marginRight: -12 },
  panel: { backgroundColor: colors.surfaceContainerLowest, borderTopColor: colors.outlineVariant },
});
