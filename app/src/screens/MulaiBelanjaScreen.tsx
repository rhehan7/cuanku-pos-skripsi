import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppButton } from '@/components/AppButton';
import { AppHeader } from '@/components/AppHeader';
import { AppText } from '@/components/AppText';
import { CheckRow } from '@/components/CheckRow';
import { ChoiceList } from '@/components/ChoiceList';
import { pressFeedback } from '@/components/feedback';
import { Field } from '@/components/Field';
import { Icon } from '@/components/Icon';
import { contentStyle } from '@/components/layout';
import { noBreak } from '@/components/noBreak';
import { useToast } from '@/components/Toast';
import { useFocusData } from '@/components/useFocusData';
import { useSafeSave } from '@/components/useSafeSave';
import { activeSessions, listPlan, startShopping } from '@/db/belanja';
import { formatStock } from '@/domain/produk';
import { addToShoppingProblem, cleanPlace, estimatedTotal, groupName, PLACE_MAX, planEstimate } from '@/domain/rencana-belanja';
import { formatRupiah } from '@/domain/rupiah';
import { raised } from '@/theme/raised';
import { useAppTheme } from '@/theme/ThemeContext';
import { colors, fonts, size } from '@/theme/tokens';

const loadPage = () => ({ plan: listPlan(), groups: activeSessions() });

/** Tujuan: belanja baru, atau id kelompok belanja yang sedang berjalan. */
const NEW = 'baru';

/**
 * Mulai Belanja (rute `/r05-mulai`, dari [Mulai Belanja] tab Rencana; pratinjau Log Q-230, kelompok Log Q-237):
 * - Bila ada belanja yang sedang berjalan: pilih tujuan, **Belanja baru** atau kelompok yang berjalan (mis. "Pasar Induk ·
 *   5 produk"). Kolom Tempat belanja ada DI DALAM pilihan Belanja baru (pemilik 17/11/2026, Log Q-244): mengetik di sana
 *   langsung memilihnya. Tidak wajib; kosong = "Toko belum ditulis".
 * - Produk Rencana yang dibeli kali ini (semua tercentang; yang tidak dicentang tetap di Rencana).
 * - Barang [Tidak dapat] di kelompok lain (tidak tercentang): dicentang = dipindah ke tujuan ini, untuk produk yang tidak
 *   didapat di toko A lalu dibeli di toko B. Satu produk tetap hanya di satu kelompok (`addToShoppingProblem`).
 * [Mulai Belanja] / [Tambahkan ke belanja] → tab Sedang Belanja, langsung di kelompok tujuan.
 */
