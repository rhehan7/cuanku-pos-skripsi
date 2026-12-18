import { StyleSheet, Text, View } from 'react-native';

import { formatRupiahPecahan, capital, type CalcExplanation, type CalcLine, type MoreForSamePrice, type RichMessage, type TextPart } from '@/domain/harga-paket';
import { formatRupiah } from '@/domain/rupiah';
import { useAppTheme } from '@/theme/ThemeContext';
import { colors, fonts } from '@/theme/tokens';
import { AppText } from './AppText';
import { keepUnits } from './noBreak';
import { Notice } from './Notice';

/**
 * Rincian harga (kartu hasil Coba Hitung P-05, template pemilik 02/11/2026, Log Q-68): dipakai Pengaturan Harga (P-05)
 * dan Isi Jumlah (T-03), supaya kasir dan pemilik melihat penjelasan harga yang sama.
 */

/** Potongan pesan; bagian tebal memakai huruf tebal isi (font kustom: tebal = ganti fontFamily, bukan fontWeight). */
const richLine = (parts: TextPart[]) => parts.map((part, i) => (part.strong ? <Text key={i} style={styles.strong}>{keepUnits(part.text)}</Text> : keepUnits(part.text)));

/**
 * Pesan peringatan berbagian tebal (Log Q-72): kalimat pembuka, lalu poin bila pembandingnya dua. Kalimat penutup `after`
 * menyambung kalimat pembuka bila tanpa poin; bila ada poin, jadi paragraf sendiri di bawahnya.
 */
export function RichBody({ message, after, color }: { message: RichMessage; after?: string; color?: string }) {
  const { t } = useAppTheme();
  const tone = color ? { color } : undefined;
  const single = message.items.length === 0;
  return (
    <View style={{ gap: t.space.xs }}>
      <AppText style={tone}>
        {richLine(message.lead)}
        {single && after ? ` ${after}` : ''}
      </AppText>
      {message.items.map((item, i) => (
        <View key={i} style={[styles.line, { gap: t.space.sm }]}>
          <AppText style={tone}>•</AppText>
          <AppText style={[styles.flex, tone]}>{richLine(item)}</AppText>
        </View>
      ))}
      {!single && after ? <AppText style={tone}>{after}</AppText> : null}
    </View>
  );
}

/**
 * Nominal baris (bisa pecahan, mis. Rp68.062,50); penyesuaian (batas paket, pembulatan) bertanda + / −. Tanda "±" perkiraan
 * cukup di baris harganya, jadi tidak ditulis ganda di baris penyesuaian.
 */
const lineAmount = (calcLine: CalcLine) => (calcLine.kind === 'ubah' ? `${calcLine.amount < 0 ? '−' : '+'}${formatRupiahPecahan(calcLine.amount).replace('±', '')}` : formatRupiahPecahan(calcLine.amount));

/** Satu baris rincian: label di kiri (boleh 2 baris), nominal rata kanan sejajar baris pertama; `note` = penjelasan kecil di bawahnya. */
export function DetailRow({ label, value, note }: { label: string; value: string; note?: TextPart[] }) {
  const { t } = useAppTheme();
  const row = (
    <View style={[styles.line, { gap: t.space.sm }]}>
      <AppText style={styles.flex} num>
        {keepUnits(label)}
      </AppText>
      <AppText num rupiah>{value}</AppText>
    </View>
  );
  if (!note) return row;
  return (
    <View style={{ gap: 2 }}>
      {row}
      <AppText variant="caption" num>
        {richLine(note)}
      </AppText>
    </View>
  );
}

/**
 * Kartu hasil satu cara hitung (template pemilik 02/11/2026, Log Q-68): nama cara + keterangan sesuai keadaan, garis,
 * "Rincian perhitungan" (harga acuan paket bila harga per gram / per pcs perlu dihitung, lalu perhitungan pembelian), garis,
 * "Dibayar pembeli" paling menonjol. Penanda "Cara bawaan toko" tetap ada sebagai label kecil (pemilik 02/11/2026). Rata.
 */
