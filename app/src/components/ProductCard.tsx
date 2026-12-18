import { Image, Pressable, StyleSheet, useWindowDimensions, View, type ViewStyle } from 'react-native';

import { raised } from '@/theme/raised';
import { useAppTheme } from '@/theme/ThemeContext';
import { colors, fontScaleFactor } from '@/theme/tokens';
import { AppText } from './AppText';
import { keepUnits } from './noBreak';
import { LIST_PRESS_DELAY, pressFeedback } from './feedback';
import { Icon, type IconName } from './Icon';
import { PressOverlay } from './PressOverlay';
import { StatusBadge, type BadgeKind } from './StatusBadge';

/** Warna area foto di Modern (pastel); Klasik selalu abu-abu netral. */
export type PhotoTone = 'primary' | 'tertiary' | 'accent';

const TONES: Record<PhotoTone, { bg: string; fg: string }> = {
  primary: { bg: colors.primaryContainer, fg: colors.onPrimaryContainer },
  tertiary: { bg: colors.tertiaryContainer, fg: colors.onTertiaryContainer },
  accent: { bg: colors.surfaceAccent, fg: colors.onSurfaceVariant },
};

interface ProductCardProps {
  name: string;
  /** Tidak ditulis bila kosong (kartu Catat Transaksi T-01: foto, nama, harga, stok saja, §2.1). */
  category?: string;
  /** Sudah diformat, misalnya "Rp2.000/pcs". */
  price: string;
  /** Sudah diformat, misalnya "Stok: 4 kg". */
  stock: string;
  /** Tanpa badge bila kosong (T-01 hanya menampilkan Habis, §2.1). */
  status?: Extract<BadgeKind, 'available' | 'low' | 'out'>;
  /**
   * Tidak bisa dipilih (mis. produk Habis di T-01): Klasik rata (tidak timbul), tanpa efek tekan dan getar; tetap bisa
   * ditekan supaya `onPress` menjelaskan alasannya (jangan pernah diam).
   */
  disabled?: boolean;
  /** Keterangan tambahan berwarna di bawah stok, mis. "Di keranjang: 2 pcs" di Catat Transaksi (Log Q-82 d). */
  note?: string;
  icon: IconName;
  /** Foto produk (Log Q-104); tanpa foto → ikon kategori di area yang sama. */
  photo?: string;
  tone?: PhotoTone;
  /**
   * Klasik berbentuk kartu grid berfoto seperti Modern (pembanding UAT Catat Transaksi, pemilik 18/11/2026, Log Q-286 C);
   * gaya Klasik tetap (timbul, garis tepi, huruf besar). Tanpa ini Klasik = baris 1 kolom.
   */
  tile?: boolean;
  onPress?: () => void;
  style?: ViewStyle;
}

/**
 * Kartu produk K-01e. Klasik (v2): baris 1 kolom — ikon kiri, nama + harga sebaris, kategori, stok + badge.
 * Modern: kartu grid dengan area foto pastel. Seluruh kartu bisa ditekan.
 */
