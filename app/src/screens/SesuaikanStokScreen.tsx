import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { preview } from '@/build/preview';
import { AppButton } from '@/components/AppButton';
import { AppHeader } from '@/components/AppHeader';
import { AppText } from '@/components/AppText';
import { ChoiceList } from '@/components/ChoiceList';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Field } from '@/components/Field';
import { noBreak } from '@/components/noBreak';
import { JumlahField } from '@/components/JumlahField';
import { amountToQty, KeypadFormScroll, useKeypadForm } from '@/components/KeypadForm';
import { PickerField } from '@/components/PickerField';
import { ProductMissing } from '@/components/ProductMissing';
import { RupiahField } from '@/components/RupiahField';
import { Segmented } from '@/components/Segmented';
import { useToast } from '@/components/Toast';
import { InfoRow, LockedRow, Summary } from '@/components/AdjustStockParts';
import { useLeaveGuard } from '@/components/useLeaveGuard';
import { pendingPurchases } from '@/db/belanja';
import { adjustStock } from '@/db/stok';
import { getProduct, listProducts } from '@/db/produk';
import { loadQris } from '@/db/pengaturan';
import { belowCostMessage, extremeBuyPrice, isBelowCost } from '@/domain/harga';
import { formatRupiahPecahan } from '@/domain/harga-paket';
import { emptyEntry } from '@/domain/jumlah';
import { averageCostRoundingNote } from '@/domain/pembulatan-modal';
import { formatStock, sortByName } from '@/domain/produk';
import type { StoredProduct } from '@/domain/produk-edit';
import { emptyRupiah, formatRupiah, rupiahValue } from '@/domain/rupiah';
import {
  adjustErrors,
  adjustedState,
  adjustSummary,
  notePlaceholder,
  REASON_HINT,
  REASON_LABEL,
  REASONS,
  reasonBlocked,
  shortDate,
  unitCost,
  type AdjustDirection,
  type AdjustDraft,
  type AdjustReason,
  type PendingPurchase,
} from '@/domain/sesuaikan-stok';
import { useAppTheme } from '@/theme/ThemeContext';
import { size } from '@/theme/tokens';
import { useOwnerPin } from '@/components/useOwnerPin';
import { useSafeSave } from '@/components/useSafeSave';

type FieldId = 'jumlah' | 'biaya';

/**
 * P-09 / P-10 Sesuaikan Stok (Fitur 1 §1.8), dibuka dari Edit Produk [Sesuaikan Stok] dan dari dialog Hapus Produk
 * [Buka Sesuaikan Stok] (`/p09?id=…`). Tanpa id (Pratinjau): produk pertama di HP ini.
 * `belanja=<id item>`: pintu B dari Riwayat Belanja [Sesuaikan Stok], langsung mode Riwayat untuk belanja itu (P-10).
 * Belanja tertunda produk ini (P-08 Dialog Input Data, P-11) dibaca dari Riwayat Belanja (Fitur 4, Log Q-219).
 * Pratinjau: `contoh=1` memakai belanja contoh yang tertunda; `riwayat=1` langsung mode Riwayat dengan belanja contoh;
 * `manual=1` melewati P-08.
 */
export default function SesuaikanStokScreen() {
  const { id, contoh, riwayat, manual, belanja } = useLocalSearchParams<{ id?: string; contoh?: string; riwayat?: string; manual?: string; belanja?: string }>();
  const [product] = useState(() => {
    const target = id ?? sortByName(listProducts())[0]?.id;
    return target ? getProduct(target) : null;
  });
  // Dibaca sekali saat halaman dibuka; disimpan ulang dicek lagi di database (writeAdjustment), jadi tidak bisa ganda
  const [real] = useState(() => (product ? pendingPurchases(product.id) : []));
  if (!product) return <ProductMissing title="Sesuaikan Stok" emptyHint="Tambahkan produk dulu di Kelola Produk & Stok, lalu buka Edit Produk → Sesuaikan Stok." hasId={!!id} />;
  const example = !!(contoh || riwayat);
  // Belanja contoh hanya ada di varian pengembangan (`preview`); di UAT/pilot selalu belanja sungguhan
  const pending = example ? (preview?.examplePurchases(product.unit) ?? real) : real;
  const opened = riwayat ? pending[0] : belanja ? (pending.find((purchase) => purchase.id === belanja) ?? null) : null;
  return <AdjustForm product={product} pending={pending} example={example} openRiwayat={opened} skipInput={!!manual} goneBelanja={!!belanja && !opened && !example} />;
}