export function ResultCard({
  title,
  isDefault,
  explanation: calcExplanation,
  more,
  onUseMore,
}: {
  title: string;
  isDefault: boolean;
  explanation: CalcExplanation;
  more: MoreForSamePrice | null;
  /** Tombol [Ganti jadi …] di pemberitahuan (Log Q-69 C): Isi Jumlah T-03 dan Coba Hitung P-05 (pemilik 04/11/2026). */
  onUseMore?: (qty: number) => void;
}) {
  const { mode, t } = useAppTheme();
  const klasik = mode === 'klasik';
  const ref = calcExplanation.reference;
  const spoken = [ref && `${ref.title}: ${ref.label} = ${ref.rate}`, ref && 'Perhitungan pembelian', ...calcExplanation.lines.map((line) => `${line.label} ${lineAmount(line)}${line.note ? `. ${line.note.map((p) => p.text).join('')}` : ''}`)].filter(Boolean).join('. ');
  // Q-69: harga sama (atau lebih murah) dengan jumlah yang lebih banyak → pemberitahuan + tombol [Ganti jadi …]
  // (user yang memutuskan, jumlah tidak pernah diganti otomatis)
  const same = more && more.total === calcExplanation.total;

  return (
    <View
      accessible
      accessibilityLabel={`${isDefault ? 'Cara bawaan toko. ' : ''}${title}. ${calcExplanation.description} Rincian perhitungan. ${spoken}. Dibayar pembeli ${formatRupiah(calcExplanation.total)}.`}
      style={[styles.card, { borderRadius: t.radius.card, borderWidth: klasik ? t.border.card : 0, elevation: t.elevation.card, padding: t.space.md, gap: t.space.md }]}
    >
      <View style={{ gap: 2 }}>
        {isDefault && (
          <AppText variant="caption" color="primary">
            Cara bawaan toko
          </AppText>
        )}
        <AppText variant="bodyStrong">{title}</AppText>
        <AppText variant="caption">{calcExplanation.description}</AppText>
      </View>
      <View style={styles.divider} />
      <AppText variant="bodyStrong">Rincian perhitungan</AppText>
      {ref && (
        <View style={{ gap: t.space.xs }}>
          <AppText variant="caption">{ref.title}</AppText>
          <DetailRow label={ref.label} value={ref.rate} />
        </View>
      )}
      <View style={{ gap: t.space.xs }}>
        {/* Sub-judul hanya bila ada harga acuan (pemilik 02/11/2026, Log Q-70): tanpa acuan, rinciannya hanya satu bagian */}
        {ref && <AppText variant="caption">Perhitungan pembelian</AppText>}
        {calcExplanation.lines.map((line) => (
          <DetailRow key={line.label} label={line.label} value={lineAmount(line)} note={line.note} />
        ))}
      </View>
      <View style={styles.divider} />
      <View style={[styles.totalLine, { gap: t.space.sm }]}>
        <AppText variant="bodyStrong" style={styles.flex}>
          Dibayar pembeli
        </AppText>
        <AppText variant="title" color="primary" num>
          {formatRupiah(calcExplanation.total)}
        </AppText>
      </View>
      {more && (
        <Notice
          tone="info"
          title={keepUnits(same ? `Harganya sama dengan ${more.qtyText}` : `${capital(more.qtyText)} lebih murah (${formatRupiah(more.total)})`)}
          action={onUseMore ? { label: keepUnits(`Ganti jadi ${more.qtyText}`), onPress: () => onUseMore(more.qty) } : undefined}
        >
          {keepUnits(
            same
              ? `Pembeli bisa mendapat ${more.qtyText} dengan harga yang sama (${formatRupiah(calcExplanation.total)}), ${more.extraText} lebih banyak.`
              : `Pembeli bisa mendapat ${more.qtyText} (${more.extraText} lebih banyak) dengan harga lebih murah.`,
          )}
        </Notice>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  card: { backgroundColor: colors.surfaceContainerLowest, borderColor: colors.outline },
  divider: { height: 1, backgroundColor: colors.outlineVariant },
  // Baris rincian: label boleh 2 baris, nominal tetap di kanan sejajar baris pertama
  line: { flexDirection: 'row', alignItems: 'flex-start' },
  totalLine: { flexDirection: 'row', alignItems: 'center' },
  strong: { fontFamily: fonts.bodyBold },
});
