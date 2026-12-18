import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { useAppTheme } from '@/theme/ThemeContext';
import { colors, size } from '@/theme/tokens';
import { AppButton } from './AppButton';
import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';
import { noBreak } from './noBreak';

/**
 * Jenis isi kartu Laporan, ditandai lingkaran ikon berwarna di depan judul kartu (pemilik 18/11/2026, Log Q-278; hanya
 * judul kartu, bukan Ringkasan atau sub judul di dalam kartu): kartu dikenali dari warnanya tanpa membaca judul. Warna
 * dari palet aplikasi: ikon warna tua di atas lingkaran warna muda (kontras ikon ≥ 3:1, WCAG 1.4.11).
 * - Penjualan tosca (warna utama aplikasi).
 * - Untung/rugi mengikuti hasil bersih periode: hijau ↗ untung, merah ↘ rugi (merah = perhatian).
 * - Arus Kas hijau "warna uang" (permintaan pemilik); dibedakan dari Untung lewat gambar ikonnya (uang vs grafik naik).
 */
export type ReportKind = 'sales' | 'profit' | 'loss' | 'money' | 'stock';
const KIND_LOOK: Record<ReportKind, { icon: IconName; fg: string; bg: string }> = {
  sales: { icon: 'cart-outline', fg: colors.primary, bg: colors.primaryContainer },
  profit: { icon: 'trending-up', fg: colors.success, bg: colors.successContainer },
  loss: { icon: 'trending-down', fg: colors.error, bg: colors.errorContainer },
  money: { icon: 'cash-multiple', fg: colors.success, bg: colors.successContainer },
  // Stok barang (Log Q-329): netral, karena hanya keadaan saat ini, bukan baik/buruknya periode
  stock: { icon: 'package-variant-closed', fg: colors.onSurfaceVariant, bg: colors.surfaceContainerHigh },
};

/**
 * Bagian halaman Laporan (L-01–L-06): kartu putih di atas latar keabuan (sama dengan Detail Transaksi usulan, Log Q-158).
 * Judulnya di ATAS kartu, di latar abu-abu (pemilik 11/11/2026, Log Q-199): jelas memisahkan bagian, dan tidak terbaca
 * sebagai baris pertama isi kartu. Kartu hanya informasi, jadi rata (tidak timbul) di Klasik.
 */
export function ReportCard({ title, kind, grouped, children }: { title?: string; kind?: ReportKind; grouped?: boolean; children: ReactNode }) {
  const { mode, t } = useAppTheme();
  // `grouped`: kartu di halaman berdaftar (rincian Laporan, Daftar Pembayaran) bersudut & berisian sama dengan kelompok
  // daftar di bawahnya, supaya seragam (pemilik 19/11/2026, Log Q-298)
  const card = (
    <View
      style={[
        styles.card,
        { borderRadius: grouped ? t.group.radius : t.radius.card, padding: grouped ? t.group.pad : t.space.md, gap: t.space.xs, borderWidth: mode === 'klasik' ? 1 : 0 },
      ]}
    >
      {children}
    </View>
  );
  if (!title) return card;
  const heading = (
    // Segaris dengan tepi kiri kartu dan kalimat periode di atasnya, tanpa menjorok (pemilik 21/11/2026, Log Q-356; dulu 4 dp
    // menjorok), sama dengan judul "Menu" di Dashboard
    <AppText variant="section" accessibilityRole="header" style={kind ? styles.flex : undefined}>
      {title}
    </AppText>
  );
  // Klasik sedikit lebih besar (hurufnya lebih besar)
  const box = mode === 'klasik' ? 36 : 32;
  return (
    <View style={{ gap: t.space.sm }}>
      {/* Lingkaran ikon berwarna di depan judul (Q-278); tanpa jenis cukup satu teks (hemat elemen). Ikon hanya tanda, bukan
          tombol: rata (tidak timbul) dan tersembunyi dari pembaca layar, karena judul di sampingnya sudah dibaca */}
      {kind ? (
        <View style={[styles.titleRow, { gap: t.space.sm }]}>
          <View
            importantForAccessibility="no-hide-descendants"
            accessibilityElementsHidden
            style={[styles.kind, { width: box, height: box, borderRadius: box / 2, backgroundColor: KIND_LOOK[kind].bg }]}
          >
            <Icon name={KIND_LOOK[kind].icon} size={Math.round(box * 0.58)} color={KIND_LOOK[kind].fg} />
          </View>
          {heading}
        </View>
      ) : (
        heading
      )}
      {card}
    </View>
  );
}

