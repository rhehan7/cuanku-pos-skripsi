import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { useAppTheme } from '@/theme/ThemeContext';
import { colors } from '@/theme/tokens';
import { AppText } from './AppText';

/**
 * Satu kelompok isi halaman sebagai kartu (pemilik 28/11/2026, Log Q-405/Q-407/Q-408). Dipakai halaman Backup & Restore dan
 * Pengaturan Toko. Judul (+ keterangan singkat) di ATAS kartu, di latar halaman, sama dengan kartu Laporan (pemilik
 * 11/11/2026, Log Q-199: jelas memisahkan bagian, dan tidak terbaca sebagai baris pertama isi kartu); di dalam kartu hanya
 * isi, jadi nama kolom/pengaturan di dalamnya tidak bersaing dengan judul. Kartu = informasi, jadi rata (tidak timbul);
 * Klasik bergaris tepi jelas, Modern tanpa garis. Tombol di dalamnya tetap timbul di Klasik.
 */
export function SectionCard({ title, note, action, children }: { title: string; note?: string; action?: ReactNode; children: ReactNode }) {
  const { mode, t } = useAppTheme();
  const klasik = mode === 'klasik';
  return (
    <View style={{ gap: t.space.sm }}>
      <View style={{ gap: 2 }}>
        {/* `action` = pengendali seluruh kartu di samping judul, misalnya sakelar Backup otomatis (pemilik 04/12/2026, Log Q-467) */}
        <View style={[styles.titleRow, { gap: t.space.sm }]}>
          <AppText variant="section" accessibilityRole="header" style={styles.flex}>
            {title}
          </AppText>
          {action}
        </View>
        {note ? <AppText variant="caption">{note}</AppText> : null}
      </View>
      <View style={[styles.card, { borderRadius: t.radius.card, padding: t.space.md, gap: t.space.sm, borderWidth: klasik ? t.border.card : 0 }]}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  titleRow: { flexDirection: 'row', alignItems: 'center' },
  card: { backgroundColor: colors.surfaceContainerLowest, borderColor: colors.outline },
});
