import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppButton } from '@/components/AppButton';
import { AppHeader } from '@/components/AppHeader';
import { AppText } from '@/components/AppText';
import { JumlahField } from '@/components/JumlahField';
import { amountToQty, KeypadFormScroll, useKeypadForm } from '@/components/KeypadForm';
import { contentStyle } from '@/components/layout';
import { noBreak } from '@/components/noBreak';
import { RupiahField } from '@/components/RupiahField';
import { useToast } from '@/components/Toast';
import { useLeaveGuard } from '@/components/useLeaveGuard';
import { useSafeSave } from '@/components/useSafeSave';
import { activeSessions, getShoppingItem, updateShoppingItem, type ShoppingItem } from '@/db/belanja';
import { gramToEntryText, type JumlahEntry } from '@/domain/jumlah';
import { formatStock, type ProductUnit } from '@/domain/produk';
import { lineSaveProblem, noLastPrice } from '@/domain/rencana-belanja';
import { shoppingEditValues } from '@/domain/ubah-belanja';
import { emptyRupiah, rupiahValue, type RupiahEntry } from '@/domain/rupiah';
import { useAppTheme } from '@/theme/ThemeContext';
import { size } from '@/theme/tokens';

type FieldId = 'target' | 'got' | 'cost';

const qtyEntry = (unit: ProductUnit, qty: number): JumlahEntry => ({ text: unit === 'kg' ? gramToEntryText(qty, 'kg') : String(qty), replace: true });
const costEntry = (cost: number | null): RupiahEntry => (cost === null ? emptyRupiah : { text: String(cost), replace: true });

/**
 * Ubah satu produk belanja (Fitur 4 §4.5 Sedang Belanja, §4.6 Riwayat), dibuka dari [Edit] kartu (usulan AI 12/11/2026,
 * Log Q-220: halaman berkeypad, bukan kartu yang berubah menjadi form). Sedang Belanja: Target, Didapat, Total Biaya;
 * Riwayat (selama belum masuk stok): Didapat dan Total Biaya, Target hanya konteks.
 */
export default function UbahBelanjaScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const [item] = useState(() => (id ? getShoppingItem(id) : null));
  const [sedang] = useState(() => !!item && activeSessions().some((session) => session.id === item.sessionId));
  const { t } = useAppTheme();
  if (!item || (!sedang && !item.pending)) {
    return (
      <SafeAreaView style={[styles.flex, { backgroundColor: t.screenBackground }]} edges={['left', 'right']}>
        <AppHeader title="Ubah Belanja" onBack={() => router.back()} />
        <View style={[contentStyle, { padding: size.screenGutter, gap: t.space.md }]}>
          <AppText>Data belanja ini sudah tidak bisa diubah (sudah masuk stok, atau sudah berubah di halaman lain).</AppText>
          <AppButton label="Kembali" variant="secondary" onPress={() => router.back()} />
        </View>
      </SafeAreaView>
    );
  }
  return <EditForm item={item} sedang={sedang} />;
}

