import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useAppTheme } from '@/theme/ThemeContext';
import { colors, size } from '@/theme/tokens';
import { AppButton } from './AppButton';
import { AppText } from './AppText';
import { pressFeedback } from './feedback';
import { Icon, type IconName } from './Icon';
import { LineIcon } from './LineIcon';
import { PressOverlay } from './PressOverlay';

export type NoticeTone = 'info' | 'warning' | 'error' | 'success';

const TONE: Record<NoticeTone, { bg: string; fg: string; icon: IconName }> = {
  info: { bg: colors.secondaryContainer, fg: colors.onSecondaryContainer, icon: 'information-outline' },
  warning: { bg: colors.warningContainer, fg: colors.onWarningContainer, icon: 'alert-outline' },
  error: { bg: colors.errorContainer, fg: colors.onErrorContainer, icon: 'alert-circle-outline' },
  success: { bg: colors.successContainer, fg: colors.onSuccessContainer, icon: 'check-circle-outline' },
};

/** Warna teks kotak pesan, untuk isi berbentuk komponen (mis. pesan berbagian tebal) supaya sewarna dengan judulnya. */
export const noticeForeground = (tone: NoticeTone) => TONE[tone].fg;

interface NoticeProps {
  tone: NoticeTone;
  /** Kalimat utama (tebal). */
  title: string;
  /** Penjelasan / apa yang bisa dilakukan. */
  children?: ReactNode;
  action?: { label: string; icon?: IconName; onPress: () => void };
  /**
   * Pesan boleh ditutup user (pemilik 04/12/2026, Log Q-474): Klasik [Tutup] berlabel di samping tombol aksi, Modern ✕ saja
   * di pojok kanan atas (ikon familiar, Q-21b). Yang menyimpan "sudah ditutup" adalah pemakainya.
   */
  onDismiss?: () => void;
}

/**
 * Kotak pesan di dalam halaman (banner, hasil pemeriksaan). Rata karena berupa informasi; hanya tombol aksinya
 * yang timbul di Klasik (B.4: yang timbul = bisa ditekan).
 */
export function Notice({ tone, title, children, action, onDismiss }: NoticeProps) {
  const { mode, t } = useAppTheme();
  const klasik = mode === 'klasik';
  const look = TONE[tone];
  const hasKlasikClose = !!onDismiss && klasik;
  return (
    <View
      accessibilityLiveRegion="polite"
      accessibilityRole={tone === 'error' || tone === 'warning' ? 'alert' : undefined}
      style={[styles.box, { backgroundColor: look.bg, borderRadius: t.radius.card, padding: t.space.md, gap: t.space.sm }]}
    >
      <View style={[styles.row, { gap: t.space.sm }]}>
        {/* Ikon di tengah baris pertama judul (Log Q-348) */}
        <LineIcon name={look.icon} size={24} color={look.fg} variant="bodyStrong" />
        <View style={[styles.flex, { gap: 2 }]}>
          <AppText variant="bodyStrong" style={{ color: look.fg }}>
            {title}
          </AppText>
          {typeof children === 'string' ? <AppText style={{ color: look.fg }}>{children}</AppText> : children}
        </View>
        {onDismiss && !klasik && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Tutup pesan"
            onPressIn={() => pressFeedback(mode)}
            onPress={onDismiss}
            // Area sentuh 48 dp, tetapi ikon 24 dp sejajar tepi atas & kanan isi kotak: kelebihannya ditarik keluar dengan
            // margin negatif, supaya kotak tidak bertambah tinggi
            style={[styles.close, { width: size.touchMin, height: size.touchMin, margin: -(size.touchMin - 24) / 2 }]}
          >
            {({ pressed }) => (
              <>
                <Icon name="close" size={24} color={look.fg} />
                {pressed && <PressOverlay contentColor={look.fg} radius={999} />}
              </>
            )}
          </Pressable>
        )}
      </View>
      {(action || hasKlasikClose) && (
        <View style={[styles.actions, { gap: t.space.sm }]}>
          {action && (
            <View style={styles.actionSlot}>
              <AppButton label={action.label} icon={action.icon} variant="secondary" onPress={action.onPress} />
            </View>
          )}
          {/* Sama lebar dengan tombol aksi, keduanya memenuhi satu baris bila muat (pemilik 04/12/2026, Log Q-475) */}
          {hasKlasikClose && (
            <View style={styles.actionSlot}>
              <AppButton label="Tutup" variant="secondary" onPress={onDismiss} />
            </View>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignSelf: 'stretch' },
  row: { flexDirection: 'row', alignItems: 'flex-start' },
  flex: { flex: 1, minWidth: 0 },
  close: { alignItems: 'center', justifyContent: 'center', borderRadius: 999 },
  // Tombol aksi + [Tutup] Klasik sebaris, turun baris bila tidak muat (huruf besar)
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' },
  actionSlot: { flexGrow: 1, flexBasis: 120 },
});
