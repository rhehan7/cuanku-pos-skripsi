import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { allocatePayment, debtPaymentAllowed, debtQuickAmounts, type CustomerDebt, type PaymentPart } from '@/domain/hutang';
import { formatRupiah, formatRupiahDigits, rupiahValue, type RupiahEntry } from '@/domain/rupiah';
import { loadQris } from '@/db/pengaturan';
import { useAppTheme } from '@/theme/ThemeContext';
import { AppText } from './AppText';
import { ConfirmDialog } from './ConfirmDialog';
import { KeypadRupiah } from './KeypadRupiah';
import { noBreak } from './noBreak';
import { QrisPayment } from './QrisImage';
import { RupiahField } from './RupiahField';
import { Segmented } from './Segmented';
import { BottomSheet } from './Sheet';
import { useToast } from './Toast';
import { twoDigits as two } from '@/domain/tanggal';

interface BayarHutangSheetProps {
  /**
   * Hutang yang dibayar: semua transaksi belum lunas pelanggan (dibagi dari yang paling lama, versi usulan T-17) atau
   * satu transaksi saja ([Bayar] per transaksi / Detail Transaksi). Urutan `open` = paling lama dulu.
   */
  debt: CustomerDebt;
  /**
   * true = seluruh hutang pelanggan ([Terima Pembayaran] di Hutang Pelanggan): label "dari total Rp…" (kata "hutang" sudah
   * jelas dari judul sheet, Log Q-166); selain itu satu transaksi: "dari 1 hutang Rp…" (Log Q-165).
   */
  whole?: boolean;
  /** [Simpan Pembayaran]: bagian per transaksi + cara bayar. Pemanggil menyimpan (atomic) lalu menutup sheet. */
  onSave: (parts: { transactionId: string; amount: number }[], method: 'TUNAI' | 'QRIS') => void;
  onClose: () => void;
}

const QRIS_LATER = 'QRIS belum bisa dipakai: gambar QRIS toko belum diatur di Pengaturan Toko.';

/**
 * T-18 Bayar Hutang (Fitur 2 §2.12) sebagai bottom sheet dengan Keypad Rupiah (pola sama dengan Diskon tambahan, Log Q-160):
 * jumlah boleh sebagian, tidak boleh 0 atau melebihi sisa; [Bayar penuh] mengisi sebesar sisa; Tunai / QRIS (terkunci
 * sampai gambar QRIS diatur; QRIS → dialog gambar QRIS + nominal sebelum disimpan). Bila beberapa transaksi, rincian pembagiannya (paling lama dulu) terlihat sebelum disimpan.
 */
export function BayarHutangSheet({ debt, whole, onSave, onClose }: BayarHutangSheetProps) {
  const { t } = useAppTheme();
  const toast = useToast();
  const [entry, setEntry] = useState<RupiahEntry>({ text: '', replace: false });
  const [method, setMethod] = useState<'TUNAI' | 'QRIS'>('TUNAI');
  const [qrisSet] = useState(loadQris);
  const [qrisAsk, setQrisAsk] = useState(false);
  const amount = rupiahValue(entry.text);
  const over = amount > debt.remaining;
  const parts = allocatePayment(debt, amount);
  const after = Math.max(0, debt.remaining - amount);
  // Pesan langsung saat diketik: melebihi sisa (jangan pernah diam)
  const note = over ? noBreak(`Melebihi sisa hutang ${formatRupiah(debt.remaining)}. Kurangi jumlahnya.`) : undefined;

  const save = () => {
    if (!debtPaymentAllowed(debt.remaining, amount)) {
      toast.show(noBreak(amount <= 0 ? 'Isi jumlah yang dibayar dulu.' : `Jumlah melebihi sisa hutang ${formatRupiah(debt.remaining)}.`), 'error');
      return;
    }
    // QRIS: gambar QRIS + nominal ditampilkan dulu di dialog (lembar ini padat karena keypad, Log Q-166); kasir mengecek
    // notifikasi aplikasi merchant lalu menekan [Pembayaran QRIS diterima] (pola sama dengan Pembayaran §2.6)
    if (method === 'QRIS' && !qrisAsk) {
      setQrisAsk(true);
      return;
    }
    setQrisAsk(false);
    onSave(
      parts.map((part) => ({ transactionId: part.transactionId, amount: part.amount })),
      method,
    );
  };

  /*
   * Susunan padat supaya isi penting tidak tertutup keypad (Log Q-160, Q-165): judul pendek (nomor TRX panjang tidak
   * terpatah); hutang saat ini di label kolom ("dari … hutang Rp…", bukan "sisa" supaya tidak tertukar dengan "Sisa setelah
   * dibayar"); "Sisa setelah dibayar" tepat di bawah kolom jumlah, lalu Tunai/QRIS, rincian pembagian paling bawah (≤2 baris,
   * semua terlihat tanpa digulir di tinggi 752, Log Q-166); keypad ringkas (`compact`); [Bayar penuh] di kolom kanan keypad (seperti
   * tombol cepat Pembayaran); jarak antarbaris 8 dp (satu wadah, bukan jarak bawaan sheet).
   */
  // Kolom kanan keypad: [Bayar penuh] + nominal cicilan lazim di bawah sisa (Log Q-161), sama dengan tombol cepat Pembayaran
  const side = [
    { label: 'Bayar penuh', accessibilityLabel: `Bayar penuh ${formatRupiah(debt.remaining)}`, onPress: () => setEntry({ text: String(debt.remaining), replace: true }) },
    ...debtQuickAmounts(debt.remaining).map((amount) => ({ label: formatRupiahDigits(String(amount)), accessibilityLabel: formatRupiah(amount), onPress: () => setEntry({ text: String(amount), replace: true }) })),
  ];
  return (
    <BottomSheet visible title="Bayar Hutang" onClose={onClose} dock={<KeypadRupiah compact entry={entry} onChange={setEntry} side={side} done={{ label: 'Simpan Pembayaran', shortLabel: 'Simpan', icon: 'check' }} onDone={save} />}>
      <View style={{ gap: t.space.sm }}>
        <RupiahField label={noBreak(`Jumlah dibayar (${whole ? 'dari total' : 'dari 1 hutang'} ${formatRupiah(debt.remaining)})`)} entry={entry} active error={over} message={note} />
        <View style={[styles.row, { gap: t.space.sm }]}>
          <AppText variant="section" style={styles.flex}>
            Sisa setelah dibayar
          </AppText>
          <AppText variant="section" num accessibilityLiveRegion="polite">
            {formatRupiah(over ? debt.remaining : after)}
          </AppText>
        </View>
        <View style={[styles.row, { gap: t.space.sm }]}>
          <AppText variant="bodyStrong" style={styles.flex}>
            Dibayar dengan
          </AppText>
          <Segmented<'TUNAI' | 'QRIS'>
            accessibilityLabel="Dibayar dengan"
            compact
            options={[
              { value: 'TUNAI', label: 'Tunai' },
              { value: 'QRIS', label: 'QRIS', disabled: !qrisSet },
            ]}
            value={method}
            onChange={setMethod}
            onDisabledPress={() => toast.show(noBreak(QRIS_LATER), 'info')}
            keepKeypad
          />
        </View>
        {/* Rincian pembagian bila lebih dari satu transaksi (paling lama di atas): paling banyak 2 baris (lihat `breakdownRows`) */}
        {debt.open.length > 1 && amount > 0 && !over && (
          // Jarak ke baris Tunai/QRIS 4 dp (bukan 8) dan antarbaris 0 (tinggi baris keterangan sudah berjarak): cadangan ruang
          // supaya kedua baris tetap di atas keypad di tinggi 752 (Log Q-166)
          <View style={{ marginTop: -t.space.xs }}>
            {breakdownRows(debt, parts).map((breakdownRow) => (
              <Row key={breakdownRow.key} label={breakdownRow.label} value={breakdownRow.value} small />
            ))}
          </View>
        )}
      </View>
      {qrisAsk && qrisSet && (
        <ConfirmDialog visible title="Bayar dengan QRIS" confirmLabel="Pembayaran QRIS diterima" cancelLabel="Kembali" onConfirm={save} onCancel={() => setQrisAsk(false)} stacked>
          <QrisPayment qris={qrisSet} amount={amount} size={180} />
        </ConfirmDialog>
      )}
    </BottomSheet>
  );
}

