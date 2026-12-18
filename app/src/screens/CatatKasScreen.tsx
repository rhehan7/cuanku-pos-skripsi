import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppButton } from '@/components/AppButton';
import { AppHeader } from '@/components/AppHeader';
import { AppText } from '@/components/AppText';
import { ChoiceList } from '@/components/ChoiceList';
import { Field } from '@/components/Field';
import { InfoText } from '@/components/InfoText';
import { FilterChips } from '@/components/FilterChips';
import { KeypadFormScroll, useKeypadForm, type Amount } from '@/components/KeypadForm';
import { useGutter } from '@/components/layout';
import { PickerField } from '@/components/PickerField';
import { PilihPeriodeSheet } from '@/components/PilihPeriodeSheet';
import { RupiahField } from '@/components/RupiahField';
import { Segmented } from '@/components/Segmented';
import { useToast } from '@/components/Toast';
import { useLeaveGuard } from '@/components/useLeaveGuard';
import { addCashEntry, addTransfer } from '@/db/catatan-kas';
import { ACCOUNT_LABEL, type Account } from '@/domain/arus-kas';
import { DEFAULT_ACCOUNT, EXPENSE_CATEGORIES, INCOME_CATEGORIES, otherAccount, type CashEntryField } from '@/domain/catatan-kas';
import { emptyRupiah, formatRupiah, rupiahValue } from '@/domain/rupiah';
import { formatTanggalPanjang } from '@/domain/tanggal';
import { useAppTheme } from '@/theme/ThemeContext';
import { size } from '@/theme/tokens';

type Jenis = 'pengeluaran' | 'pemasukan' | 'pindah';
type DayChoice = 'hari-ini' | 'kemarin' | 'pilih';

const TITLES: Record<Jenis, string> = { pengeluaran: 'Catat Pengeluaran', pemasukan: 'Catat Pemasukan', pindah: 'Pindah Uang' };
const ACCOUNT_NOTE: Record<Account, string> = { TUNAI: 'Uang di laci toko.', QRIS: 'Uang di aplikasi QRIS (merchant).' };

const FORM_INITIAL: Record<'nominal', Amount> = { nominal: { entry: emptyRupiah, unit: 'rupiah' } };

/**
 * L-07 Catat Pengeluaran / Catat Pemasukan / Pindah Uang (Fitur 3 §3.6; pemilik 10/11/2026, Log Q-194, Q-196), dibuka
 * dari tombol di bawah Laporan (`?jenis=`). Isian: Tanggal (Hari ini / Kemarin / Pilih tanggal), Kategori (chip, semua
 * terlihat), Akun (Kas Tunai terpilih lebih dulu), Nominal (Keypad Rupiah), Keterangan. Kesalahan dijelaskan di bawah
 * kolomnya setelah [Simpan] ditekan. Berhasil → kembali ke Laporan, yang langsung menampilkan angka terbaru.
 */
