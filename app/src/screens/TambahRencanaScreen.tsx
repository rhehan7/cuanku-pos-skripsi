import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppButton } from '@/components/AppButton';
import { AppHeader } from '@/components/AppHeader';
import { AppText } from '@/components/AppText';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { JumlahField } from '@/components/JumlahField';
import { type Amount, amountToQty, KeypadFormScroll, useKeypadForm } from '@/components/KeypadForm';
import { contentStyle, infoBoxStyle } from '@/components/layout';
import { noBreak } from '@/components/noBreak';
import { PickerField } from '@/components/PickerField';
import { RupiahField } from '@/components/RupiahField';
import { useToast } from '@/components/Toast';
import { useLeaveGuard } from '@/components/useLeaveGuard';
import { useSafeSave } from '@/components/useSafeSave';
import { addToPlan, listPlan, shoppingGroupsFor, shoppingPlaceMap, updatePlanItem } from '@/db/belanja';
import { getProduct, listProducts } from '@/db/produk';
import { emptyEntry, gramToEntryText } from '@/domain/jumlah';
import { formatStock, sortByName, stockStatus, suggestedTarget, type ProductUnit } from '@/domain/produk';
import { addAgainQuestion, noLastPrice, planBlock, planEstimate, targetProblem } from '@/domain/rencana-belanja';
import { emptyRupiah, formatRupiah, rupiahValue } from '@/domain/rupiah';
import { useAppTheme } from '@/theme/ThemeContext';
import { size } from '@/theme/tokens';

/** Isian Target awal: kosong, atau `qty` (pcs / gram) dalam satuan produknya. */
const targetAmount = (unit: ProductUnit, qty: number | null): Amount =>
  unit === 'kg' ? { entry: qty ? { text: gramToEntryText(qty, 'kg'), replace: true } : emptyEntry, unit: 'kg' } : { entry: qty ? { text: String(qty), replace: true } : emptyEntry, unit: 'pcs' };

/**
 * R-02 Tambah / Edit Rencana Belanja (Fitur 4 §4.3), sebagai halaman (usulan AI 12/11/2026, Log Q-220: pilihan produk +
 * 4 baris informasi + Target + Keypad Jumlah tidak muat di lembar bawah di HP 360×800; polanya sama dengan form produk).
 * `id` = ubah Target item Rencana (produk terkunci); tanpa `id` = tambah: `produk` = produk dari daftar Pilih produk
 * (R-02a, Log Q-328; terkunci, setelah [Simpan] kembali ke daftar); tanpa `produk` = kolom Produk + lembar Pilih produk
 * (versi sebelum Q-328, kini hanya pembanding UAT R-02).
 * Data produk hanya dibaca (bukan tempat mengubah produk); memakai Harga Beli Terakhir, bukan Harga Modal (§4.3).
 */