export default function MulaiBelanjaScreen() {
  const { t } = useAppTheme();
  const toast = useToast();
  const safeSave = useSafeSave();
  const insets = useSafeAreaInsets();
  const [{ plan, groups }] = useFocusData(loadPage);
  const [dest, setDest] = useState<string>(NEW);
  const [place, setPlace] = useState('');
  // Rencana: yang TIDAK dicentang disimpan, jadi produk yang baru masuk Rencana otomatis ikut tercentang
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(new Set());
  // Barang tidak didapat: yang dicentang (dipindah) disimpan; bawaan tidak ada
  const [moving, setMoving] = useState<ReadonlySet<string>>(new Set());

  const target = groups.find((group) => group.id === dest) ?? null;
  const picked = plan.filter((planItem) => !skipped.has(planItem.id));
  // Barang tidak didapat di kelompok selain tujuan
  const movable = groups.filter((group) => group.id !== target?.id).flatMap((group) => group.items.filter((i) => i.notObtained).map((item) => ({ item, from: group })));
  const moved = movable.filter((candidate) => moving.has(candidate.item.id)).map((candidate) => candidate.item);
  const problem = addToShoppingProblem(
    [...picked.map((planItem) => ({ productId: planItem.productId, name: planItem.name, target: planItem.target })), ...moved.map((i) => ({ productId: i.productId, name: i.name, target: i.target }))],
    new Set(target?.items.map((i) => i.productId) ?? []),
  );
  const estimate = estimatedTotal([...picked.map((planItem) => planEstimate(planItem.unit, planItem.target, planItem.lastPrice, planItem.estimatedPrice)), ...moved.map((i) => ({ cost: i.cost }))]);

  const toggleIn = (set: (update: (prev: ReadonlySet<string>) => ReadonlySet<string>) => void, id: string) =>
    set((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const start = () => {
    const saveResult = safeSave(
      () => startShopping({ planIds: picked.map((planItem) => planItem.id), moveItemIds: moved.map((i) => i.id), sessionId: target?.id ?? null, place: target ? null : cleanPlace(place) }),
      'Rencana Belanja',
    );
    if (!saveResult) return;
    if (!saveResult.ok) return toast.show(noBreak(saveResult.message), 'error');
    // Kembali ke halaman Rencana Belanja yang sudah ada di tumpukan, langsung di kelompok tujuan tab Sedang Belanja
    router.dismissTo({ pathname: '/r01', params: { tab: 'sedang', kelompok: saveResult.sessionId } });
  };

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: t.screenBackground }]} edges={['left', 'right']}>
      <AppHeader title="Mulai Belanja" onBack={() => router.back()} />
      <ScrollView style={styles.flex} contentContainerStyle={[contentStyle, { padding: size.screenGutter, gap: t.space.md }]} keyboardShouldPersistTaps="handled">
        {groups.length > 0 && (
          <View style={{ gap: t.space.xs }}>
            <AppText variant="section" accessibilityRole="header">
              Masukkan ke
            </AppText>
            <NewGroupOption selected={!target} place={place} onSelect={() => setDest(NEW)} onChangePlace={setPlace} />
            <ChoiceList<string>
              accessibilityLabel="Belanja yang sedang berjalan"
              options={groups.map((group) => ({ value: group.id, label: groupName(group.place), description: `Sedang berjalan · ${group.items.length} produk` }))}
              value={dest}
              onChange={setDest}
            />
          </View>
        )}
        {groups.length === 0 && <PlaceField place={place} onChangePlace={setPlace} />}
        {plan.length > 0 && (
          <>
            <View style={{ gap: t.space.xs }}>
              <AppText variant="section" accessibilityRole="header">
                Produk yang dibeli kali ini
              </AppText>
              <AppText variant="caption">Hapus centang produk yang dibeli di tempat lain. Produk itu tetap di Rencana.</AppText>
            </View>
            <View style={{ gap: t.space.sm }}>
              {plan.map((planItem) => {
                const isIncluded = !skipped.has(planItem.id);
                return (
                  <CheckRow
                    key={planItem.id}
                    title={planItem.name}
                    subtitle={`Target ${formatStock({ unit: planItem.unit, stock: planItem.target })}`}
                    state={isIncluded ? 'checked' : 'unchecked'}
                    onToggle={() => toggleIn(setSkipped, planItem.id)}
                    accessibilityLabel={`${planItem.name}, Target ${formatStock({ unit: planItem.unit, stock: planItem.target })}, ${isIncluded ? 'dibeli kali ini' : 'tetap di Rencana'}`}
                  />
                );
              })}
            </View>
          </>
        )}
        {movable.length > 0 && (
          <>
            <View style={{ gap: t.space.xs }}>
              <AppText variant="section" accessibilityRole="header">
                Tidak didapat di belanja lain
              </AppText>
              <AppText variant="caption">Centang untuk membelinya di sini. Produk itu pindah dari belanja asalnya.</AppText>
            </View>
            <View style={{ gap: t.space.sm }}>
              {movable.map(({ item, from }) => {
                const isMoving = moving.has(item.id);
                return (
                  <CheckRow
                    key={item.id}
                    title={item.name}
                    subtitle={`Tidak didapat di ${groupName(from.place)} · Target ${formatStock({ unit: item.unit, stock: item.target })}`}
                    state={isMoving ? 'checked' : 'unchecked'}
                    onToggle={() => toggleIn(setMoving, item.id)}
                    accessibilityLabel={`${item.name}, tidak didapat di ${groupName(from.place)}, ${isMoving ? 'dibeli di sini' : 'tetap di belanja asalnya'}`}
                  />
                );
              })}
            </View>
          </>
        )}
      </ScrollView>
      <View style={[styles.panel, { paddingHorizontal: size.screenGutter, paddingTop: t.panelPad, paddingBottom: insets.bottom + t.panelPad, borderTopWidth: size.line }]}>
        <View style={[contentStyle, { gap: t.space.sm }]}>
          <View style={[styles.row, { gap: t.space.sm }]}>
            <AppText style={styles.flex}>{`${picked.length + moved.length} produk · Estimasi`}</AppText>
            <AppText variant="bodyStrong" num>
              {formatRupiah(estimate.total)}
            </AppText>
          </View>
          <AppButton
            label={target ? 'Tambahkan ke belanja' : 'Mulai Belanja'}
            icon="cart-arrow-right"
            onPress={start}
            disabled={!!problem}
            disabledReason={problem ?? undefined}
            reasonBelow={false}
          />
        </View>
      </View>
    </SafeAreaView>
  );
}

