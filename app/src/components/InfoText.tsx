import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { useAppTheme } from '@/theme/ThemeContext';
import { colors } from '@/theme/tokens';
import { AppText } from './AppText';
import { LineIcon } from './LineIcon';

/**
 * Keterangan bertanda ⓘ, dipakai HEMAT (pemilik 11/11/2026, Log Q-214 menggantikan Q-203): hanya untuk keterangan yang
 * menjawab "kenapa begini?" tentang keadaan tidak biasa atau yang bisa membingungkan (mis. alasan rugi, harga modal "—",
 * akibat memilih kategori, kenapa tombol tidak ada). Keterangan rutin (judul bagian, cara memakai daftar, asal data)
 * cukup teks kecil abu-abu tanpa ikon: ⓘ di mana-mana membuat layar penuh, tandanya tidak lagi bermakna, dan ⓘ di
 * aplikasi lain biasanya tombol sehingga user awam bisa mengetuknya. Tampilan sama dengan keterangan kolom isian (Field).
 * `size="body"` untuk penjelasan penting (alasan rugi di Ringkasan); bawaan huruf kecil.
 */
export function InfoText({ children, size = 'caption' }: { children: ReactNode; size?: 'caption' | 'body' }) {
  const { t } = useAppTheme();
  return (
    <View style={[styles.row, { gap: t.space.xs }]}>
      {/* Ikon di tengah baris pertama teks: satu baris = sejajar tengah, beberapa baris = sejajar baris pertama (Log Q-341) */}
      <LineIcon name="information-outline" color={colors.onSurfaceVariant} variant={size === 'body' ? 'body' : 'caption'} />
      <AppText variant={size === 'body' ? 'body' : 'caption'} color="onSurfaceVariant" style={styles.flex}>
        {children}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start' },
  flex: { flex: 1, minWidth: 0 },
});
