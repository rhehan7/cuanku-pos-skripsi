import { Image, StyleSheet, View } from 'react-native';

import { useAppTheme } from '@/theme/ThemeContext';
import type { QrisSetting } from '@/db/pengaturan';
import { formatRupiah } from '@/domain/rupiah';
import { colors, size } from '@/theme/tokens';
import { AppText } from './AppText';

/**
 * Gambar QRIS toko di tengah kotak putih bergaris tepi tipis (§2.6 Pembayaran, Pengaturan Toko → QRIS, pembayaran hutang).
 * Latar selalu putih (surfaceContainerLowest), juga kelak di tema gelap, karena QR harus hitam di atas putih supaya bisa dipindai. `size` = sisi gambar (dp), bawaan 200.
 */
export function QrisImage({ qris, size = 200, onLoad }: { qris: NonNullable<QrisSetting>; size?: number; onLoad?: () => void }) {
  const { t } = useAppTheme();
  return (
    <View style={[styles.box, { borderRadius: t.radius.card, padding: t.space.md, gap: t.space.xs }]} accessible accessibilityLabel="Gambar QRIS toko">
      {/* Foto QRIS toko tidak selalu persegi: "contain" supaya seluruh kode terlihat utuh untuk dipindai */}
      {/* onLoad: gambar sudah tampil, mis. sebelum nota pesanan dijadikan gambar (Log Q-285) */}
      <Image source={{ uri: qris.uri }} style={{ width: size, height: size }} resizeMode="contain" onLoad={onLoad} />
    </View>
  );
}

/**
 * Isi pembayaran QRIS (§2.6): gambar QRIS toko + nominal yang harus diketik pembeli (QRIS statis tidak membawa nominal),
 * lalu kasir mengecek notifikasi aplikasi merchant sebelum menyimpan. Dipakai Pembayaran (lunas & Bayar sebagian) dan
 * Terima Pembayaran hutang.
 */
export function QrisPayment({ qris, amount, size }: { qris: NonNullable<QrisSetting>; amount: number; size?: number }) {
  const { t } = useAppTheme();
  return (
    <View style={{ gap: t.space.sm, marginTop: t.space.xs }}>
      <QrisImage qris={qris} size={size} />
      <AppText style={styles.center}>
        {'Minta pembeli memindai dan membayar '}
        <AppText variant="bodyStrong" num>
          {formatRupiah(amount)}
        </AppText>
        {', lalu cek notifikasi di aplikasi merchant.'}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { textAlign: 'center' },
  box: { alignSelf: 'center', alignItems: 'center', backgroundColor: colors.surfaceContainerLowest, borderWidth: size.line, borderColor: colors.outlineVariant },
});
