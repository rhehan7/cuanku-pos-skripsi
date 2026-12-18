import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/AppText';
import { LIST_PRESS_DELAY, pressFeedback } from '@/components/feedback';
import { Icon } from '@/components/Icon';
import { noBreak } from '@/components/noBreak';
import { PressOverlay } from '@/components/PressOverlay';
import { StatusBadge, type BadgeKind } from '@/components/StatusBadge';
import { raised } from '@/theme/raised';
import { useAppTheme } from '@/theme/ThemeContext';
import { colors, size } from '@/theme/tokens';

interface RecordRowProps {
  /** Jam ("17:42"), kiri atas. */
  time: string;
  /** Nomor transaksi, kanan atas. */
  number: string;
  /** Badge kecil di samping nomor transaksi, mis. "Lunas" pada pembayaran yang melunasi hutang (Log Q-228). */
  numberBadge?: BadgeKind;
  name: string;
  /** Nominal yang sudah diformat ("Rp57.500"). */
  amount: string;
  badge?: BadgeKind | null;
  /** Baris terakhir satu hari: diberi jarak bawah sebelum pita tanggal berikutnya (Log Q-273 f). */
  lastOfDay?: boolean;
  /** Keterangan kecil rata kanan di bawah nominal, mis. "Cicilan ke-2 · Lunas" (Daftar Pembayaran, Log Q-228). */
  note?: string;
  accessibilityLabel: string;
  onPress: () => void;
}

/**
 * Satu baris daftar transaksi / pembayaran (Riwayat Transaksi versi spesifikasi §2.8, Daftar Pembayaran): jam + nomor,
 * nama + nominal, label rata kanan. Klasik = kartu timbul terpisah (bisa ditekan); Modern = baris bergaris bawah di dalam
 * kartu putih satu hari yang menyatu dengan pita tanggalnya (sama dengan halaman rincian Laporan, pemilik 18/11/2026, Log
 * Q-282). Menekan baris → Detail Transaksi (diatur pemanggil).
 */
export function RecordRow({ time, number, numberBadge, name, amount, badge, note, accessibilityLabel, onPress, lastOfDay }: RecordRowProps) {
  const { mode, t } = useAppTheme();
  const klasik = mode === 'klasik';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPressIn={() => pressFeedback(mode)}
      // Jeda: jari yang mulai menggulir daftar tidak membuat HP bergetar (Log Q-290)
      unstable_pressDelay={LIST_PRESS_DELAY}
      onPress={onPress}
      style={({ pressed }) => [
        styles.item,
        { paddingHorizontal: size.screenGutter, paddingVertical: t.space.sm, gap: 2 },
        klasik
          ? [
              {
                marginHorizontal: size.screenGutter,
                marginBottom: t.space.sm,
                paddingHorizontal: t.space.md,
                borderRadius: t.radius.card,
                borderWidth: t.border.button,
                borderColor: colors.outline,
              },
              raised('neutral', pressed, t.border.button),
            ]
          : [
              // Modern: kartu satu hari selebar isi halaman; baris terakhir menutup kartu dengan sudut bulat bawah, tanpa garis.
              // Jarak antarkelompok hari diberi pita tanggal berikutnya (Log Q-273 f, Q-282). Sudut & isian kelompok lebih kecil
              // dari kartu biasa supaya teks tidak terlalu menjorok di HP kecil (pemilik 19/11/2026, Log Q-296)
              { marginHorizontal: size.screenGutter, paddingHorizontal: t.group.pad },
              lastOfDay ? { borderBottomLeftRadius: t.group.radius, borderBottomRightRadius: t.group.radius, marginBottom: dayGroupGap(t) } : styles.divider,
            ],
      ]}
    >
      {({ pressed }) => (
        <>
          <View style={[styles.row, styles.wrap, { columnGap: t.space.sm }]}>
            <AppText variant="caption" num color="onSurfaceVariant">
              {time}
            </AppText>
            {/* Badge di depan (kiri) nomor transaksi (pemilik 17/11/2026, Log Q-269): nomor tetap rata kanan, sejajar baris lain */}
            <View style={[styles.row, styles.pushRight, { gap: t.space.xs }]}>
              {numberBadge && <StatusBadge kind={numberBadge} />}
              <AppText variant="caption" num color="onSurfaceVariant">
                {number}
              </AppText>
            </View>
          </View>
          {/* Nama tidak dipotong (boleh turun baris); label di bawahnya supaya nama panjang + "Hutang · Belum lunas" tetap utuh */}
          <View style={[styles.row, { gap: t.space.sm }]}>
            <AppText style={styles.flex}>{name}</AppText>
            <AppText variant="bodyStrong" num rupiah>
              {noBreak(amount)}
            </AppText>
          </View>
          {/* Label rata kanan, di bawah nominal (Log Q-153) */}
          {badge && (
            <View style={[styles.row, styles.end]}>
              <StatusBadge kind={badge} />
            </View>
          )}
          {note ? (
            <AppText variant="caption" color="onSurfaceVariant" style={styles.alignEnd}>
              {note}
            </AppText>
          ) : null}
          {pressed && !klasik && <PressOverlay contentColor={colors.onSurface} radius={0} />}
        </>
      )}
    </Pressable>
  );
}

