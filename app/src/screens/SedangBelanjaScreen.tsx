import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PageList } from '@/components/PageList';
import { ActionButton } from '@/components/ActionButton';
import { AppButton } from '@/components/AppButton';
import { AppText } from '@/components/AppText';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { FilterChips } from '@/components/FilterChips';
import { Segmented } from '@/components/Segmented';
import { Icon } from '@/components/Icon';
import { Field } from '@/components/Field';
import { contentStyle, infoBoxStyle, underTabBar } from '@/components/layout';
import { noBreak } from '@/components/noBreak';
import { dayGroupSpacing } from '@/components/RecordRow';
import { useToast } from '@/components/Toast';
import { useFocusData } from '@/components/useFocusData';
import { useEqualButtons } from '@/components/useEqualButtons';
import { useSafeSave } from '@/components/useSafeSave';
import { activeSessions, cancelShopping, finishShopping, renameShoppingPlace, setNotObtained, type ShoppingItem } from '@/db/belanja';
import { loadQris } from '@/db/pengaturan';
import { formatStock } from '@/domain/produk';
import { cleanPlace, finishDialogText, finishProblem, finishToastText, groupName, obtainedTotal, PLACE_MAX } from '@/domain/rencana-belanja';
import { formatRupiah } from '@/domain/rupiah';
import { useStoreLink } from '@/sync/StoreLink';
import type { BelanjaTabProps } from './belanja-tab';
import { useAppTheme } from '@/theme/ThemeContext';
import { colors, size } from '@/theme/tokens';

/**
 * R-03 tab Sedang Belanja (Fitur 4 §4.5, di halaman bertab `BelanjaScreen`, Log Q-224): kartu per produk — "Target · Didapat" satu baris (Didapat tebal, Log Q-260 e), Total Biaya Pembelian — dengan
 * [Edit] (halaman Ubah Belanja, usulan AI Log Q-220) dan [Tidak dapat] (Log Q-208: kartu abu-abu + [Jadi dapat], kembali ke
 * Rencana saat diselesaikan). Bawah: Total Belanja (= Total Biaya Pembelian Kegiatan §4.5, yang didapat saja), [Batalkan Belanja] dan
 * [Selesaikan Belanja] berdampingan; keduanya dikonfirmasi, lalu pindah ke tab Riwayat / Rencana. Stok tidak berubah di sini (§4.0).
 * Beberapa kelompok belanja bisa berjalan bersamaan (pemilik 17/11/2026, Log Q-237): pilihan kelompok di atas
 * ("Pasar Induk (5)", "Toko belum ditulis (2)"), satu kelompok tampil sekaligus dengan Total dan tombolnya sendiri. Kelompok
 * yang dibuka disimpan di alamat (`?kelompok=`), jadi kembali dari Ubah Belanja tetap di kelompok yang sama.
 * Nama toko kelompok yang dibuka bisa diubah lewat tombol Ubah di sampingnya (Log Q-268).
 */
