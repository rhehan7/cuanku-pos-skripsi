import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { PageList } from '@/components/PageList';
import { AppButton } from '@/components/AppButton';
import { AppHeader } from '@/components/AppHeader';
import { AppText } from '@/components/AppText';
import { CheckRow } from '@/components/CheckRow';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { contentStyle } from '@/components/layout';
import { noBreak } from '@/components/noBreak';
import { useToast } from '@/components/Toast';
import { useSafeSave } from '@/components/useSafeSave';
import { historySessions, stockAllFromHistory } from '@/db/belanja';
import { getProduct } from '@/db/produk';
import { formatStock } from '@/domain/produk';
import { chainBulkPreviews, groupName } from '@/domain/rencana-belanja';
import { formatRupiah } from '@/domain/rupiah';
import { useAppTheme } from '@/theme/ThemeContext';
import { colors, size } from '@/theme/tokens';

/** Satu nilai utuh di satu baris (spasi tak-terputus), mis. "10 kg 200 gram"; baris tetap boleh turun di sekitar "→". */
const whole = (text: string) => text.replace(/ /g, ' ');

/**
 * Produk belum masuk stok dari satu kegiatan (`sesi` = id), atau dari semua kegiatan (`sesi=semua`, Log Q-241), beserta
 * keadaan produknya saat halaman dibuka (dibaca sekali). `from` = nama kelompok asal, ditulis bila dari semua kegiatan.
 */
function loadRows(sessionId: string | undefined) {
  const all = sessionId === ALL;
  const sessions = historySessions().filter((session) => all || session.id === sessionId);
  const items = sessions.flatMap((session) => session.items.filter((i) => !i.inStock).map((item) => ({ item, from: all ? groupName(session.place) : null })));
  const products = new Map(items.map(({ item }) => [item.productId, getProduct(item.productId)]));
  return { items, productOf: (id: string) => products.get(id) ?? null };
}

/** `?sesi=semua`: semua kegiatan di Riwayat (tombol atas tab Riwayat, Log Q-241). */
const ALL = 'semua';

/**
 * Pratinjau [Masukkan semua ke stok] (Log Q-219): setiap produk kegiatan yang belum masuk stok dengan centang (bawaan
 * semua), Didapat, Total Biaya, Stok sebelum → sesudah, Harga Modal sebelum → sesudah, ⚠ bila harga beli per satuan di
 * atas Harga Jual. Disimpan dalam satu transaksi lewat jalur yang sama dengan [Sesuaikan Stok] per produk; yang belum
 * punya Total Biaya tidak bisa dicentang (dijelaskan saat ditekan). `?sesi=semua` (Log Q-241): dari semua kegiatan
 * sekaligus, setiap baris menyebut kelompok asalnya; produk yang sama di beberapa kegiatan dihitung berantai.
 */
