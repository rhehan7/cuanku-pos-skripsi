import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { useAppTheme } from '@/theme/ThemeContext';
import { colors, size } from '@/theme/tokens';
import { AppText } from './AppText';

/** Judul bagian di layar pratinjau komponen (bukan bagian UI aplikasi). */
export function PreviewSection({ title, note, bleed, children }: { title: string; note?: string; bleed?: boolean; children: ReactNode }) {
  const { t } = useAppTheme();
  return (
    <View style={{ marginTop: t.space.xl }}>
      <View style={[styles.head, { marginHorizontal: size.screenGutter, marginBottom: t.space.md }]}>
        <AppText variant="section">{title}</AppText>
        {note ? <AppText variant="caption">{note}</AppText> : null}
      </View>
      <View style={bleed ? undefined : { paddingHorizontal: size.screenGutter, gap: t.space.md }}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  head: { gap: 2, paddingBottom: 6, borderBottomWidth: size.line, borderBottomColor: colors.outlineVariant },
});
