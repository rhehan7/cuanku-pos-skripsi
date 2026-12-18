import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppButton } from '@/components/AppButton';
import { AppHeader } from '@/components/AppHeader';
import { AppText } from '@/components/AppText';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Field } from '@/components/Field';
import { InfoText } from '@/components/InfoText';
import { contentStyle } from '@/components/layout';
import { PilihPeriodeSheet } from '@/components/PilihPeriodeSheet';
import { useToast } from '@/components/Toast';
import { useLeaveGuard } from '@/components/useLeaveGuard';
import { useOwnerPin } from '@/components/useOwnerPin';
import { useSafeSave } from '@/components/useSafeSave';
import { archivePeriod, createPeriod, listPeriods, updatePeriod } from '@/db/loyalitas';
import { dayKey, parseDayKey } from '@/domain/laporan-halaman';
import { canDeletePeriod, defaultPeriodName, nextPeriodStart, periodStatus, type ActiveEditProblem, type PeriodProblem } from '@/domain/loyalitas-periode';
import { formatShortDate } from '@/domain/kalender';
import { formatTanggalPanjang } from '@/domain/tanggal';
import { useAppTheme } from '@/theme/ThemeContext';
import { colors, size } from '@/theme/tokens';

/** Dialog validasi (§5.4): judul + isi untuk setiap masalah tanggal. */
const PROBLEM: Record<PeriodProblem | ActiveEditProblem | 'NAMA_KOSONG' | 'TIDAK_BISA_DIUBAH', { title: string; body: string }> = {
  TANGGAL_TIDAK_VALID: { title: 'Tanggal Periode Tidak Valid', body: 'Tanggal mulai harus sebelum tanggal selesai.' },
  BERTABRAKAN: { title: 'Periode Bertabrakan', body: 'Rentang tanggal yang dipilih bertabrakan dengan periode loyalitas yang sudah ada.' },
  TIDAK_BERURUTAN: { title: 'Periode Harus Berurutan', body: 'Periode baru harus mulai tepat sehari setelah periode sebelumnya selesai.' },
  NAMA_KOSONG: { title: 'Nama Periode Kosong', body: 'Isi nama periode dulu, misalnya "Periode Loyalitas 2026/2027".' },
  TIDAK_BISA_DIUBAH: { title: 'Periode Tidak Bisa Diubah', body: 'Hanya periode terakhir yang belum dimulai atau sedang berjalan yang bisa diubah. Periode ini mungkin sudah selesai.' },
  // Periode Aktif (Log Q-318)
  MULAI_TERKUNCI: { title: 'Tanggal Mulai Tidak Bisa Diubah', body: 'Periode ini sudah berjalan. Tanggal Mulai tetap, supaya transaksi yang sudah dihitung tidak berpindah periode.' },
  SELESAI_SEBELUM_HARI_INI: { title: 'Tanggal Selesai Terlalu Awal', body: 'Periode ini sedang berjalan. Tanggal Selesai paling cepat hari ini, supaya hasil yang sudah tercatat tidak berubah.' },
};

/** Setahun kemudian dikurangi sehari ([Satu tahun], usulan AI Log Q-211): 21 Mar 2026 → 20 Mar 2027. */
const oneYearFrom = (start: Date) => new Date(start.getFullYear() + 1, start.getMonth(), start.getDate() - 1);

/**
 * Y-02 Buat Periode Loyalitas (Fitur 5 §5.2, §5.4, pemilik 12/11/2026 Log Q-211): Nama (terisi otomatis dari tahun, bisa
 * diubah), Tanggal Mulai (periode pertama dipilih bebas, boleh tanggal lampau; berikutnya otomatis sehari setelah periode
 * terakhir selesai dan terkunci), Tanggal Selesai dipilih di kalender + [Satu tahun]. Masalah tanggal → dialog [Mengerti].
 * `id` = Ubah Periode (§5.2: periode terakhir yang Belum Dimulai); Tanggal Mulai tetap terkunci bila ada periode sebelumnya.
 */