export function ProductCard({ name, category, price, stock, status, disabled, note, icon, photo: photoUri, tone = 'primary', tile, onPress, style }: ProductCardProps) {
  const { mode, t, fontScale } = useAppTheme();
  const klasik = mode === 'klasik';
  // Susunan baris (Klasik biasa) atau kartu grid (Modern, dan Klasik pembanding UAT)
  const row = klasik && !tile;
  // Ruang sempit karena huruf besar dan/atau layar kecil: harga di baris sendiri di bawah nama, supaya nama mendapat lebar
  // penuh. Dulu nama dan harga sebaris sehingga nama terjepit dan katanya patah ("Air M / ineral", uji 05/12/2026 Klasik
  // 360×640 huruf 1,3). Aturan pasti dari lebar layar ÷ pembesaran huruf (huruf HP × Ukuran huruf aplikasi), bukan
  // pengukuran: lebar efektif di bawah 340 dp (mis. 360 dp + huruf 1,15; 393 dp + huruf 1,3) = susun ke bawah
  const { width, fontScale: systemScale } = useWindowDimensions();
  const isPriceStacked = row && width / (systemScale * fontScaleFactor[fontScale]) < 340;
  const photo = klasik ? { bg: colors.surfaceContainer, fg: colors.onSurfaceVariant } : TONES[tone];

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${price}, ${stock}${status === 'out' ? ', Habis' : ''}${note ? `, ${note}` : ''}`}
      accessibilityState={{ disabled: !!disabled }}
      aria-disabled={!!disabled}
      // Habis juga bergetar: ditekan → penjelasan (Log Q-290). Jeda: jari yang mulai menggulir daftar tidak bergetar
      onPressIn={() => pressFeedback(mode)}
      unstable_pressDelay={LIST_PRESS_DELAY}
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        {
          borderRadius: t.radius.card,
          borderWidth: t.border.card,
          borderColor: colors.outline,
          elevation: t.elevation.card,
        },
        // Klasik: seluruh kartu bisa ditekan → timbul seperti tile Dashboard (B.4 "yang timbul = bisa ditekan")
        row && styles.row,
        klasik && !disabled && raised('neutral', pressed),
        style,
      ]}
    >
      {({ pressed }) => (
        <>
          <View
            style={[
              styles.photo,
              // Berfoto: latar putih (umumnya latar foto produk juga putih, jadi sisi kiri-kanan menyatu); tanpa foto: warna kategori
              { backgroundColor: photoUri ? colors.surfaceContainerLowest : photo.bg },
              row
                ? { width: 56, height: 56, margin: t.space.md, marginRight: 0, borderRadius: t.radius.card }
                : { height: 96, margin: t.space.sm, marginBottom: 0, borderRadius: t.radius.card - 8 },
            ]}
          >
            {/* Foto (persegi) tampil utuh di area kartu Modern yang melebar: contain, bukan cover yang memotong atas-bawah (temuan
                pemilik 17/11/2026, Log Q-269); Klasik areanya persegi jadi tetap penuh. overflow hidden mengikuti sudut tumpul area */}
            {/* resizeMethod "resize" (Android): foto 512 px dimuat langsung seukuran area kartu (±96 dp), bukan dimuat penuh lalu
                diperkecil saat digambar. Jauh lebih ringan saat daftar berfoto digulir cepat (500 produk, Log Q-439) */}
            {photoUri ? (
              <Image source={{ uri: photoUri }} style={styles.image} resizeMode="contain" resizeMethod="resize" />
            ) : (
              <Icon name={icon} size={row ? 32 : 36} color={photo.fg} />
            )}
          </View>

          {row ? (
            <View style={[styles.flex, { padding: t.space.md, gap: 2 }]}>
              {isPriceStacked ? (
                <>
                  <AppText variant="bodyStrong">{name}</AppText>
                  <AppText variant="bodyStrong" num rupiah>{price}</AppText>
                </>
              ) : (
                <View style={[styles.line, styles.wrap]}>
                  <AppText variant="bodyStrong" style={styles.fill}>{name}</AppText>
                  <AppText variant="bodyStrong" num rupiah style={styles.noShrink}>{price}</AppText>
                </View>
              )}
              {category ? <AppText variant="caption">{category}</AppText> : null}
              <View style={[styles.line, styles.center]}>
                <AppText num style={styles.flex}>{keepUnits(stock)}</AppText>
                {status && <StatusBadge kind={status} />}
              </View>
              {note ? <Note text={note} strong /> : null}
            </View>
          ) : (
            <View style={{ paddingHorizontal: t.space.md, paddingTop: t.space.sm, paddingBottom: t.space.md, gap: 2 }}>
              <AppText variant="bodyStrong">{name}</AppText>
              {category ? <AppText variant="caption">{category}</AppText> : null}
              {/* Harga satu baris di kartu grid: mengecil bila sempit (huruf besar di layar kecil), tidak patah "Rp3.500/ / pcs"
                  (uji 05/12/2026 Modern 360×640 huruf 1,3, Log Q-494) */}
              <AppText variant="bodyStrong" num rupiah numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{price}</AppText>
              <AppText variant="caption" color="onSurface" num>{keepUnits(stock)}</AppText>
              {note ? <Note text={note} strong={klasik} /> : null}
              {status && (
                <View style={{ marginTop: t.space.xs }}>
                  <StatusBadge kind={status} />
                </View>
              )}
            </View>
          )}
          {pressed && !disabled && <PressOverlay contentColor={colors.onSurface} radius={t.radius.card} />}
        </>
      )}
    </Pressable>
  );
}

/** Keterangan berwarna utama dengan ikon keranjang (Klasik tebal supaya mudah terlihat user awam). */
function Note({ text, strong }: { text: string; strong?: boolean }) {
  return (
    <View style={[styles.line, styles.center, styles.note]}>
      <Icon name="cart-check" size={strong ? 20 : 18} color={colors.primary} />
      <AppText variant={strong ? 'bodyStrong' : 'caption'} num style={[styles.flex, { color: colors.primary }]}>
        {text}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  note: { gap: 4, marginTop: 2 },
  card: { backgroundColor: colors.surfaceContainerLowest, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'flex-start' },
  photo: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  image: { width: '100%', height: '100%' },
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  center: { alignItems: 'center' },
  flex: { flex: 1, minWidth: 0 },
  wrap: { flexWrap: 'wrap', justifyContent: 'space-between' },
  fill: { flexGrow: 1, flexShrink: 1, flexBasis: 'auto', minWidth: 0 },
  noShrink: { flexShrink: 0 },
});