/**
 * Baris rincian di atas keypad: semua transaksi belum lunas, termasuk yang tidak kebagian ("sisa Rp…"), supaya terlihat
 * hutang mana yang lunas dan mana yang masih tersisa (pemilik 09/11/2026, Log Q-166). Paling banyak 2 baris supaya semua isi
 * sheet terlihat tanpa digulir di HP biasa (tinggi 752): bila 3 transaksi atau lebih, baris ke-2 merangkum sisanya
 * ("2 transaksi lain"). Rincian lengkap per transaksi ada di Bukti Pembayaran setelah disimpan.
 */
function breakdownRows(debt: CustomerDebt, parts: PaymentPart[]): { key: string; label: string; value: string }[] {
  const paidOf = (id: string) => parts.find((part) => part.transactionId === id)?.amount ?? 0;
  const status = (paid: number, before: number) => (paid === 0 ? `sisa ${formatRupiah(before)}` : paid === before ? `${formatRupiah(paid)} · lunas` : `${formatRupiah(paid)} · sisa ${formatRupiah(before - paid)}`);
  /*
   * Label singkat "08/11 · 0007" (tanggal + nomor urut ujung nomor TRX, keduanya terlihat di daftar Hutang Pelanggan): nomor
   * lengkap "TRX-261108-0007" terpatah 2 baris di HP 360 saat nominalnya panjang, sehingga baris terdorong ke bawah keypad
   */
  const label = (customerDebt: CustomerDebt['open'][number]) => `${two(customerDebt.transaction.createdAt.getDate())}/${two(customerDebt.transaction.createdAt.getMonth() + 1)} · ${customerDebt.transaction.number.slice(-4)}`;
  const rows = debt.open.map((debt) => ({ key: debt.transaction.id, label: label(debt), value: status(paidOf(debt.transaction.id), debt.remaining) }));
  if (rows.length <= 2) return rows;
  const rest = debt.open.slice(1);
  const restPaid = rest.reduce((a, debt) => a + paidOf(debt.transaction.id), 0);
  const restBefore = rest.reduce((a, debt) => a + debt.remaining, 0);
  return [rows[0], { key: 'lain', label: `${rest.length} transaksi lain`, value: status(restPaid, restBefore) }];
}

function Row({ label, value, small }: { label: string; value: string; small?: boolean }) {
  const { t } = useAppTheme();
  return (
    <View style={[styles.row, { gap: t.space.sm }]}>
      <AppText variant={small ? 'caption' : 'body'} num={small} style={styles.flex}>
        {label}
      </AppText>
      <AppText variant={small ? 'caption' : 'body'} num>
        {noBreak(value)}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  flex: { flex: 1, minWidth: 0 },
});