export default function BuatPeriodeScreen() {
  const { mode, t } = useAppTheme();
  const toast = useToast();
  const safeSave = useSafeSave();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const [all] = useState(listPeriods);
  const editing = id ? (all.find((period) => period.id === id) ?? null) : null;
  // Periode lain (yang diubah tidak ikut): acuan Tanggal Mulai yang terkunci
  const periods = editing ? all.filter((period) => period.id !== editing.id) : all;
  // Periode yang sedang berjalan: Tanggal Mulai terkunci di tanggal aslinya (Log Q-318)
  const activeEdit = !!editing && periodStatus(editing, new Date()) === 'AKTIF';
  const lockedStart = activeEdit && editing ? editing.start : nextPeriodStart(periods);
  const last = periods.at(-1) ?? null;
  const [start, setStart] = useState<Date | null>(() => (lockedStart ? parseDayKey(lockedStart) : editing ? parseDayKey(editing.start) : null));
  const [end, setEnd] = useState<Date | null>(() => (editing ? parseDayKey(editing.end) : null));
  const [name, setName] = useState(editing?.name ?? '');
  // Nama ikut tanggal selama belum diketik sendiri (saat mengubah: nama tersimpan dianggap sudah diketik)
  const [nameTyped, setNameTyped] = useState(!!editing);
  const [picking, setPicking] = useState<null | 'mulai' | 'selesai'>(null);
  const [askDelete, setAskDelete] = useState(false);
  const pin = useOwnerPin();
  const [problem, setProblem] = useState<PeriodProblem | ActiveEditProblem | 'NAMA_KOSONG' | 'TIDAK_BISA_DIUBAH' | null>(null);
  const autoName = start && end ? defaultPeriodName(dayKey(start), dayKey(end)) : '';
  const shownName = nameTyped ? name : autoName;
  const changed = editing ? shownName !== editing.name || (start ? dayKey(start) : '') !== editing.start || (end ? dayKey(end) : '') !== editing.end : !!end || nameTyped || (!lockedStart && !!start);
  const leave = useLeaveGuard(changed, 'Periode ini belum disimpan dan akan hilang.');

  const save = () => {
    if (!start || !end) {
      toast.show(start ? 'Pilih Tanggal Selesai dulu.' : 'Pilih Tanggal Mulai dulu.', 'error');
      return;
    }
    const saveResult = safeSave(() => (editing ? updatePeriod(editing.id, shownName, dayKey(start), dayKey(end)) : createPeriod(shownName, dayKey(start), dayKey(end))), 'periode');
    if (!saveResult) return;
    if (!saveResult.ok) {
      setProblem(saveResult.problem);
      return;
    }
    toast.show(`${shownName.trim()} ${editing ? 'diubah' : 'dibuat'}.`, 'success');
    leave.leaveAfterSave();
  };

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: t.screenBackground }]} edges={['left', 'right', 'bottom']}>
      <AppHeader title={editing ? "Ubah Periode Loyalitas" : "Buat Periode Loyalitas"} onBack={() => router.back()} />
      <ScrollView contentContainerStyle={[contentStyle, { padding: size.screenGutter, gap: t.space.lg }]}>
        <Field
          label="Nama Periode"
          required
          value={shownName}
          placeholder="Terisi otomatis setelah tanggal dipilih"
          onChangeText={(text) => {
            setNameTyped(true);
            setName(text);
          }}
        />
        <View style={{ gap: t.space.xs }}>
          <AppText variant="bodyStrong">Tanggal Mulai</AppText>
          {lockedStart && start ? (
            <>
              <View style={[styles.locked, { borderRadius: t.radius.field, padding: t.space.md, borderWidth: mode === 'klasik' ? t.border.field : 1 }]}>
                <AppText num>{formatTanggalPanjang(start)}</AppText>
              </View>
              <InfoText>
                {activeEdit
                  ? 'Periode ini sudah berjalan, jadi Tanggal Mulai tetap. Transaksi yang sudah dihitung tidak berpindah periode.'
                  : `Mulai sehari setelah ${last?.name ?? 'periode sebelumnya'} selesai, supaya tidak ada transaksi yang terlewat.`}
              </InfoText>
            </>
          ) : (
            <AppButton label={start ? formatTanggalPanjang(start) : 'Pilih Tanggal Mulai'} icon="calendar-blank-outline" variant="secondary" onPress={() => setPicking('mulai')} />
          )}
        </View>
        <View style={{ gap: t.space.xs }}>
          <AppText variant="bodyStrong">Tanggal Selesai</AppText>
          {/* "Pilih sendiri" (pemilik 19/11/2026, Log Q-321): berpasangan dengan saran "Satu tahun" di bawahnya */}
          <AppButton
            label={end ? formatTanggalPanjang(end) : 'Pilih sendiri'}
            accessibilityLabel={end ? `Tanggal Selesai ${formatTanggalPanjang(end)}. Ubah` : 'Pilih sendiri Tanggal Selesai'}
            icon="calendar-blank-outline"
            variant="secondary"
            onPress={() => setPicking('selesai')}
          />
          {/* Periode berjalan: boleh diperpanjang atau diakhiri lebih cepat, paling cepat hari ini (Log Q-318) */}
          {activeEdit && <AppText variant="caption">Bisa diperpanjang atau diakhiri lebih cepat, paling cepat hari ini.</AppText>}
          {/* Saran tanggal selesai (pemilik 19/11/2026, Log Q-315): dulu tautan "Satu tahun" saja tidak tampak sebagai pilihan
              yang bisa ditekan dan tidak jelas artinya. Sekarang berjudul "Saran" dan tanggal hasilnya ikut ditulis di tombolnya */}
          {start && (
            <View style={{ gap: t.space.xs, marginTop: t.space.xs }}>
              <AppText variant="caption">Saran tanggal selesai:</AppText>
              <AppButton
                label={`Satu tahun (${formatShortDate(oneYearFrom(start))})`}
                accessibilityLabel={`Satu tahun, selesai ${formatTanggalPanjang(oneYearFrom(start))}`}
                icon="calendar-range"
                variant="secondary"
                onPress={() => setEnd(oneYearFrom(start))}
              />
            </View>
          )}
        </View>
        <AppButton label="Simpan" icon="check" onPress={save} />
        {/* Hapus periode terakhir yang belum dimulai (Log Q-320): diarsip, belum ada transaksi yang dihitung di dalamnya */}
        {editing && canDeletePeriod(editing, all, new Date()) && (
          <AppButton label="Hapus Periode" icon="trash-can-outline" variant="dangerOutline" onPress={() => setAskDelete(true)} />
        )}
      </ScrollView>
      {picking && (
        <PilihPeriodeSheet
          single
          allowFuture
          sheetTitle={picking === 'mulai' ? 'Tanggal Mulai' : 'Tanggal Selesai'}
          initial={{ start: (picking === 'mulai' ? start : end) ?? new Date(), end: (picking === 'mulai' ? start : end) ?? new Date() }}
          onCancel={() => setPicking(null)}
          onApply={(pickedRange) => {
            if (picking === 'mulai') setStart(pickedRange.start);
            else setEnd(pickedRange.start);
            setPicking(null);
          }}
        />
      )}
      {problem && (
        <ConfirmDialog visible title={PROBLEM[problem].title} cancelLabel="Mengerti" onCancel={() => setProblem(null)}>
          <AppText>{PROBLEM[problem].body}</AppText>
        </ConfirmDialog>
      )}
      {leave.dialog}
      {askDelete && editing && (
        <ConfirmDialog
          visible
          danger
          title="Hapus periode ini?"
          confirmLabel="Hapus"
          onCancel={() => setAskDelete(false)}
          onConfirm={() => {
            setAskDelete(false);
            pin.guard('untuk menghapus periode loyalitas', () => {
              if (!archivePeriod(editing.id)) {
                toast.show(`${editing.name} tidak bisa dihapus: mungkin sudah dimulai atau sudah dihapus.`, 'error');
                return;
              }
              toast.show(`${editing.name} dihapus.`, 'success');
              // Isian yang belum disimpan ikut dibuang tanpa ditanya lagi: periodenya sudah dihapus
              leave.leaveAfterSave();
            });
          }}
        >
          <AppText>{`${editing.name} belum dimulai, jadi belum ada transaksi yang dihitung di dalamnya.`}</AppText>
        </ConfirmDialog>
      )}
      {pin.element}
    </SafeAreaView>
  );
}

/** "22 Nov 2027": tanggal ringkas di tombol saran supaya label muat satu baris. */

const styles = StyleSheet.create({
  flex: { flex: 1 },
  locked: { backgroundColor: colors.surfaceContainer, borderColor: colors.outlineVariant },
});
