import { useEffect, useReducer, useSyncExternalStore } from 'react';
import { StyleSheet, View } from 'react-native';

import { lockNow, rememberLeft, subscribeRemember } from '@/db/pin';
import { waitText } from '@/domain/pin';
import { useAppTheme } from '@/theme/ThemeContext';
import { colors, size } from '@/theme/tokens';
import { AppButton } from './AppButton';
import { AppText } from './AppText';
import { Icon } from './Icon';
import { useToast } from './Toast';

/**
 * Pita "PIN diingat · n menit lagi · [Kunci sekarang]" (pemilik 09/11/2026, Log Q-179): hanya tampil selama PIN pemilik
 * sedang diingat (pilihan "Tanya PIN" 5 / 15 menit, setelah PIN benar). Mengingatkan bahwa aksi penting sedang terbuka,
 * dan menutupnya langsung sebelum HP diserahkan ke kasir. Dipasang di bawah header setiap halaman dan di Dashboard.
 * Saat tidak diingat tidak menggambar apa pun (tanpa elemen tambahan di halaman).
 */
export function PinRememberBanner() {
  const { t } = useAppTheme();
  const toast = useToast();
  // Hidup/mati mengikuti perubahan "diingat" (PIN benar, Kunci sekarang, aplikasi ditinggalkan)
  const active = useSyncExternalStore(subscribeRemember, () => rememberLeft() > 0);
  // Selama tampil, sisa waktu diperbarui tiap detik; pita hilang sendiri saat waktunya habis
  const [, tick] = useReducer((count: number) => count + 1, 0);
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [active]);
  const left = rememberLeft();
  if (!active || left <= 0) return null;
  const text = left >= 60 ? `${Math.ceil(left / 60)} menit lagi` : waitText(left) + ' lagi';
  return (
    <View
      accessibilityLiveRegion="polite"
      style={[styles.bar, { gap: t.space.sm, paddingHorizontal: size.screenGutter, paddingVertical: t.space.xs }]}
    >
      <Icon name="lock-open-variant-outline" size={22} color={colors.onWarningContainer} />
      <AppText variant="bodyStrong" style={[styles.flex, { color: colors.onWarningContainer }]}>{`PIN diingat · ${text}`}</AppText>
      <AppButton label="Kunci sekarang" variant="warningOutline" compact accessibilityLabel="Kunci sekarang: tanya PIN lagi untuk aksi berikutnya"
        onPress={() => {
          lockNow();
          // Jangan pernah diam: jelaskan bahwa hanya sisa waktu ini yang ditutup; pilihan "Tanya PIN" tidak berubah (Log Q-180)
          toast.show('PIN dikunci. Aksi penting berikutnya meminta PIN lagi, lalu diingat lagi sesuai pilihan Tanya PIN.', 'info');
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.warningContainer },
  flex: { flex: 1, minWidth: 0 },
});
