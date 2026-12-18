import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from './AppText';
import { pressFeedback } from './feedback';
import { Icon } from './Icon';
import { InfoText } from './InfoText';
import type { adjustSummary } from '@/domain/sesuaikan-stok';
import { useAppTheme } from '@/theme/ThemeContext';
import { colors, size } from '@/theme/tokens';

/** Bagian kecil halaman Sesuaikan Stok (P-09/P-10, Fitur 1 §1.8): Ringkasan Perubahan, baris nilai, dan isian terkunci mode Riwayat. */

const HARGA_MODAL_LABEL = 'Harga Modal (Rata-rata)';

/**
 * Ringkasan Perubahan (§1.8): hanya informasi (rata). Setiap baris "sebelum → sesudah"; angka yang berubah ditebalkan
 * supaya terlihat apa yang terjadi bila disimpan. Diperbarui setiap isian berubah.
 */
export function Summary({ rows, note }: { rows: ReturnType<typeof adjustSummary>; note: string | null }) {
  const { mode, t } = useAppTheme();
  const klasik = mode === 'klasik';
  return (
    <View style={[styles.card, { borderRadius: t.radius.card, borderWidth: klasik ? t.border.card : 0, elevation: t.elevation.card, padding: t.space.md, gap: t.space.sm }]}>
      <AppText variant="section" accessibilityRole="header">
        Ringkasan Perubahan
      </AppText>
      {rows.map((row, i) => (
        <View key={row.label} style={{ gap: t.space.sm }}>
          {i > 0 ? <View style={styles.divider} /> : null}
          <View
            style={[styles.info, { columnGap: t.space.md }]}
            accessible
            accessibilityLabel={row.changed ? `${row.label}: dari ${row.before} menjadi ${row.after}` : `${row.label}: ${row.before}, tidak berubah`}
          >
            <AppText color="onSurfaceVariant">{row.label}</AppText>
            <AppText num style={styles.value}>
              {row.changed ? `${row.before} → ` : row.before}
              {row.changed ? (
                <AppText variant="bodyStrong" num>
                  {row.after}
                </AppText>
              ) : null}
            </AppText>
          </View>
          {/* Keterangan pembulatan tepat di bawah baris Harga Modal, ber-ⓘ (pemilik 20/11/2026, Log Q-335): menjawab "kenapa
              hitunganku tidak pas?" untuk angka yang memang dibulatkan */}
          {row.label === HARGA_MODAL_LABEL && note ? <InfoText>{note}</InfoText> : null}
        </View>
      ))}
    </View>
  );
}

/** Satu baris "nama … nilai": nilai rata kanan; bila tidak muat sebaris, turun ke baris berikutnya (tetap rata kanan). */
export function InfoRow({ label, value }: { label: string; value: string }) {
  const { t } = useAppTheme();
  return (
    <View style={[styles.info, { columnGap: t.space.md }]} accessible accessibilityLabel={`${label}: ${value === '—' ? 'belum ada, isi jumlah dan total biaya' : value}`}>
      <AppText color="onSurfaceVariant">{label}</AppText>
      <AppText variant="bodyStrong" num style={styles.value}>
        {value}
      </AppText>
    </View>
  );
}

/** Isian terkunci mode Riwayat (rata + gembok, seperti kolom terkunci); ditekan → penjelasan di mana mengubahnya. */
export function LockedRow({ label, value, onPress }: { label: string; value: string; onPress: () => void }) {
  const { mode, t } = useAppTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${value}, terkunci`}
      onPressIn={() => pressFeedback(mode)}
      onPress={onPress}
      style={[styles.locked, { borderRadius: t.radius.field, paddingHorizontal: t.space.md, paddingVertical: t.space.sm, columnGap: t.space.md }]}
    >
      <AppText color="onSurfaceVariant">{label}</AppText>
      <View style={[styles.lockedValue, { gap: t.space.sm }]}>
        <AppText variant="bodyStrong" num>
          {value}
        </AppText>
        <Icon name="lock-outline" size={20} color={colors.onSurfaceVariant} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surfaceContainerLowest, borderColor: colors.outline },
  divider: { height: 1, backgroundColor: colors.outlineVariant },
  info: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', minHeight: size.touchMin, alignContent: 'center' },
  value: { marginLeft: 'auto', textAlign: 'right' },
  locked: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    // Baris (satu atau dua) selalu di tengah tinggi kolom (pemilik 03/11/2026: isi tampak terlalu ke atas)
    alignContent: 'center',
    justifyContent: 'space-between',
    minHeight: size.field,
    backgroundColor: colors.surfaceContainer,
  },
  lockedValue: { marginLeft: 'auto', flexDirection: 'row', alignItems: 'center' },
});