export function SedangTab({ openTab, onChanged }: BelanjaTabProps) {
  const { mode, t } = useAppTheme();
  const toast = useToast();
  const safeSave = useSafeSave();
  const insets = useSafeAreaInsets();
  const { holdUpdates } = useStoreLink();
  const [groups, reloadGroups] = useFocusData(activeSessions);
  const params = useLocalSearchParams<{ kelompok?: string }>();
  // Kelompok yang dibuka: dari alamat; tidak ada (mis. baru diselesaikan) → kelompok pertama
  const session = groups.find((group) => group.id === params.kelompok) ?? groups[0] ?? null;
  // Isi tab berubah → angka di label tab ikut diperbarui
  const reload = () => {
    reloadGroups();
    onChanged();
  };
  const [ask, setAsk] = useState<null | 'batal' | 'selesai'>(null);
  // "Dibayar dari" di dialog Selesaikan (Log Q-319): bawaan Kas Tunai; pilihan hanya tampil bila toko memakai QRIS (gambar
  // QRIS sudah diatur), selain itu selalu Kas Tunai tanpa ditanya
  const [paidFrom, setPaidFrom] = useState<'TUNAI' | 'QRIS'>('TUNAI');
  const [usesQris] = useState(() => loadQris() !== null);
  // Isian dialog Ubah nama toko; null = dialog tertutup
  const [placeDraft, setPlaceDraft] = useState<string | null>(null);
  // [Batalkan Belanja] dan [Selesaikan Belanja] berdampingan selalu sama tinggi, juga saat label turun 2 baris (HP 360)
  const equalButtons = useEqualButtons();

  // Titik aman U-04: pengaturan fitur baru dari CMS ditahan selama belanja ini dikerjakan (Log R-03)
  useEffect(() => holdUpdates(), [holdUpdates]);

  if (!session) {
    // Tidak ada belanja berjalan: dijelaskan + jalan ke tab Rencana, bukan isi kosong
    return (
      <View style={[contentStyle, styles.empty, { padding: size.screenGutter, gap: t.space.md }]}>
        <Icon name="cart-outline" size={56} color={colors.onSurfaceVariant} />
        <AppText style={styles.center}>Tidak ada belanja yang sedang berjalan. Belanja dimulai dari tab Rencana.</AppText>
        <AppButton label="Buka Rencana" variant="secondary" onPress={() => openTab('rencana')} />
      </View>
    );
  }

  const total = obtainedTotal(session.items);
  const finishWhy = finishProblem(session.items);
  const toggle = (shoppingItem: ShoppingItem) => {
    const saveResult = safeSave(() => setNotObtained(shoppingItem.id, !shoppingItem.notObtained), 'belanja');
    if (!saveResult) return;
    // Tidak didapat: bisa dibeli di toko lain lewat Mulai Belanja (dipindah ke kelompok lain, Log Q-237)
    if (saveResult.ok) toast.show(noBreak(shoppingItem.notObtained ? `${shoppingItem.name} jadi didapat.` : `${shoppingItem.name} ditandai tidak didapat. Bisa dibeli di toko lain lewat Mulai Belanja.`), 'info');
    else toast.show(noBreak(saveResult.message), 'error');
    reload();
  };
  const savePlace = () => {
    if (placeDraft === null) return;
    const place = cleanPlace(placeDraft);
    setPlaceDraft(null);
    // Tidak berubah: tetap dijelaskan (jangan pernah diam), tanpa menyimpan apa pun
    if (place === session.place) return toast.show('Nama toko tidak berubah.', 'info');
    const saveResult = safeSave(() => renameShoppingPlace(session.id, place), 'belanja');
    if (!saveResult) return;
    toast.show(noBreak(saveResult.ok ? (place ? `Nama toko diubah menjadi ${place}.` : 'Nama toko dikosongkan.') : saveResult.message), saveResult.ok ? 'success' : 'error');
    reload();
  };
  const run = (what: 'batal' | 'selesai') => {
    setAsk(null);
    const saveResult = safeSave(() => (what === 'batal' ? cancelShopping(session.id) : finishShopping(session.id, paidFrom)), 'belanja');
    if (!saveResult) return;
    if (!saveResult.ok) {
      toast.show(noBreak(saveResult.message), 'error');
      reload();
      return;
    }
    onChanged();
    if (what === 'batal') {
      toast.show('Belanja dibatalkan. Semua produknya kembali ke Rencana Belanja.', 'info');
      // Masih ada kelompok lain yang berjalan → tetap di tab ini (kelompok pertama); selain itu ke Rencana
      if (groups.length > 1) {
        router.setParams({ kelompok: undefined });
        reload();
      } else openTab('rencana');
    } else {
      // Setelah selesai langsung ke Riwayat Belanja: langkah berikutnya (masukkan ke stok) langsung terlihat (Log Q-207).
      // Pesan menyebut hasilnya + tombol yang ditekan berikutnya (pemilik 12/11/2026, Log Q-223 c)
      toast.show(noBreak(finishToastText(total.count, total.total)), 'success');
      openTab('riwayat');
    }
  };

  // [Ubah] nama toko bila hanya satu belanja berjalan (Log Q-268); beberapa belanja: ✏ di dalam chip terpilih (Log Q-276)
  const editPlaceButton = (
    <ActionButton icon="square-edit-outline" label="Ubah" accessibilityLabel="Ubah nama toko" onPress={() => setPlaceDraft(session.place ?? '')} />
  );

  return (
    <View style={styles.flex}>
      <PageList
        style={styles.flex}
        data={session.items}
        keyExtractor={(i) => i.id}
        initialNumToRender={5}
        contentContainerStyle={[contentStyle, { padding: size.screenGutter, paddingTop: underTabBar(mode, t.space), gap: dayGroupSpacing(t) }]}
        // Pilihan kelompok (bila lebih dari satu) + nama tempat kelompok yang dibuka (Log Q-230, Q-237)
        ListHeaderComponent={
          // Jarak ke kartu pertama 8 dp, lebih pendek dari jarak antarkartu (pemilik 18/11/2026, Log Q-273 g)
          <View style={{ marginBottom: t.space.sm - dayGroupSpacing(t) }}>
            {groups.length > 1 ? (
              // Beberapa belanja berjalan: nama toko cukup tertulis di chip terpilih (Log Q-271 pilihan 1); [Ubah] ✏ ada DI DALAM chip
              // terpilih setelah "(n)" dan ikut pindah saat chip lain dipilih (pemilik 18/11/2026, Log Q-276)
              <FilterChips<string>
                accessibilityLabel="Kelompok belanja"
                options={groups.map((group) => ({ value: group.id, label: `${groupName(group.place)} (${group.items.length})` }))}
                value={session.id}
                onChange={(id) => router.setParams({ kelompok: id })}
                // Modern: satu baris digeser ke samping (pemilik 18/11/2026, Log Q-276); Klasik turun baris
                scrollable={{ bleed: size.screenGutter }}
                selectedAction={{ icon: 'square-edit-outline', label: 'Ubah', accessibilityLabel: 'Ubah nama toko', onPress: () => setPlaceDraft(session.place ?? '') }}
              />
            ) : (
              // Satu belanja: nama toko + [Ubah] (Log Q-268). Tombol tetap 48 dp untuk disentuh, tetapi tidak menambah tinggi
              // baris (margin negatif)
              <View style={[styles.row, { gap: t.space.xs }]}>
                <Icon name="map-marker-outline" size={22} color={colors.primary} />
                <AppText variant="section" style={styles.flex} accessibilityRole="header">
                  {groupName(session.place)}
                </AppText>
                <View style={{ marginVertical: -t.space.sm }}>{editPlaceButton}</View>
              </View>
            )}
          </View>
        }
        renderItem={({ item }) => <ShoppingCard item={item} onEdit={() => router.navigate({ pathname: '/r03-ubah', params: { id: item.id } })} onToggle={() => toggle(item)} />}
      />
      <View style={[styles.panel, { paddingHorizontal: size.screenGutter, paddingTop: t.panelPad, paddingBottom: insets.bottom + t.panelPad, borderTopWidth: size.line }]}>
        <View style={[contentStyle, { gap: t.space.sm }]}>
          <View style={[styles.row, { gap: t.space.sm }]}>
            <AppText variant="section" style={styles.flex}>
              Total Belanja
            </AppText>
            <AppText variant="amount" num>
              {formatRupiah(total.total)}
            </AppText>
          </View>
          {total.unknown > 0 && <AppText variant="caption">{`${total.unknown} produk belum diisi Total Biayanya (tekan Edit).`}</AppText>}
          {/* Berdampingan di bawah (§4.5); tanpa ikon tempat sampah di kanan atas */}
          <View style={[styles.row, { gap: t.space.sm }]}>
            <View style={styles.flex}>
              <AppButton
                label="Batalkan Belanja"
                variant="dangerOutline"
                onPress={() => setAsk('batal')}
                minHeight={equalButtons.minHeight}
                onLabelLayout={equalButtons.track('batal')}
                paddingX={BUTTON_PAD}
              />
            </View>
            <View style={styles.flex}>
              <AppButton
                label="Selesaikan Belanja"
                // Tanpa ikon centang + isian kiri-kanan 12 dp supaya label muat sebaris di HP 393 (pemilik 17/11/2026, Log Q-260 f;
                // diukur: tulisan 139 dp, tombol 176 dp; dengan isian bawaan 24 dp tetap 2 baris). HP 360 tetap 2 baris, sama tinggi
                paddingX={BUTTON_PAD}
                // Setiap kali dibuka mulai dari Kas Tunai (pilihan belanja sebelumnya tidak terbawa)
                onPress={() => {
                  setPaidFrom('TUNAI');
                  setAsk('selesai');
                }}
                disabled={!!finishWhy}
                disabledReason={finishWhy ?? undefined}
                reasonBelow={false}
                minHeight={equalButtons.minHeight}
                onLabelLayout={equalButtons.track('selesai')}
              />
            </View>
          </View>
        </View>
      </View>
      {/* Dibuat hanya saat dibuka (aturan Efisien: dialog jarang dipakai tidak digambar lebih dulu) */}
      {placeDraft !== null && (
        <ConfirmDialog visible title="Ubah nama toko" confirmLabel="Simpan" onCancel={() => setPlaceDraft(null)} onConfirm={savePlace}>
          <Field
            label="Nama toko (tidak wajib)"
            value={placeDraft}
            placeholder="Contoh: Pasar Induk"
            message="Ikut ditulis sebagai keterangan saat produknya dimasukkan ke stok."
            onChangeText={setPlaceDraft}
            inputProps={{ maxLength: PLACE_MAX, autoCapitalize: 'words', autoFocus: true, returnKeyType: 'done', onSubmitEditing: savePlace }}
          />
        </ConfirmDialog>
      )}
      {ask === 'batal' && (
        <ConfirmDialog visible danger title="Batalkan Belanja?" confirmLabel="Batalkan" cancelLabel="Kembali" onConfirm={() => run('batal')} onCancel={() => setAsk(null)}>
          <AppText>{`Belanja di ${groupName(session.place)} akan dibatalkan dan seluruh produknya beserta data perencanaannya dikembalikan ke Rencana Belanja.`}</AppText>
        </ConfirmDialog>
      )}
      {ask === 'selesai' && (
        <ConfirmDialog visible title="Selesaikan belanja?" confirmLabel="Selesaikan" cancelLabel="Kembali" onConfirm={() => run('selesai')} onCancel={() => setAsk(null)}>
          <AppText>{finishDialogText(total.count, total.total, total.unknown)}</AppText>
          {session.items.some((i) => i.notObtained) && <AppText>{`${session.items.filter((i) => i.notObtained).length} produk yang tidak didapat kembali ke Rencana Belanja.`}</AppText>}
          {/* Akun uang keluar belanja ini (Log Q-319): dipakai semua produknya saat dimasukkan ke stok */}
          {usesQris && (
            <View style={{ gap: t.space.xs }}>
              <AppText variant="bodyStrong">Dibayar dari</AppText>
              <Segmented<'TUNAI' | 'QRIS'>
                accessibilityLabel="Dibayar dari"
                options={[
                  { value: 'TUNAI', label: 'Kas Tunai', a11y: 'Kas Tunai, uang di laci' },
                  { value: 'QRIS', label: 'Saldo QRIS' },
                ]}
                value={paidFrom}
                onChange={setPaidFrom}
              />
            </View>
          )}
        </ConfirmDialog>
      )}
    </View>
  );
}