export default function CatatKasScreen() {
  const { mode, t } = useAppTheme();
  const klasik = mode === 'klasik';
  const toast = useToast();
  const gutter = useGutter();
  const params = useLocalSearchParams<{ jenis?: string }>();
  const jenis: Jenis = params.jenis === 'pemasukan' || params.jenis === 'pindah' ? params.jenis : 'pengeluaran';
  const form = useKeypadForm(FORM_INITIAL);
  const amount = rupiahValue(form.amounts.nominal.entry.text);

  const [dayChoice, setDayChoice] = useState<DayChoice>('hari-ini');
  const [picked, setPicked] = useState<Date | null>(null);
  const [picking, setPicking] = useState(false);
  const [category, setCategory] = useState('');
  const [account, setAccount] = useState<Account>(DEFAULT_ACCOUNT);
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState<{ field: CashEntryField; message: string } | null>(null);

  const today = new Date();
  const date = dayChoice === 'hari-ini' ? today : dayChoice === 'kemarin' ? new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1) : picked;
  const leave = useLeaveGuard(amount > 0 || category !== '' || note.trim() !== '', 'Isian yang belum disimpan akan hilang.');
  const categories = jenis === 'pengeluaran' ? EXPENSE_CATEGORIES : INCOME_CATEGORIES;
  const pribadi = jenis === 'pengeluaran' && category === 'PRIBADI';
  const pickCategory = (pickedCategory: string) => {
    setCategory(pickedCategory);
    // Keterangan hanya dipakai kategori Lainnya: pindah ke kategori lain = keterangan dikosongkan
    if (pickedCategory !== 'LAINNYA') setNote('');
    if (problem?.field === 'category') setProblem(null);
  };
  const categoryNotes = (
    <>
      {pribadi && <InfoText>Uang keluar dari toko, tetapi tidak dihitung sebagai biaya usaha, jadi tidak mengurangi keuntungan.</InfoText>}
      {jenis === 'pemasukan' && category === 'MODAL_AWAL' && (
        <InfoText>Isi dengan uang yang ada saat mulai memakai Cuanku, supaya saldo di Laporan sama dengan uang sebenarnya.</InfoText>
      )}
    </>
  );
  // Pesan kolom yang bermasalah (hanya setelah [Simpan] ditekan); kolom lain kembali normal begitu isinya dibetulkan
  const messageFor = (field: CashEntryField) => (problem?.field === field ? problem.message : undefined);

  const save = () => {
    form.close();
    const result =
      jenis === 'pindah'
        ? addTransfer({ from: account, amount, date, note })
        : addCashEntry({ kind: jenis === 'pengeluaran' ? 'PENGELUARAN' : 'PEMASUKAN', category: category || null, account, amount, date, note });
    if (!result.ok) {
      setProblem({ field: result.field, message: result.message });
      toast.show(result.message, 'error');
      return;
    }
    toast.show(
      jenis === 'pindah'
        ? `${formatRupiah(amount)} dipindah dari ${ACCOUNT_LABEL[account]} ke ${ACCOUNT_LABEL[otherAccount(account)]}.`
        : `${jenis === 'pengeluaran' ? 'Pengeluaran' : 'Pemasukan'} ${formatRupiah(amount)} dicatat.`,
      'success',
    );
    leave.leaveAfterSave();
  };

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: t.screenBackground }]} edges={['left', 'right', 'bottom']}>
      <AppHeader title={TITLES[jenis]} onBack={() => router.back()} />
      <KeypadFormScroll
        form={form}
        // Berjarak tepi layar seperti isi halaman (sebelumnya menempel di tepi kiri, kanan, dan bawah)
        footer={
          // Sejajar isi halaman: 16 dp di HP, di tablet ikut lebar isi 600 dp (tahap responsif, Log Q-370)
          <View style={{ paddingHorizontal: gutter, paddingVertical: t.space.sm }}>
            <AppButton label="Simpan" icon="check" onPress={save} />
          </View>
        }
      >
        <View style={{ padding: size.screenGutter, gap: t.space.lg }}>
          {jenis === 'pindah' && (
            <InfoText>
              Untuk mencatat uang yang dipindah antara laci dan saldo QRIS, misalnya menarik saldo QRIS menjadi uang tunai. Tidak mengubah keuntungan.
            </InfoText>
          )}

          <Group title="Tanggal" message={messageFor('date')}>
            <FilterChips<DayChoice>
              accessibilityLabel="Tanggal"
              options={[
                { value: 'hari-ini', label: 'Hari ini' },
                { value: 'kemarin', label: 'Kemarin' },
                { value: 'pilih', label: 'Pilih tanggal' },
              ]}
              value={dayChoice}
              onChange={(value) => (value === 'pilih' ? setPicking(true) : setDayChoice(value))}
            />
            <AppText color="onSurfaceVariant">{date ? formatTanggalPanjang(date) : 'Belum dipilih'}</AppText>
          </Group>

          {jenis !== 'pindah' && (
            /*
             * Kategori: kolom pilihan yang membuka lembar radio di KEDUA mode (pemilik 11/11/2026, Log Q-200; sebelumnya
             * Klasik daftar radio terbuka, Q-199): form tetap pendek tanpa banyak menggulir, sama dengan kategori produk
             * di Tambah Produk.
             */
            <View style={{ gap: t.space.sm }}>
              <PickerField<string>
                label="Kategori"
                required
                placeholder="Pilih kategori"
                sheetTitle="Pilih kategori"
                options={categories.map((category) => ({ value: category.key, label: category.label }))}
                value={category || null}
                onChange={pickCategory}
                error={messageFor('category')}
              />
              {categoryNotes}
            </View>
          )}

          {/* Keterangan hanya untuk kategori Lainnya, dan wajib (pemilik 11/11/2026): kategori lain sudah cukup jelas */}
          {category === 'LAINNYA' && (
            <Field
              label="Keterangan"
              required
              value={note}
              placeholder={jenis === 'pengeluaran' ? 'Contoh: servis timbangan' : 'Contoh: uang titipan'}
              state={problem?.field === 'note' && !note.trim() ? 'error' : 'normal'}
              // "Wajib diisi" harus terbaca sebelum mengisi, juga di Modern (pemilik 21/11/2026, Log Q-347)
              messageAlways
              message={!note.trim() ? (messageFor('note') ?? (jenis === 'pengeluaran'
                    ? 'Wajib diisi: tulis untuk apa uang ini, supaya nanti mudah dipahami.'
                    : // Pemasukan: yang perlu ditulis asal uangnya, bukan pemakaiannya (Log Q-346)
                      'Wajib diisi: tulis uang ini dari mana, supaya nanti mudah dipahami.')) : undefined}
              onChangeText={setNote}
            />
          )}

          <Group title={jenis === 'pengeluaran' ? 'Dibayar dari' : jenis === 'pemasukan' ? 'Masuk ke' : 'Dari'}>
            {/* Modern: bilah segmen 2 pilihan (±60 dp, sebelumnya daftar bergaris berketerangan ±130 dp; pemilik 17/11/2026,
                Log Q-265 iii), supaya form pendek. Klasik tetap daftar berketerangan "Uang di laci toko" (user awam) */}
            {klasik ? (
              <ChoiceList<Account>
                accessibilityLabel={jenis === 'pengeluaran' ? 'Dibayar dari' : jenis === 'pemasukan' ? 'Masuk ke' : 'Dari'}
                value={account}
                onChange={setAccount}
                options={(['TUNAI', 'QRIS'] as const).map((a) => ({ value: a, label: ACCOUNT_LABEL[a], description: ACCOUNT_NOTE[a] }))}
              />
            ) : (
              <Segmented<Account>
                accessibilityLabel={jenis === 'pengeluaran' ? 'Dibayar dari' : jenis === 'pemasukan' ? 'Masuk ke' : 'Dari'}
                value={account}
                onChange={setAccount}
                options={[
                  { value: 'TUNAI', label: 'Kas Tunai' },
                  { value: 'QRIS', label: 'Saldo QRIS' },
                ]}
              />
            )}
            {jenis === 'pindah' && <AppText>Ke: {ACCOUNT_LABEL[otherAccount(account)]}</AppText>}
          </Group>

          <View ref={form.fieldRef('nominal')}>
            <RupiahField
              label="Nominal"
              required
              error={problem?.field === 'amount' && amount === 0}
              message={amount === 0 ? messageFor('amount') : undefined}
              {...form.rupiahProps('nominal')}
            />
          </View>

          {/* Pindah Uang tanpa kategori: keterangan boleh kosong */}
          {jenis === 'pindah' && <Field label="Keterangan (boleh kosong)" value={note} placeholder="Contoh: tarik saldo QRIS" onChangeText={setNote} />}
        </View>
      </KeypadFormScroll>
      {picking && (
        <PilihPeriodeSheet
          single
          initial={{ start: date ?? today, end: date ?? today }}
          onCancel={() => setPicking(false)}
          onApply={(range) => {
            setPicking(false);
            setPicked(range.start);
            setDayChoice('pilih');
          }}
        />
      )}
      {leave.dialog}
    </SafeAreaView>
  );
}

/** Judul kelompok isian + isinya; `message` = kesalahan kelompok itu (merah). */
function Group({ title, message, children }: { title: string; message?: string; children: React.ReactNode }) {
  const { t } = useAppTheme();
  return (
    <View style={{ gap: t.space.sm }}>
      <AppText variant="bodyStrong">{title}</AppText>
      {children}
      {message ? <AppText color="error">{message}</AppText> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
});