/**
 * Satu baris angka: nama kiri (boleh turun baris), angka kanan tidak terpatah. `sub`: istilah resmi kecil di bawah nama
 * (Klasik, mis. "(beban operasional)", Log Q-200). `note`: penjelas kecil di bawah angka (mis. "(mengurangi laba)").
 * `indent`: baris rincian di bawah baris induknya. `tone`: warna angka (hijau untung, merah rugi).
 */
export function ReportRow({
  label,
  value,
  strong,
  indent,
  note,
  sub,
  muted,
  tone,
}: {
  label: string;
  value?: string;
  strong?: boolean;
  indent?: boolean;
  note?: string;
  sub?: string;
  muted?: boolean;
  tone?: 'success' | 'error';
}) {
  const { t } = useAppTheme();
  const variant = strong ? 'bodyStrong' : 'body';
  const name = (
    <AppText variant={variant} color={muted || indent ? 'onSurfaceVariant' : 'onSurface'} style={styles.flex}>
      {label}
    </AppText>
  );
  const amount =
    value === undefined ? null : (
      <AppText variant={variant} num rupiah color={muted ? 'onSurfaceVariant' : (tone ?? 'onSurface')}>
        {noBreak(value)}
      </AppText>
    );
  // Satu baris = satu View (hemat elemen, aturan "Efisien"); kolom angka hanya dibungkus bila ada keterangan di bawahnya
  return (
    <View style={[styles.row, { gap: t.space.sm, paddingLeft: indent ? t.space.md : 0 }]}>
      {/* Tanpa istilah resmi: cukup satu teks (hemat elemen); dengan istilah: nama + baris kecil di bawahnya */}
      {sub ? (
        <View style={styles.flex}>
          {name}
          <AppText variant="caption">{sub}</AppText>
        </View>
      ) : (
        name
      )}
      {/* Keterangan "(mengurangi laba)" dsb. menempel TEPAT di bawah nominalnya, satu kolom dengan angka; sebelumnya
            di bawah seluruh baris, sehingga saat nama turun baris tampak menjelaskan istilah resmi (temuan pemilik
            11/11/2026, Log Q-203) */}
      {amount && note ? (
        <View style={styles.valueCol}>
          {amount}
          <AppText variant="caption" style={styles.note}>
            {note}
          </AppText>
        </View>
      ) : (
        amount
      )}
    </View>
  );
}

/** Garis pemisah putus-putus di dalam kartu (sama dengan nota). */
export function ReportRule() {
  const { t } = useAppTheme();
  return <View style={[styles.rule, { marginVertical: t.space.xs }]} />;
}

/**
 * Tautan ke halaman rincian, rata kanan di bawah baris induknya (§3.0: rincian dibuka di halaman baru). Klasik: tombol
 * kecil berbingkai timbul (bisa ditekan); Modern: tautan dengan ›.
 */
export function DetailLink({ label, onPress, accessibilityLabel }: { label: string; onPress: () => void; accessibilityLabel?: string }) {
  return (
    <View style={styles.end}>
      <AppButton label={label} accessibilityLabel={accessibilityLabel} variant="text" compact edge="end" navigate quiet onPress={onPress} />
    </View>
  );
}

/**
 * Tautan penjelasan ("Cara hitung laba"), membuka dialog: ⓘ dan rata kiri, sama dengan tautan penjelasan di Backup dan
 * Loyalitas. Dibedakan dari DetailLink (rata kanan, membuka halaman rincian) supaya user tahu isinya keterangan, bukan angka
 * (pemilik 07/12/2026, Log Q-521).
 */
export function HelpLink({ label, onPress }: { label: string; onPress: () => void }) {
  const { t } = useAppTheme();
  return <AppButton label={label} icon="information-outline" iconGap={t.space.xs} variant="text" compact navigate quiet onPress={onPress} />;
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surfaceContainerLowest, borderColor: colors.outlineVariant },
  row: { flexDirection: 'row', alignItems: 'flex-start' },
  flex: { flex: 1, minWidth: 0 },
  note: { textAlign: 'right' },
  valueCol: { alignItems: 'flex-end', flexShrink: 0 },
  rule: { borderTopWidth: size.line, borderStyle: 'dashed', borderColor: colors.outlineVariant },
  end: { alignItems: 'flex-end' },
  titleRow: { flexDirection: 'row', alignItems: 'center' },
  kind: { alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
});
