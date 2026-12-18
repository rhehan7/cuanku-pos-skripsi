import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { CartViewLine } from '@/db/keranjang';
import { formatQty } from '@/domain/keranjang';
import { formatStock } from '@/domain/produk';
import { formatRupiah } from '@/domain/rupiah';
import { useAppTheme } from '@/theme/ThemeContext';
import { colors, size } from '@/theme/tokens';
import { ActionButton } from './ActionButton';
import { AppText } from './AppText';
import { contentStyle } from './layout';
import { noBreak } from './noBreak';

/*
 * Bagian tampilan yang dipakai bersama Keranjang (T-05) dan Edit Transaksi (T-14): baris barang, baris angka, dan panel
 * bawah (panelnya juga Nota Pesanan).
 */

/** Selisih bertanda, mis. "+Rp500" / "−Rp200" (pembulatan). */
export const signedRupiah = (amount: number) => `${amount < 0 ? '−' : '+'}${formatRupiah(Math.abs(amount))}`;

/** Panel bawah tetap berisi angka dan tombol utama: selalu terlihat, di atas bilah navigasi HP. */
export function BottomPanel({ children }: { children: ReactNode }) {
  const { mode, t } = useAppTheme();
  const klasik = mode === 'klasik';
  const insets = useSafeAreaInsets();
  return (
    <View
      style={[
        styles.panel,
        {
          paddingHorizontal: size.screenGutter,
          paddingTop: t.space.md,
          paddingBottom: insets.bottom + t.space.md,
          borderTopWidth: klasik ? 2 : 0,
          boxShadow: klasik ? undefined : '0 -2px 8px 0 rgba(0,0,0,0.10)',
        },
      ]}
    >
      <View style={[contentStyle, { gap: t.space.sm }]}>{children}</View>
    </View>
  );
}

/** Baris angka panel bawah: nama di kiri, nominal di kanan (seperti nota). Dipakai juga Edit Transaksi (T-14). */
export function AmountRow({ label, value }: { label: string; value: string }) {
  const { t } = useAppTheme();
  return (
    <View style={[styles.row, { gap: t.space.sm }]}>
      <AppText style={styles.flex}>{label}</AppText>
      <AppText num>{value}</AppText>
    </View>
  );
}

interface CartItemRowProps {
  /** Item + data produk yang ditampilkan (Edit Transaksi: stok = stok tersedia termasuk jumlah di transaksi). */
  line: { item: CartViewLine['item']; product: Pick<CartViewLine['product'], 'name' | 'unit' | 'stock'> };
  final: number;
  calc: number;
  label: string | null;
  short: boolean;
  divider: boolean;
  onEdit: () => void;
  onRemove: () => void;
  /** Edit Transaksi (T-14, Log Q-174): "Baru" / "Diubah" di samping nama barang yang berubah. */
  tag?: string | null;
  /** Selisih pembulatan barang ini (mode Per item); 0 = tidak dibulatkan, tidak tampil. */
  rounding?: number;
}

/**
 * Satu barang di Keranjang (§2.3), berupa baris daftar dipisah garis tipis, seperti menulis nota di kertas (pemilik
 * 08/11/2026, Log Q-108 a; kartu v2 dibatalkan). Kiri: nama; jumlah + harga akhir (harga hitungan dicoret bila harganya
 * ditentukan sendiri lebih murah); label cara hitung bukan bawaan; selisih pembulatan barang (Per item); pesan stok kurang. Kanan: [Ubah] di atas [Hapus] dalam
 * satu kolom, selalu di tempat yang sama di setiap baris (Log Q-108 b). [Hapus] tanpa konfirmasi (barang mudah ditambah
 * lagi). Rincian hitungan tidak di sini (dilihat lewat [Ubah]).
 */
