import { useState } from 'react';
import { View } from 'react-native';

import type { SavedTransaction } from '@/db/transaksi-baca';
import { cancelEffects, cancelReason, CANCEL_REASONS, type CancelChoice } from '@/domain/batal-transaksi';
import { formatRupiah } from '@/domain/rupiah';
import { useAppTheme } from '@/theme/ThemeContext';
import { AppText } from './AppText';
import { ChoiceList } from './ChoiceList';
import { ConfirmDialog } from './ConfirmDialog';
import { Field } from './Field';
import { noBreak } from './noBreak';

/**
 * T-15 dialog Batalkan Transaksi (Fitur 2 §2.11, Log Q-173). Isi: transaksi yang dibatalkan, akibatnya (status, stok,
 * uang yang perlu dikembalikan untuk semua cara bayar, sisa hutang, "tidak bisa diurungkan"), lalu alasan opsional.
 * Dua versi alasan untuk dibandingkan (pemilik: "Buat 2 versi"):
 * - usulan (bawaan): daftar pilihan radio (pemilik 09/11/2026, Log Q-177; sebelumnya chip); "Lainnya" membuka kolom
 *   ketik opsional (tanpa keyboard untuk alasan umum);
 * - spesifikasi (`freeText`, pembanding UAT): kolom "Alasan (opsional)" teks bebas.
 * [Batalkan Transaksi] → pemanggil meminta PIN pemilik (bila menyala) lalu menyimpan.
 */
export function BatalTransaksiDialog({ tx, freeText, onBack, onConfirm }: { tx: SavedTransaction; freeText: boolean; onBack: () => void; onConfirm: (reason: string | null) => void }) {
  const { t } = useAppTheme();
  const [choice, setChoice] = useState<CancelChoice | ''>('');
  const [text, setText] = useState('');
  const effects = cancelEffects({ paymentMethod: tx.paymentMethod, total: tx.total, customerName: tx.customer?.name ?? null, payments: tx.payments });

  return (
    <ConfirmDialog visible danger title="Batalkan Transaksi?" confirmLabel="Batalkan Transaksi" cancelLabel="Kembali" onCancel={onBack} onConfirm={() => onConfirm(cancelReason(choice || null, text))}>
      <AppText variant="bodyStrong" num>
        {noBreak(`${tx.number} · ${formatRupiah(tx.total)}`)}
      </AppText>
      {effects.map((line, i) => (
        // Kalimat terakhir ("tidak bisa diurungkan") ditebalkan supaya tidak terlewat dibaca
        <AppText key={i} variant={i === effects.length - 1 ? 'bodyStrong' : 'body'}>
          {noBreak(line)}
        </AppText>
      ))}
      {freeText ? (
        <Field label="Alasan (opsional)" value={text} onChangeText={setText} placeholder="Misalnya salah catat" />
      ) : (
        <View style={{ gap: t.space.sm, marginTop: t.space.xs }}>
          {/* "Pilih": daftar pilihan, bukan kolom ketik (pemilik 09/11/2026, Log Q-178) */}
          <AppText variant="bodyStrong">Pilih alasan (opsional)</AppText>
          <ChoiceList<CancelChoice | ''>
            accessibilityLabel="Alasan pembatalan"
            options={CANCEL_REASONS.map((reason) => ({ value: reason, label: reason }))}
            value={choice}
            onChange={setChoice}
          />
          {choice === 'Lainnya' && <Field label="Tulis alasannya (opsional)" value={text} onChangeText={setText} />}
        </View>
      )}
    </ConfirmDialog>
  );
}