export default function MasukkanStokScreen() {
  const { t } = useAppTheme();
  const toast = useToast();
  const safeSave = useSafeSave();
  const insets = useSafeAreaInsets();
  const { sesi } = useLocalSearchParams<{ sesi?: string }>();
  const [loaded] = useState(() => loadRows(sesi));
  // Bawaan: semua yang punya Total Biaya dan produknya masih ada
  const [picked, setPicked] = useState(() => new Set(loaded.items.filter(({ item }) => item.cost !== null && loaded.productOf(item.productId)).map(({ item }) => item.id)));
  const [ask, setAsk] = useState(false);
  // Pratinjau dihitung ulang saat centang berubah: produk yang sama berantai hanya lewat baris yang dicentang
  const previews = chainBulkPreviews(
    loaded.items.map(({ item }) => ({ productId: item.productId, qty: item.got, cost: item.cost, picked: picked.has(item.id) })),
    loaded.productOf,
  );
  const rows = loaded.items.map((item, index) => ({ ...item, preview: previews[index] }));
  const chosen = rows.filter((row) => picked.has(row.item.id));
  const warned = chosen.filter((row) => row.preview?.aboveSellPrice).length;

  const toggle = (id: string) =>
    setPicked((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const save = () => {
    setAsk(false);
    const saveResult = safeSave(() => stockAllFromHistory(chosen.map((row) => row.item.id)), 'stok');
    if (!saveResult) return;
    if (!saveResult.ok) {
      // Tidak ada yang tersimpan (satu transaksi): dijelaskan, lalu kembali supaya daftar terbaru terlihat
      toast.show(noBreak(saveResult.message), 'error');
      router.back();
      return;
    }
    toast.show(`${saveResult.count} produk dimasukkan ke stok.`, 'success');
    router.back();
  };

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: t.screenBackground }]} edges={['left', 'right']}>
      <AppHeader title="Masukkan ke Stok" onBack={() => router.back()} />
      <PageList
        data={rows}
        keyExtractor={(row) => row.item.id}
        initialNumToRender={6}
        contentContainerStyle={[contentStyle, { padding: size.screenGutter, gap: t.space.md }]}
        ListHeaderComponent={<AppText color="onSurfaceVariant">Periksa angka sebelum → sesudah. Hasilnya sama dengan Sesuaikan Stok per produk.</AppText>}
        ListEmptyComponent={<AppText>{sesi === ALL ? 'Semua produk belanja sudah masuk stok.' : 'Semua produk belanja ini sudah masuk stok.'}</AppText>}
        renderItem={({ item: row }) => {
          const { item, preview } = row;
          const qty = (amount: number) => formatStock({ unit: item.unit, stock: amount });
          const cost = (amount: number | null) => (amount === null ? '—' : formatRupiah(amount));
          return (
            <CheckRow
              title={item.name}
              subtitle={`${row.from ? `${row.from} · ` : ''}Didapat ${qty(item.got)} · Total Biaya ${item.cost === null ? '—' : formatRupiah(item.cost)}`}
              state={picked.has(item.id) ? 'checked' : 'unchecked'}
              onToggle={preview ? () => toggle(item.id) : null}
              disabledReason={preview ? undefined : `Total Biaya ${item.name} belum diisi. Isi dulu lewat Edit di Riwayat Belanja.`}
              accessibilityLabel={`${item.name}, ${picked.has(item.id) ? 'dipilih' : 'tidak dipilih'}`}
              trailing={
                preview && (
                  // Lebar penuh: wadah keterangan CheckRow tersusun mendatar, tanpa ini teks panjang tidak turun baris
                  <View style={styles.preview}>
                    {/* Setiap angka utuh ("4 kg 200 gram" tidak terpatah), tetapi baris boleh turun sebelum/sesudah "→" di layar sempit */}
                    <AppText color="onSurfaceVariant">Stok:</AppText>
                    <AppText num>{`${whole(qty(preview.stockBefore))} → ${whole(qty(preview.stockAfter))}`}</AppText>
                    <AppText color="onSurfaceVariant">Harga Modal:</AppText>
                    <AppText num>{`${whole(cost(preview.costBefore))} → ${whole(cost(preview.costAfter))}`}</AppText>
                    {preview.aboveSellPrice && <AppText color="error">⚠ Harga beli per satuan lebih mahal dari Harga Jual.</AppText>}
                  </View>
                )
              }
            />
          );
        }}
      />
      <View style={[styles.panel, { paddingHorizontal: size.screenGutter, paddingTop: t.space.md, paddingBottom: insets.bottom + t.space.md, borderTopWidth: size.line }]}>
        <View style={contentStyle}>
          <AppButton
            label={`Masukkan ${chosen.length} produk ke stok`}
            icon="check"
            disabled={!chosen.length}
            disabledReason="Centang minimal satu produk."
            reasonBelow={false}
            onPress={() => setAsk(true)}
          />
        </View>
      </View>
      {ask && (
        <ConfirmDialog visible title={`Masukkan ${chosen.length} produk ke stok?`} confirmLabel="Masukkan" cancelLabel="Kembali" onConfirm={save} onCancel={() => setAsk(false)}>
          <AppText>Stok dan Harga Modal berubah seperti di daftar. Uang Keluar tercatat per produk dengan tanggal selesai belanja.</AppText>
          {warned > 0 && <AppText color="error">{`${warned} produk harga belinya lebih mahal dari Harga Jual. Pastikan angkanya benar.`}</AppText>}
        </ConfirmDialog>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  preview: { width: '100%', gap: 2 },
  panel: { backgroundColor: colors.surfaceContainerLowest, borderTopColor: colors.outlineVariant },
});