/** Kartu satu produk Sedang Belanja (§4.5); ditandai tidak didapat → abu-abu, tanpa [Edit], dengan [Jadi dapat]. */
function ShoppingCard({ item, onEdit, onToggle }: { item: ShoppingItem; onEdit: () => void; onToggle: () => void }) {
  const { mode, t } = useAppTheme();
  const klasik = mode === 'klasik';
  const qty = (amount: number) => formatStock({ unit: item.unit, stock: amount });
  return (
    <View
      style={[
        styles.card,
        // Isian sama dengan baris produk tab Riwayat (`group.pad`, pemilik 22/11/2026, Log Q-364)
        { borderRadius: t.radius.card, borderWidth: klasik ? t.border.card : 0, elevation: t.elevation.card, padding: t.group.pad, gap: t.space.sm },
        item.notObtained && infoBoxStyle,
      ]}
    >
      <AppText variant="bodyStrong" color={item.notObtained ? 'onSurfaceVariant' : 'onSurface'}>
        {item.name}
      </AppText>
      {item.notObtained ? (
        <AppText color="onSurfaceVariant">{noBreak(`Tidak didapat · Target ${qty(item.target)} · kembali ke Rencana saat belanja diselesaikan`)}</AppText>
      ) : (
        <>
          {/* Target · Didapat satu baris seperti kartu Riwayat (pemilik 17/11/2026, Log Q-260 e): kartu 1 baris lebih pendek;
              Didapat tetap tebal karena itu yang diisi saat belanja. Setiap "nama + angka" tidak dipatah dari angkanya */}
          <AppText num color="onSurfaceVariant">
            {noBreak(`Target ${qty(item.target)}`)}
            {' · '}
            <AppText variant="bodyStrong" num>
              {noBreak(`Didapat ${qty(item.got)}`)}
            </AppText>
          </AppText>
          <AppText num>{noBreak(`Total Biaya ${item.cost === null ? '— (isi lewat Edit)' : formatRupiah(item.cost)}`)}</AppText>
        </>
      )}
      <View style={[styles.row, styles.end, { gap: t.space.sm }]}>
        {/* Berlabel di kedua mode: ikonnya tidak umum (aturan Modern Q-21b: label bila ikon ambigu) */}
        {/* Seukuran [Edit] (48 dp, jarak dalam rapat; pemilik 14/11/2026: tombol besar terlalu lebar) */}
        <ActionButton labeled outlined icon={item.notObtained ? 'undo' : 'close-circle-outline'} label={item.notObtained ? 'Jadi dapat' : 'Tidak dapat'} accessibilityLabel={`${item.notObtained ? 'Jadi dapat' : 'Tidak dapat'} ${item.name}`} onPress={onToggle} />
        {!item.notObtained && <ActionButton icon="square-edit-outline" label="Edit" accessibilityLabel={`Edit ${item.name}`} primary onPress={onEdit} />}
      </View>
    </View>
  );
}

/** Isian kiri-kanan [Batalkan Belanja] [Selesaikan Belanja] (Log Q-260 f). */
const BUTTON_PAD = 12;

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  end: { justifyContent: 'flex-end' },
  card: { backgroundColor: colors.surfaceContainerLowest, borderColor: colors.outline },
  empty: { alignItems: 'center' },
  center: { textAlign: 'center' },
  panel: { backgroundColor: colors.surfaceContainerLowest, borderTopColor: colors.outlineVariant },
});