export function CartItemRow({ line, final, calc, label, short, divider, onEdit, onRemove, tag, rounding = 0 }: CartItemRowProps) {
  const { mode, t } = useAppTheme();
  const klasik = mode === 'klasik';
  const { item, product } = line;
  // [Ubah] lebih sering dipakai daripada [Hapus], jadi [Ubah] hijau menonjol dan [Hapus] netral (pemilik 08/11/2026, Log
  // Q-114 b); hapus barang dari keranjang tidak permanen (barang bisa ditambah lagi), jadi tidak perlu merah
  const remove = <ActionButton icon="trash-can-outline" label="Hapus" accessibilityLabel={`Hapus ${product.name}`} onPress={onRemove} />;
  const edit = <ActionButton icon="square-edit-outline" label="Ubah" accessibilityLabel={`Ubah ${product.name}`} primary onPress={onEdit} />;
  const notes = (
    <>
      {label && <AppText variant="caption">{label}</AppText>}
      {/* Barang yang harganya dibulatkan (pemilik 14/11/2026): kasir tahu asal "termasuk pembulatan" di Subtotal tanpa
          membuka Ubah, mis. saat pembeli bertanya kenapa harganya Rp19.500 */}
      {rounding !== 0 && (
        <AppText variant="caption" num>
          {noBreak(`termasuk pembulatan ${signedRupiah(rounding)}`)}
        </AppText>
      )}
      {short && (
        <AppText color="error">
          {noBreak(product.stock > 0 ? `Stok sekarang tinggal ${formatStock(product)}. Kurangi jumlahnya lewat Ubah.` : 'Stok sudah habis. Hapus barang ini dari keranjang.')}
        </AppText>
      )}
    </>
  );
  return (
    // Modern: jarak atas-bawah lebih rapat (pemilik 08/11/2026: baris terlalu luas, Log Q-109 b)
    <View style={[styles.row, styles.top, { paddingVertical: klasik ? t.space.md : 12, gap: t.space.sm }, divider && styles.divider]}>
      <View style={[styles.flex, { gap: t.space.xs }]}>
        <AppText variant="bodyStrong">
          {product.name}
          {/* Tanda kecil berwarna (bukan tombol) supaya barang yang berubah terlihat sekilas */}
          {/* Spasi tak-terputus antara "·" dan tanda: bila tidak muat, "· Diubah" turun bersama (bukan "·" tertinggal) */}
          {tag ? <AppText variant="caption" color="primary">{` · ${tag}`}</AppText> : null}
        </AppText>
        <View style={[styles.row, styles.wrap, { columnGap: t.space.sm }]}>
          {/* Jumlah tidak dipatah ("600 gram" utuh); bila tidak muat sebaris dengan harga, harga turun ke baris berikutnya */}
          <AppText num style={styles.qty}>
            {noBreak(formatQty(product, item.qty))}
          </AppText>
          {/* marginLeft auto: harga tetap rata kanan, juga saat turun ke baris berikutnya */}
          <View style={[styles.row, styles.right, { gap: t.space.sm }]}>
            {calc > final && (
              <AppText num color="onSurfaceVariant" style={styles.strike} accessibilityLabel={`Harga awal ${formatRupiah(calc)}`}>
                {formatRupiah(calc)}
              </AppText>
            )}
            <AppText variant="bodyStrong" num accessibilityLabel={`Harga ${formatRupiah(final)}`}>
              {formatRupiah(final)}
            </AppText>
          </View>
        </View>
        {notes}
      </View>
      {/* Kolom tombol di kanan, harga berakhir tepat di depannya; [Hapus] di atas (sejajar nama), [Ubah] di bawah.
          Klasik: tombol berlabel, lebar sama, berjarak supaya tidak salah pencet (Log Q-110 b, c). Modern: ikon datar;
          margin negatif = bidang tekan tetap 48 dp tanpa menambah tinggi baris, ikon sejajar tepi kanan isi
          (pemilik 08/11/2026, Log Q-111 a) */}
      <View style={klasik ? [styles.actions, { gap: t.space.md }] : styles.iconCol}>
        {remove}
        {edit}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  wrap: { flexWrap: 'wrap' },
  top: { alignItems: 'flex-start' },
  qty: { flexGrow: 1, flexShrink: 0 },
  right: { marginLeft: 'auto' },
  divider: { borderTopWidth: size.line, borderTopColor: colors.outlineVariant },
  actions: { alignItems: 'stretch' },
  // −16 = jarak dalam tombol 12 + jarak gambar ikon di kotaknya 4: gambar tong sampah/pensil tepat di tepi kanan isi,
  // segaris dengan tulisan [Kosongkan] di header (pemilik 08/11/2026, Log Q-119)
  iconCol: { marginVertical: -12, marginRight: -16 },
  strike: { textDecorationLine: 'line-through' },
  panel: { backgroundColor: colors.surfaceContainerLowest, borderTopColor: colors.outlineVariant },
});