function AdjustForm({
  product,
  pending,
  example,
  openRiwayat,
  skipInput,
  goneBelanja,
}: {
  product: StoredProduct;
  pending: PendingPurchase[];
  example: boolean;
  openRiwayat: PendingPurchase | null;
  skipInput: boolean;
  /** Dibuka dari Riwayat Belanja, tetapi belanjanya sudah masuk stok / berubah: dijelaskan, form tetap mode Manual. */
  goneBelanja: boolean;
}) {
  const { mode, t } = useAppTheme();
  const toast = useToast();
  // Penyimpanan gagal (mis. memori HP penuh) → dijelaskan, isian tetap (Log Q-101 f)
  const safeSave = useSafeSave();
  // Mengurangi stok (rusak, hilang, koreksi kurang, lainnya) meminta PIN pemilik bila menyala (Log Q-172)
  const pin = useOwnerPin();
  const unit = product.unit;
  const per = `/${unit}`;
  const form = useKeypadForm<FieldId>({ jumlah: { entry: emptyEntry, unit: unit === 'kg' ? 'kg' : 'pcs' }, biaya: { entry: emptyRupiah, unit: 'rupiah' } });
  // Belanja dari Riwayat yang sedang dipakai (mode Riwayat, P-10); null = mode Manual (P-09)
  const [source, setSource] = useState<PendingPurchase | null>(openRiwayat);
  const [direction, setDirection] = useState<AdjustDirection>('tambah');
  const [reason, setReason] = useState<AdjustReason | null>(null);
  // Keterangan Barang Masuk dari belanja terisi nama tempat belanjanya, tetap bisa diubah (pemilik 17/11/2026, Log Q-262)
  const [note, setNote] = useState(openRiwayat?.place ?? '');
  // "Dibayar dari" Barang Masuk mode Manual (Log Q-319): bawaan Kas Tunai; pilihan hanya tampil bila toko memakai QRIS
  // (gambar QRIS sudah diatur). Mode Riwayat memakai pilihan saat [Selesaikan Belanja]
  const [cashAccount, setCashAccount] = useState<'TUNAI' | 'QRIS'>('TUNAI');
  const [usesQris] = useState(() => loadQris() !== null);
  // Keterangan yang diisi otomatis (nama toko) bukan isian user: tidak membuat Kembali bertanya "Keluar tanpa menyimpan?"
  const [autoNote, setAutoNote] = useState(openRiwayat?.place ?? '');
  const [submitted, setSubmitted] = useState(false);
  // P-08 Dialog Input Data: hanya bila ada belanja tertunda dan halaman tidak dibuka langsung di mode Riwayat (§1.8)
  const [inputDialog, setInputDialog] = useState(pending.length > 0 && !openRiwayat && !skipInput && !goneBelanja);
  // Dibuka dari Riwayat Belanja tetapi belanjanya sudah tidak tertunda: dijelaskan sekali saat halaman dibuka
  useEffect(() => {
    if (goneBelanja) toast.show('Belanja itu sudah masuk stok atau sudah berubah. Stok bisa disesuaikan manual di sini.', 'info');
  }, [goneBelanja, toast]);
  const [inputChoice, setInputChoice] = useState('');
  // P-11: belanja tertunda yang jumlahnya sama dengan isian Barang Masuk manual, ditanyakan saat simpan (Log Q-77 b)
  const [sameDialog, setSameDialog] = useState<PendingPurchase[] | null>(null);
  const [sameChoice, setSameChoice] = useState('');

  const amt = form.amounts;
  const qtyManual = amountToQty(unit, amt.jumlah);
  // Mode Riwayat: Jenis, Jumlah, Alasan, dan Total Biaya dari belanja dan terkunci (§1.8 Form mode Riwayat)
  const draft: AdjustDraft = source
    ? { direction: 'tambah', qty: source.qty, reason: 'BARANG_MASUK', totalCost: source.totalCost, note }
    : { direction, qty: qtyManual, reason, totalCost: rupiahValue(amt.biaya.entry.text), note };
  const errors = submitted ? adjustErrors(product, draft) : {};
  const masuk = draft.reason === 'BARANG_MASUK' && draft.direction === 'tambah';
  const cost = unitCost(unit, draft.qty, draft.totalCost);
  /*
   * Barang Masuk manual: Harga Beli/Satuan lebih mahal dari Harga Jual → error merah di Total Biaya + konfirmasi saat simpan
   * (C.5, kasus "Barang Masuk / Sesuaikan Stok mode Manual"; terlewat saat P-09 dibuat, ditemukan pemilik 04/11/2026).
   * Selama Jumlah masih diketik pesan ditahan: jumlah yang baru sebagian membuat harga per satuan sementara terlalu mahal.
   */
  const rugi = !source && masuk && cost !== null && isBelowCost(product.price, cost);
  const rugiShown = rugi && form.active !== 'jumlah';
  const [confirmRugi, setConfirmRugi] = useState(false);
  // Harga Beli/Satuan jauh berbeda (10 kali lipat) dari Harga Beli Terakhir: kemungkinan salah ketik angka nol (Log Q-101 e)
  const extreme = !source && masuk && cost !== null ? extremeBuyPrice(product.lastPurchasePrice, Math.round(cost), per) : null;
  const [confirmExtreme, setConfirmExtreme] = useState(false);
  const summary = adjustSummary(product, draft);
  // Harga Modal sesudah penyesuaian tidak bulat → ditulis dari angka berapa dibulatkan (Q-87 no.2, Log Q-334)
  const roundingNote = averageCostRoundingNote(adjustedState(product, draft));
  // Data belanja (mode Riwayat) tidak dihitung sebagai isian: keluar tanpa simpan tidak menghilangkan apa pun, belanjanya
  // tetap tertunda di Riwayat Belanja. Jadi Kembali langsung kembali, kecuali user sudah mengetik Keterangan (12/11/2026)
  const dirty = !!(reason || note.trim() !== autoNote.trim() || amt.jumlah.entry.text || amt.biaya.entry.text);
  const leave = useLeaveGuard(dirty, 'Penyesuaian stok ini belum disimpan dan akan hilang.');

  const changeDirection = (to: AdjustDirection) => {
    if (to === direction) return;
    setDirection(to);
    // Alasan dan Total Biaya dikosongkan setiap Jenis diganti (pemilik 03/11/2026): Koreksi Stok / Lainnya ada di kedua Jenis
    // tetapi artinya berlawanan, dan bisa saja terkunci di Jenis yang baru. Jumlah dan Keterangan tetap
    setReason(null);
    form.setAmounts((a) => ({ ...a, biaya: { entry: emptyRupiah, unit: 'rupiah' } }));
  };
  // Stok 0: tidak ada yang bisa dikurangi, jadi pilihan Kurang dikunci sejak awal (pemilik 03/11/2026)
  const noStock = product.stock <= 0;
  // Tanpa "Gunakan Tambah" (pemilik 03/11/2026): user yang ingin mengurangi bisa mengira Tambah juga mengurangi
  const kurangLocked = 'Stok saat ini 0, jadi tidak ada yang bisa dikurangi.';

  const applyRiwayat = (purchase: PendingPurchase) => {
    form.close();
    setSource(purchase);
    // Keterangan yang masih kosong diisi tempat belanjanya (Log Q-262); yang sudah diketik user tidak ditimpa
    if (purchase.place && !note.trim()) {
      setNote(purchase.place);
      setAutoNote(purchase.place);
    }
  };

  const lockedPress = () => toast.show('Data dari Riwayat Belanja tidak bisa diubah di sini. Kalau ada yang salah, ubah di Riwayat Belanja.', 'info');

  /**
   * Simpan: `from` = belanja yang dipakai (mode Riwayat, atau "Ya, Belanja Ini" di dialog belanja yang sama) → Jumlah dan
   * Total Biaya dari belanja itu, sumber Riwayat Belanja; null = isian manual.
   */
  const commit = (from: PendingPurchase | null) => {
    // PIN diminta paling akhir, setelah semua konfirmasi, tepat sebelum stok berkurang
    if (!from && draft.direction === 'kurang') pin.guard('untuk mengurangi stok', () => commitNow(null));
    else commitNow(from);
  };
  const commitNow = (from: PendingPurchase | null) => {
    // Belanja contoh (Pratinjau) belum benar-benar ada, jadi stok tidak diubah; dijelaskan supaya tidak diam
    if (from && example) {
      toast.show('Contoh saja: belanja ini contoh, Riwayat Belanja dibuat di Fitur 4. Stok tidak diubah.', 'info');
      return;
    }
    const adjustDraft: AdjustDraft = from ? { direction: 'tambah', qty: from.qty, reason: 'BARANG_MASUK', totalCost: from.totalCost, note } : draft;
    const saveResult = safeSave(() => adjustStock(product.id, adjustDraft, from ? { source: 'RIWAYAT_BELANJA', shoppingItemId: from.id, purchaseDate: from.date } : { source: 'MANUAL', cashAccount }));
    if (!saveResult) return;
    if (!saveResult.ok) {
      if ('missing' in saveResult) {
        toast.show('Produk ini sudah tidak ada di HP ini (mungkin baru dihapus). Stok tidak diubah.', 'error');
        router.back();
        return;
      }
      if ('stocked' in saveResult) {
        // Belanja ini sudah dimasukkan ke stok lewat halaman lain sejak halaman ini dibuka: tidak dicatat dua kali (Log Q-219)
        toast.show('Belanja ini sudah masuk stok sebelumnya (mungkin lewat halaman lain). Stok tidak diubah lagi.', 'info');
        router.back();
        return;
      }
      toast.show('Ada kolom yang belum benar. Lihat tulisan merah di bawah kolomnya.', 'error');
      return;
    }
    // "sudah tersimpan": dari Edit Produk user tidak perlu menekan [Simpan Perubahan] lagi (pemilik 04/11/2026)
    toast.show('Stok berhasil disesuaikan dan sudah tersimpan.', 'success');
    leave.leaveAfterSave();
  };

  const save = () => {
    form.close();
    setSubmitted(true);
    if (Object.keys(adjustErrors(product, draft)).length) {
      toast.show('Ada kolom yang belum benar. Lihat tulisan merah di bawah kolomnya.', 'error');
      return;
    }
    // Urutan konfirmasi: angka jauh berbeda → harga beli di atas harga jual → belanja yang sama → simpan
    if (extreme) {
      setConfirmExtreme(true);
      return;
    }
    afterExtreme();
  };
  const afterExtreme = () => {
    setConfirmExtreme(false);
    if (rugi) {
      setConfirmRugi(true);
      return;
    }
    proceed();
  };

  const proceed = () => {
    // Barang Masuk manual dengan Jumlah sama seperti belanja yang belum disesuaikan → tanya dulu (Log Q-77 b): mungkin
    // belanja yang sama, yang nanti akan disesuaikan lagi dari Riwayat Belanja sehingga stok bertambah dua kali
    const matches = !source && masuk ? pending.filter((purchase) => purchase.qty === draft.qty) : [];
    if (matches.length) {
      setSameChoice(matches.length === 1 ? matches[0].id : '');
      setSameDialog(matches);
      return;
    }
    commit(source);
  };

  const reasonOptions = REASONS[direction].map((reason) => ({
    value: reason,
    label: REASON_LABEL[reason],
    description: REASON_HINT[direction][reason],
    disabled: reasonBlocked(product, direction, reason) ?? undefined,
  }));
  const purchaseText = (pendingPurchase: PendingPurchase) => `${formatStock({ unit, stock: pendingPurchase.qty })} · ${formatRupiah(pendingPurchase.totalCost)}`;

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: t.screenBackground }]} edges={['left', 'right']}>
      <AppHeader title="Sesuaikan Stok" onBack={() => router.back()} />
      <KeypadFormScroll form={form}>
        <View style={{ paddingHorizontal: size.screenGutter, paddingTop: t.space.md, gap: t.space.lg }}>
          <View style={{ gap: t.space.xs }}>
            <AppText variant="section">{product.name}</AppText>
            <AppText num>{`Stok saat ini ${formatStock(product)}`}</AppText>
            {source ? (
              // Ditekan → belanjanya di Riwayat Belanja (usul pemilik 03/11/2026), dengan saringan "Semua" supaya tetap terlihat
              <AppButton
                label={`Dari: Belanja ${shortDate(source.date)}`}
                variant="text"
                // Rapat (pemilik 12/11/2026): jarak sekeliling tombol teks biasa terlalu lebar untuk satu keterangan asal data
                compact
                icon="history"
                navigate
                onPress={() =>
                  example
                    ? toast.show(noBreak(`Contoh saja: belanja ${shortDate(source.date)} hanya contoh di Pratinjau.`), 'info')
                    : router.navigate({ pathname: '/r01', params: { tab: 'riwayat', sorot: source.id } })
                }
              />
            ) : null}
            {source && mode === 'klasik' ? (
              // Klasik: keterangan di bawah tombol "Dari" (usul pemilik 03/11/2026, Log Q-81: versi pendek, tetap diuji ke user
              // awam) supaya user awam tahu tombol itu bisa ditekan; Modern cukup tanda › di tombolnya (Log Q-80 b)
              <AppText variant="caption">{noBreak('Tekan tombol di atas untuk melihat catatan belanjanya.')}</AppText>
            ) : null}
          </View>

          {source ? (
            // P-10 mode Riwayat: data belanja terkunci (rata, gembok), ditekan → dijelaskan
            <View style={{ gap: t.space.sm }}>
              <LockedRow label="Jenis Penyesuaian" value="Tambah" onPress={lockedPress} />
              <LockedRow label="Jumlah" value={formatStock({ unit, stock: source.qty })} onPress={lockedPress} />
              <LockedRow label="Alasan" value={REASON_LABEL.BARANG_MASUK} onPress={lockedPress} />
              <LockedRow label="Total Biaya Pembelian" value={formatRupiah(source.totalCost)} onPress={lockedPress} />
            </View>
          ) : (
            <>
              <View style={{ gap: t.space.sm }}>
                <AppText variant="bodyStrong">Jenis Penyesuaian</AppText>
                <Segmented
                  accessibilityLabel="Jenis Penyesuaian"
                  options={[
                    // Ikon + / − memperjelas arah perubahan stok (pemilik 05/12/2026, Log Q-481)
                    { value: 'tambah', label: 'Tambah', icon: 'plus' },
                    { value: 'kurang', label: 'Kurang', disabled: noStock, icon: 'minus' },
                  ]}
                  value={direction}
                  onChange={changeDirection}
                  onDisabledPress={() => toast.show(kurangLocked, 'info')}
                />
                {/* Tanpa keterangan "Kurang terkunci…" di bawahnya (diet teks Klasik 11/11/2026): gembok sudah menandai, dan
                    alasannya dijelaskan saat pilihan itu ditekan, sama dengan alasan terkunci (Log Q-76 v3) */}
              </View>
              <View ref={form.fieldRef('jumlah')}>
                <JumlahField
                  label="Jumlah"
                  required
                  error={!!errors.qty}
                  message={errors.qty ?? (direction === 'kurang' ? `Paling banyak ${formatStock(product)} (stok saat ini).` : undefined)}
                  // Batas jumlah dibaca sebelum mengisi, juga di Modern (pemilik 21/11/2026, Log Q-347 butir 5)
                  messageAlways
                  {...form.fieldProps('jumlah')}
                />
              </View>
              <PickerField<AdjustReason>
                label="Alasan"
                required
                placeholder="Pilih alasan"
                sheetTitle={direction === 'tambah' ? 'Alasan stok bertambah' : 'Alasan stok berkurang'}
                options={reasonOptions}
                value={reason}
                onChange={setReason}
                error={errors.reason}
              />
              {masuk ? (
                <View ref={form.fieldRef('biaya')}>
                  <RupiahField
                    label="Total Biaya Pembelian"
                    required
                    // "Total untuk seluruh jumlah" mencegah salah isi harga per pcs, juga di Modern (Log Q-347 butir 1)
                    messageAlways
                    error={!!errors.totalCost || rugiShown}
                    message={
                      errors.totalCost ?? (rugiShown && cost !== null ? belowCostMessage(product.price, Math.round(cost), per) : 'Total yang dibayar untuk seluruh jumlah di atas.')
                    }
                    {...form.rupiahProps('biaya')}
                  />
                </View>
              ) : null}
              {masuk && usesQris ? (
                <View style={{ gap: t.space.sm }}>
                  <AppText variant="bodyStrong">Dibayar dari</AppText>
                  <Segmented<'TUNAI' | 'QRIS'>
                    accessibilityLabel="Dibayar dari"
                    options={[
                      { value: 'TUNAI', label: 'Kas Tunai', a11y: 'Kas Tunai, uang di laci' },
                      { value: 'QRIS', label: 'Saldo QRIS' },
                    ]}
                    value={cashAccount}
                    onChange={setCashAccount}
                  />
                </View>
              ) : null}
            </>
          )}
          {masuk ? <InfoRow label="Harga Beli/Satuan" value={cost === null ? '—' : `${formatRupiahPecahan(cost)}${per}`} /> : null}
          <Field
            label="Keterangan"
            required={draft.reason === 'LAINNYA'}
            value={note}
            onChangeText={setNote}
            placeholder={notePlaceholder(direction, draft.reason)}
            state={errors.note ? 'error' : 'normal'}
            message={errors.note}
          />

          <Summary rows={summary} note={roundingNote} />

          <View style={{ marginBottom: t.space.lg }}>
            <AppButton label="Sesuaikan Stok" icon="check" onPress={save} />
          </View>
        </View>
      </KeypadFormScroll>

      {/* Harga beli berubah jauh dari harga beli terakhir (Log Q-101 e). Bila sekaligus di atas harga jual, keduanya
          digabung dalam satu dialog supaya [Tetap simpan] cukup ditekan sekali (pemilik 05/11/2026); digambar hanya saat
          dibuka */}
      {confirmExtreme && (
        <ConfirmDialog
          visible
          title="Harga beli berubah jauh"
          confirmLabel="Tetap simpan"
          cancelLabel="Periksa lagi"
          onCancel={() => setConfirmExtreme(false)}
          onConfirm={() => {
            setConfirmExtreme(false);
            proceed();
          }}
        >
          <AppText num>{extreme ?? ''}</AppText>
          {rugi && cost !== null ? (
            <>
              <AppText num>{belowCostMessage(product.price, Math.round(cost), per)}</AppText>
              <AppText>Kalau angkanya benar dan memang sengaja, misalnya harga beli naik dan Harga Jual belum diubah, stok tetap bisa disimpan.</AppText>
            </>
          ) : (
            <AppText>Kalau angkanya memang benar, stok tetap bisa disimpan.</AppText>
          )}
        </ConfirmDialog>
      )}
      {/* Konfirmasi harga beli di atas harga jual (C.5), dialog K-05a; digambar hanya saat dibuka */}
      {confirmRugi && (
      <ConfirmDialog
        visible
        title="Harga beli lebih mahal dari harga jual"
        confirmLabel="Tetap simpan"
        cancelLabel="Periksa lagi"
        onCancel={() => setConfirmRugi(false)}
        onConfirm={() => {
          setConfirmRugi(false);
          proceed();
        }}
      >
        <AppText num>{cost !== null ? belowCostMessage(product.price, Math.round(cost), per) : ''}</AppText>
        <AppText>Kalau memang sengaja, misalnya harga beli naik dan Harga Jual belum diubah, stok tetap bisa disimpan.</AppText>
      </ConfirmDialog>
      )}

      {/* P-08 Dialog Input Data (§1.8 pintu A): pilih belanja tertunda atau input manual; Batal = kembali */}
      {inputDialog ? (
        <ConfirmDialog
          visible
          title="Input Data"
          confirmLabel="Lanjutkan"
          confirmDisabledReason={inputChoice ? undefined : 'Pilih salah satu dulu.'}
          onCancel={() => router.back()}
          onConfirm={() => {
            setInputDialog(false);
            const purchase = pending.find((purchase) => purchase.id === inputChoice);
            if (purchase) applyRiwayat(purchase);
          }}
        >
          <AppText>Ada belanja yang belum dimasukkan ke stok. Pilih datanya:</AppText>
          <ChoiceList
            accessibilityLabel="Input Data"
            options={[
              ...pending.map((purchase) => ({ value: purchase.id, label: `Riwayat belanja ${shortDate(purchase.date)}`, description: `Didapat ${purchaseText(purchase)}` })),
              { value: 'manual', label: 'Input manual', description: 'Isi jumlah dan alasan sendiri.' },
            ]}
            value={inputChoice}
            onChange={setInputChoice}
          />
        </ConfirmDialog>
      ) : null}

      {/* P-11 Dialog belanja yang sama (pemilik 03/11/2026, Log Q-77 b, menggantikan Dialog Riwayat tertunda): Barang Masuk
          manual yang jumlahnya sama dengan belanja tertunda, supaya belanja yang sama tidak tercatat dua kali */}
      {sameDialog ? (
        <ConfirmDialog
          visible
          stacked
          title={sameDialog.length > 1 ? 'Sama dengan salah satu belanja?' : `Sama dengan Belanja ${shortDate(sameDialog[0].date)}?`}
          confirmLabel="Ya, Belanja Ini"
          confirmDisabledReason={sameChoice ? undefined : 'Pilih belanjanya dulu.'}
          cancelLabel="Bukan, Pembelian Lain"
          // Tombol kembali HP / ketuk di luar: hanya menutup dialog, tidak menyimpan apa pun
          onDismiss={() => setSameDialog(null)}
          onCancel={() => {
            setSameDialog(null);
            commit(null);
          }}
          onConfirm={() => {
            const purchase = sameDialog.find((candidate) => candidate.id === sameChoice);
            setSameDialog(null);
            if (purchase) commit(purchase);
          }}
        >
          <AppText num>{`Isian: ${formatStock({ unit, stock: draft.qty })} · ${formatRupiah(draft.totalCost)}`}</AppText>
          {sameDialog.length > 1 ? (
            <>
              <AppText>Belanja yang belum dimasukkan ke stok dengan jumlah yang sama:</AppText>
              <ChoiceList
                accessibilityLabel="Belanja dengan jumlah yang sama"
                options={sameDialog.map((purchase) => ({ value: purchase.id, label: `Belanja ${shortDate(purchase.date)}`, description: purchaseText(purchase) }))}
                value={sameChoice}
                onChange={setSameChoice}
              />
            </>
          ) : (
            <AppText num>{`Belanja ${shortDate(sameDialog[0].date)}: ${purchaseText(sameDialog[0])}, belum dimasukkan ke stok.`}</AppText>
          )}
          <AppText>Kalau ini belanja yang sama, stok dicatat dari Riwayat Belanja supaya tidak tercatat dua kali.</AppText>
        </ConfirmDialog>
      ) : null}

      {leave.dialog}
      {pin.element}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
});