export default function TambahRencanaScreen() {
  const { t } = useAppTheme();
  const toast = useToast();
  const safeSave = useSafeSave();
  const params = useLocalSearchParams<{ id?: string; produk?: string }>();
  const [editing] = useState(() => (params.id ? (listPlan().find((planItem) => planItem.id === params.id) ?? null) : null));
  const [productId, setProductId] = useState<string | null>(editing?.productId ?? params.produk ?? null);
  const product = productId ? getProduct(productId) : null;
  const form = useKeypadForm<'target' | 'harga'>({
    target: targetAmount(product?.unit ?? 'pcs', editing?.target ?? (product ? suggestedTarget(product) : null)),
    harga: { entry: editing?.estimatedPrice ? { text: String(editing.estimatedPrice), replace: true } : emptyRupiah, unit: 'rupiah' },
  });
  const [submitted, setSubmitted] = useState(false);
  // Pilihan produk: yang aktif, urut nama; yang sudah ada di Rencana tidak bisa dipilih lagi (anti-duplikasi §4.1). Yang
  // sedang dibelanjakan / belum masuk stok BOLEH dipilih (mis. dibeli juga di toko lain), ditandai di keterangannya dan
  // ditanya dulu saat disimpan (pemilik 19/11/2026, Log Q-312 B; Stok Menipis tetap mencegah, Log Q-305).
  // Badge Menipis / Habis (pemilik 14/11/2026): produk yang perlu dibeli terlihat tanpa membuka tab Stok Menipis dulu;
  // Tersedia tanpa badge supaya yang perlu diperhatikan menonjol
  const [choices] = useState(() => {
    const places = shoppingPlaceMap();
    return sortByName(listProducts()).map((product) => {
      const status = stockStatus(product);
      return {
        value: product.id,
        label: product.name,
        description: `Stok ${formatStock(product)}${(places[product.id] ?? []).includes('sedang') ? ' · Sedang dibelanjakan' : (places[product.id] ?? []).includes('riwayat') ? ' · Sudah dibeli, belum masuk stok' : ''}`,
        badge: status === 'available' ? undefined : status,
        disabled: (places[product.id] ?? []).includes('rencana') ? planBlock(['rencana'])?.reason : undefined,
      };
    });
  });

  const unit = product?.unit ?? 'pcs';
  const amt = form.amounts.target;
  const target = amountToQty(unit, amt);
  const suggested = product ? suggestedTarget(product) : null;
  // Perkiraan Harga Beli (Log Q-225): hanya untuk produk tanpa Harga Beli Terakhir, diisi user sendiri, tidak wajib
  const askPrice = !!product && noLastPrice(product.lastPurchasePrice);
  const estimatedPrice = askPrice ? rupiahValue(form.amounts.harga.entry.text) || null : null;
  const estimate = product ? planEstimate(unit, target ?? 0, product.lastPurchasePrice, estimatedPrice) : null;
  const problem = !product ? 'Pilih produk dulu.' : targetProblem(target);
  // Produk dari daftar Pilih produk (R-02a, Log Q-328) terkunci, seperti saat mengubah item Rencana
  const lockedName = editing?.name ?? (params.produk ? (product?.name ?? null) : null);
  // Target awal (Minimum Disarankan) dicatat, supaya keluar tanpa mengubah apa pun tidak ditanya "Keluar tanpa menyimpan?"
  const [startTarget] = useState(target);
  const dirty = editing
    ? target !== editing.target || estimatedPrice !== editing.estimatedPrice
    : params.produk
      ? target !== startTarget || estimatedPrice !== null
      : !!productId || amt.entry.text !== '';
  const leave = useLeaveGuard(dirty, 'Isian Rencana Belanja ini belum disimpan dan akan hilang.');

  const choose = (id: string) => {
    setProductId(id);
    const pickedProduct = getProduct(id);
    // Target langsung terisi Minimum Disarankan (Log Q-206), tetap bisa diubah; perkiraan harga produk lain dikosongkan
    if (pickedProduct) form.setAmounts({ target: targetAmount(pickedProduct.unit, suggestedTarget(pickedProduct)), harga: { entry: emptyRupiah, unit: 'rupiah' } });
  };

  // Dialog "Tetap tambahkan?" untuk produk yang sedang dibelanjakan / belum masuk stok (Log Q-312 B)
  const [askAgain, setAskAgain] = useState<{ title: string; body: string } | null>(null);
  const save = (confirmed = false) => {
    form.close();
    setSubmitted(true);
    if (problem || !product) {
      toast.show(noBreak(problem ?? 'Pilih produk dulu.'), 'error');
      return;
    }
    if (!editing && !confirmed) {
      const question = addAgainQuestion(product.name, shoppingGroupsFor(product.id));
      if (question) {
        setAskAgain(question);
        return;
      }
    }
    const saveResult = safeSave(
      () =>
        editing
          ? updatePlanItem(editing.id, target, estimatedPrice)
          : addToPlan([{ productId: product.id, target, estimatedPrice }], { allowBought: confirmed }) > 0
            ? ({ ok: true } as const)
            : ({ ok: false, message: `${product.name} sudah ada di Rencana Belanja.` } as const),
      'Rencana Belanja',
    );
    if (!saveResult) return;
    if (!saveResult.ok) {
      toast.show(noBreak(saveResult.message), 'error');
      return;
    }
    toast.show(noBreak(editing ? `Target ${product.name} diubah.` : `${product.name} ditambahkan ke Rencana Belanja.`), 'success');
    leave.leaveAfterSave();
  };

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: t.screenBackground }]} edges={['left', 'right', 'bottom']}>
      <AppHeader title={editing ? 'Edit Rencana Belanja' : 'Tambah ke Rencana Belanja'} onBack={() => router.back()} />
      {/* [Simpan] di bawah isian terakhir, berjarak tepi layar (bukan menempel di bawah layar; pemilik 14/11/2026, sama dengan
          Sesuaikan Stok): form ini pendek, jadi tombol tetap dekat dengan isian yang baru diisi */}
      <KeypadFormScroll form={form}>
        <View style={[contentStyle, { padding: size.screenGutter, gap: t.space.lg }]}>
          {lockedName ? (
            <View style={{ gap: t.space.xs }}>
              <AppText variant="bodyStrong">Produk</AppText>
              <AppText>{lockedName}</AppText>
            </View>
          ) : (
            <PickerField<string>
              label="Produk"
              required
              placeholder="Pilih produk"
              sheetTitle="Pilih produk"
              options={choices}
              value={productId}
              onChange={choose}
              // Ringkas (pemilik 14/11/2026): "Kopi … sudah ada di Rencana Belanja. …", tanpa "belum bisa dipilih"
              // Nama produk + alasannya sesuai tempatnya di alur belanja (Log Q-305), mis. "Kopi sedang dibelanjakan. Lihat …"
              disabledText={(name, reason) => `${name} ${reason.charAt(0).toLowerCase()}${reason.slice(1)}`}
              error={submitted && !product ? 'Pilih produk dulu.' : undefined}
              search={{
                placeholder: 'Cari nama produk',
                show: (total) => total > 8,
                filter: (opts, query) => opts.filter((option) => option.label.toLowerCase().includes(query.trim().toLowerCase())),
                empty: (query) => (query ? `Tidak ada produk bernama “${query.trim()}”.` : 'Belum ada produk. Tambahkan dulu di Kelola Produk & Stok.'),
              }}
            />
          )}
          {product && (
            <View style={[infoBoxStyle, { borderRadius: t.radius.card, padding: t.space.md, gap: t.space.sm }]}>
              <InfoRow label="Stok Saat Ini" value={formatStock(product)} />
              <InfoRow label="Stok Minimum" value={formatStock({ unit, stock: product.minStock })} />
              <InfoRow label="Minimum Disarankan" value={suggested === null ? '—' : formatStock({ unit, stock: suggested })} />
              <InfoRow label="Harga Beli Terakhir" value={product.lastPurchasePrice === null ? '—' : `${formatRupiah(product.lastPurchasePrice)}/${unit}`} />
            </View>
          )}
          {product && (
            <View ref={form.fieldRef('target')}>
              <JumlahField label="Target" required {...form.fieldProps('target')} error={submitted && !!targetProblem(target)} message={submitted ? (targetProblem(target) ?? undefined) : undefined} />
            </View>
          )}
          {askPrice && (
            <View ref={form.fieldRef('harga')}>
              <RupiahField
                label="Perkiraan Harga Beli"
                suffix={`/${unit}`}
                // Menjelaskan kenapa kolom ini muncul, juga di Modern (pemilik 21/11/2026, Log Q-347 butir 4)
                messageAlways
                {...form.rupiahProps('harga')}
                message="Produk ini belum punya harga beli. Isi perkiraan sendiri (tidak wajib) untuk Estimasi Biaya dan Total Biaya awal saat belanja."
              />
            </View>
          )}
          {estimate && (
            <InfoRow label="Estimasi Biaya" value={estimate.cost === null ? '— (belum ada harga beli)' : `${formatRupiah(estimate.cost)}${estimate.guessed ? ' (perkiraan)' : ''}`} strong />
          )}
          <AppButton label="Simpan" icon="check" onPress={() => save()} />
        </View>
      </KeypadFormScroll>
      {/* Dialog "Keluar tanpa menyimpan?": tanpa ini Kembali dicegah tetapi tidak ada yang tampil (bug pemilik 14/11/2026) */}
      {leave.dialog}
      {askAgain && (
        <ConfirmDialog
          visible
          title={askAgain.title}
          confirmLabel="Tetap tambahkan"
          onCancel={() => setAskAgain(null)}
          onConfirm={() => {
            setAskAgain(null);
            save(true);
          }}
        >
          <AppText>{noBreak(askAgain.body)}</AppText>
        </ConfirmDialog>
      )}
    </SafeAreaView>
  );
}

function InfoRow({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  const { t } = useAppTheme();
  return (
    <View style={[styles.row, { gap: t.space.sm }]}>
      <AppText style={styles.flex}>{label}</AppText>
      <AppText variant={strong ? 'bodyStrong' : 'body'} num>
        {noBreak(value)}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
});