function EditForm({ item, sedang }: { item: ShoppingItem; sedang: boolean }) {
  const { t } = useAppTheme();
  const toast = useToast();
  const safeSave = useSafeSave();
  const unit = item.unit;
  const qtyUnit = unit === 'kg' ? 'kg' : 'pcs';
  const form = useKeypadForm<FieldId>({
    target: { entry: qtyEntry(unit, item.target), unit: qtyUnit },
    got: { entry: qtyEntry(unit, item.got), unit: qtyUnit },
    cost: { entry: costEntry(item.cost), unit: 'rupiah' },
  });
  /*
   * "Otomatis sampai diubah manual" (§4.5): Didapat ikut Target dan Total Biaya ikut Didapat, sampai kolomnya diubah sendiri.
   * Teks saat kolom dibuka dicatat (`seeded`); kolom dianggap diubah manual hanya bila ketikannya berbeda dari teks itu, jadi
   * membuka keypad tanpa mengubah angka tidak menghentikan perhitungan otomatis.
   */
  const [seeded, setSeeded] = useState<{ got: string | null; cost: string | null }>({ got: null, cost: null });
  const a = form.amounts;
  // Aturannya di domain/ubah-belanja.ts (teruji); di sini isian kolom diubah menjadi angka
  const { target, got, gotManual, cost, costManual, autoGot, autoCost } = shoppingEditValues({
    unit,
    saved: item,
    isActiveSession: sedang,
    targetInput: amountToQty(unit, a.target),
    gotInput: amountToQty(unit, a.got),
    isGotEdited: seeded.got !== null && a.got.entry.text !== seeded.got,
    costInput: a.cost.entry.text === '' ? null : rupiahValue(a.cost.entry.text),
    isCostEdited: seeded.cost !== null && a.cost.entry.text !== seeded.cost,
  });
  const fromEstimate = noLastPrice(item.lastPrice);
  const problem = lineSaveProblem({ target, got });
  const changed = target !== item.target || got !== item.got || cost !== item.cost;
  const leave = useLeaveGuard(changed, 'Perubahan belanja ini belum disimpan dan akan hilang.');

  // Kolom yang masih otomatis menampilkan angka otomatisnya; saat dibuka, angka itu menjadi isian awal keypad
  const gotShown = gotManual || form.active === 'got' ? a.got.entry : qtyEntry(unit, autoGot);
  const costShown = costManual || form.active === 'cost' ? a.cost.entry : costEntry(autoCost);
  const openSeeded = (field: 'got' | 'cost') => {
    const text = field === 'got' ? qtyEntry(unit, got).text : costEntry(cost).text;
    if (!(field === 'got' ? gotManual : costManual)) {
      form.setAmounts((cur) => ({ ...cur, [field]: { ...cur[field], entry: { text, replace: true } } }));
      setSeeded((current) => ({ ...current, [field]: text }));
    }
    form.open(field);
  };

  const save = () => {
    form.close();
    if (problem) {
      toast.show(noBreak(problem), 'error');
      return;
    }
    const saveResult = safeSave(() => updateShoppingItem(item.id, { ...(sedang ? { target } : {}), got, gotManual, cost, costManual }), 'belanja');
    if (!saveResult) return;
    if (!saveResult.ok) {
      toast.show(noBreak(saveResult.message), 'error');
      router.back();
      return;
    }
    toast.show(noBreak(`${item.name} disimpan.`), 'success');
    leave.leaveAfterSave();
  };

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: t.screenBackground }]} edges={['left', 'right', 'bottom']}>
      <AppHeader title="Ubah Belanja" onBack={() => router.back()} />
      {/* [Simpan] di bawah isian terakhir, berjarak tepi layar (sama dengan Tambah ke Rencana Belanja, pemilik 14/11/2026) */}
      <KeypadFormScroll form={form}>
        <View style={[contentStyle, { padding: size.screenGutter, gap: t.space.lg }]}>
          <AppText variant="section">{item.name}</AppText>
          {sedang ? (
            <View ref={form.fieldRef('target')}>
              <JumlahField label="Target" required {...form.fieldProps('target')} />
            </View>
          ) : (
            <View style={[styles.row, { gap: t.space.sm }]}>
              <AppText style={styles.flex}>Target</AppText>
              <AppText num>{formatStock({ unit, stock: item.target })}</AppText>
            </View>
          )}
          <View ref={form.fieldRef('got')}>
            <JumlahField
              label="Didapat"
              required
              {...form.fieldProps('got')}
              entry={gotShown}
              onPress={() => openSeeded('got')}
              message={gotManual ? undefined : sedang ? 'Ikut Target sampai diubah sendiri.' : undefined}
            />
          </View>
          <View ref={form.fieldRef('cost')}>
            <RupiahField
              label="Total Biaya Pembelian"
              // Pengingat menyesuaikan dengan nota belanja, juga di Modern (pemilik 21/11/2026, Log Q-347 butir 3)
              messageAlways
              {...form.rupiahProps('cost')}
              entry={costShown}
              onPress={() => openSeeded('cost')}
              message={costManual ? (autoCost === null ? 'Belum ada harga beli sebelumnya, isi sesuai nota belanja.' : undefined) : fromEstimate
                    ? 'Perkiraan dari Didapat × Perkiraan Harga Beli. Ubah sesuai nota belanja.'
                    : 'Dihitung dari Didapat × Harga Beli Terakhir sampai diubah sendiri.'}
            />
          </View>
          <AppButton label="Simpan" icon="check" onPress={save} />
        </View>
      </KeypadFormScroll>
      {/* Dialog "Keluar tanpa menyimpan?" (sebelumnya tidak dipasang: Kembali dicegah tanpa penjelasan) */}
      {leave.dialog}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
});