/**
 * Pita tanggal di atas baris satu hari (menempel di atas saat digulir; batas hari tidak terlewat). Bersudut bulat,
 * menjadi bagian atas kartu harinya (pemilik 18/11/2026, Log Q-282; gaya halaman rincian Laporan dipakai di Riwayat
 * Transaksi dan Daftar Pembayaran juga):
 * - `attached`: daftar di bawahnya satu kartu dengan pita (sudut bulat hanya di atas, daftar langsung menempel). Klasik
 *   Riwayat / Daftar Pembayaran tidak: barisnya kartu timbul terpisah (bisa ditekan), jadi pita bulat penuh + jarak kecil.
 * - `inset`: jarak kiri-kanan bila daftar tidak berjarak tepi sendiri (Riwayat, Daftar Pembayaran).
 * - `full`: pita lebar tepi ke tepi gaya lama (Riwayat versi usulan, pembanding UAT).
 * Jarak di atas pita (antarkelompok hari) berupa isian berlatar halaman, bukan margin: saat pita menempel di atas, baris
 * yang lewat di belakangnya tidak terlihat.
 */
/**
 * Jarak antarkelompok hari dibagi dua (pemilik 19/11/2026, Log Q-300: kartu ringkasan terlalu jauh dari kelompok tanggal
 * pertama): isian di atas pita tanggal hanya `space.sm` (juga jarak dari kartu ringkasan, dan jarak saat pita menempel di
 * atas), ditambah margin kecil ini di bawah baris terakhir satu hari: antarkelompok 12 dp (pemilik 19/11/2026, Log Q-301:
 * sebelumnya 16 dp terlalu jauh). Klasik Riwayat / Daftar Pembayaran: kartu baris sudah berjarak 8 dp sendiri, jadi
 * antarkelompok 16 dp tanpa margin ini. Dipakai juga oleh daftar lain yang memakai DayBand (rincian Laporan).
 */
export const dayGroupGap = (t: { space: { xs: number } }) => t.space.xs;

/**
 * Jarak antarkelompok yang terlihat (margin bawah kelompok + isian di atas pita) = 12 dp di kedua mode. Dipakai juga
 * sebagai jarak antarkartu daftar sejenis yang tanpa pita (tab Rencana & Sedang Belanja, pemilik 22/11/2026, Log Q-364),
 * supaya ketiga tab Rencana Belanja berjarak sama.
 */
export const dayGroupSpacing = (t: { space: { xs: number; sm: number } }) => t.space.sm + dayGroupGap(t);

// memo: judul hari di daftar panjang tidak digambar ulang saat daftar disambung halaman berikutnya (Log Q-439)
export const DayBand = memo(function DayBand({ title, attached = true, inset = 0, full, isFirst }: { title: string; attached?: boolean; inset?: number; full?: boolean; isFirst?: boolean }) {
  const { t } = useAppTheme();
  const content = (
    <>
      <Icon name="calendar-blank-outline" size={20} color={colors.primary} />
      <AppText variant="bodyStrong" style={styles.flex}>
        {title}
      </AppText>
    </>
  );
  if (full) {
    return (
      <View style={[styles.row, styles.day, styles.dayFull, { gap: t.space.xs, paddingHorizontal: size.screenGutter, paddingVertical: t.space.sm }]} accessibilityRole="header">
        {content}
      </View>
    );
  }
  return (
    // Jarak 8 dp di atas pita memisahkan hari ini dari baris hari sebelumnya; pita PERTAMA tanpa jarak itu, karena di atasnya
    // sudah ada jarak bawah blok cari (sebelumnya tertumpuk 16 + 8 dp, pemilik 06/12/2026, Log Q-511)
    <View style={{ backgroundColor: t.listBackground, paddingTop: isFirst ? 0 : t.space.sm, paddingBottom: attached ? 0 : t.space.xs, paddingHorizontal: inset }}>
      <View
        style={[
          styles.row,
          styles.day,
          // Sudut ditulis per sisi, bukan borderRadius + penimpa: di web gaya tetap (StyleSheet) kalah oleh gaya langsung,
          // sehingga sudut bawah pita tetap bulat dan pita tampak terpisah dari daftarnya (temuan pemilik 19/11/2026, Log Q-298)
          {
            gap: t.space.xs,
            paddingHorizontal: t.group.pad,
            paddingVertical: t.space.sm,
            borderTopLeftRadius: t.group.radius,
            borderTopRightRadius: t.group.radius,
            borderBottomLeftRadius: attached ? 0 : t.group.radius,
            borderBottomRightRadius: attached ? 0 : t.group.radius,
          },
        ]}
        accessibilityRole="header"
      >
        {content}
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center' },
  wrap: { flexWrap: 'wrap' },
  pushRight: { marginLeft: 'auto' },
  end: { justifyContent: 'flex-end' },
  alignEnd: { textAlign: 'right' },
  item: { overflow: 'hidden', backgroundColor: colors.surfaceContainerLowest },
  divider: { borderBottomWidth: size.line, borderBottomColor: colors.outlineVariant },
  day: { backgroundColor: colors.primarySoft, borderWidth: size.line, borderColor: colors.outlineVariant },
  dayFull: { borderLeftWidth: 0, borderRightWidth: 0 },
});