/** Kolom Tempat belanja (teks bebas, tidak wajib). `onFocus`: mengetik di sini = memilih Belanja baru. */
function PlaceField({ place, onChangePlace, onFocus, label = 'Tempat belanja (tidak wajib)' }: { place: string; onChangePlace: (event: string) => void; onFocus?: () => void; label?: string }) {
  return (
    <Field
      label={label}
      value={place}
      placeholder="Contoh: Pasar Induk"
      onChangeText={onChangePlace}
      inputProps={{ maxLength: PLACE_MAX, autoCapitalize: 'words', returnKeyType: 'done', onFocus }}
    />
  );
}

/**
 * Pilihan "Belanja baru" dengan kolom tempat di dalam kartunya (Log Q-244). Tampilan sama dengan pilihan ChoiceList
 * (garis tebal + centang bulat bila terpilih; Klasik timbul bila belum dipilih). Baris judul = tombol pilihan; kolom isian
 * di luar tombol itu (tetap terbaca terpisah oleh pembaca layar), dan menyentuhnya ikut memilih Belanja baru.
 */
function NewGroupOption({ selected, place, onSelect, onChangePlace }: { selected: boolean; place: string; onSelect: () => void; onChangePlace: (text: string) => void }) {
  const { mode, t } = useAppTheme();
  const klasik = mode === 'klasik';
  const borderWidth = selected ? t.border.fieldFocus : t.border.field;
  return (
    <View
      style={[
        {
          gap: t.space.sm,
          padding: t.space.md - (borderWidth - t.border.field),
          borderRadius: t.radius.field,
          borderWidth,
          borderColor: selected ? colors.primary : colors.outline,
          backgroundColor: selected && !klasik ? colors.secondaryContainer : colors.surfaceContainerLowest,
        },
        klasik && raised('neutral', selected),
      ]}
    >
      <Pressable
        accessibilityRole="radio"
        accessibilityState={{ checked: selected }}
        aria-checked={selected}
        accessibilityLabel="Belanja baru di toko lain"
        onPressIn={() => pressFeedback(mode)}
        onPress={onSelect}
        style={[styles.row, { gap: t.space.md, minHeight: size.touchMin }]}
      >
        <Icon name={selected ? 'check-circle' : 'circle-outline'} size={26} color={selected ? colors.primary : colors.outline} />
        <View style={styles.flex}>
          <AppText variant="bodyStrong" style={{ fontFamily: selected ? fonts.bodyBold : fonts.bodySemiBold }}>
            Belanja baru
          </AppText>
          <AppText variant="caption">Di toko lain</AppText>
        </View>
      </Pressable>
      <PlaceField place={place} onChangePlace={onChangePlace} onFocus={onSelect} label="Nama toko (tidak wajib)" />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  panel: { backgroundColor: colors.surfaceContainerLowest, borderTopColor: colors.outlineVariant },
});
