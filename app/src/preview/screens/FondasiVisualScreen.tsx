import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ActionButton } from '@/components/ActionButton';
import { AppButton } from '@/components/AppButton';
import { AppHeader } from '@/components/AppHeader';
import { AppText } from '@/components/AppText';
import { Field } from '@/components/Field';
import { useGrid } from '@/components/grid';
import { Icon } from '@/components/Icon';
import { contentStyle, useScrollEndSpace } from '@/components/layout';
import { ListRow } from '@/components/ListRow';
import { ModeSwitch } from '@/components/ModeSwitch';
import { noBreak } from '@/components/noBreak';
import { MenuTile } from '@/components/MenuTile';
import { PickerField } from '@/components/PickerField';
import { PreviewSection as Section } from '@/components/PreviewSection';
import { ProductCard } from '@/components/ProductCard';
import { StatusBadge } from '@/components/StatusBadge';
import { useToast } from '@/components/Toast';
import { useAppTheme } from '@/theme/ThemeContext';
import { colors, size } from '@/theme/tokens';

/** K-01 Fondasi visual: semua komponen dasar dalam mode aktif. */
export default function FondasiVisualScreen() {
  const { mode, t } = useAppTheme();
  // Isi berakhir di atas bilah navigasi HP + jarak lega (Log Q-383)
  const endSpace = useScrollEndSpace();
  const klasik = mode === 'klasik';
  const [productName, setProductName] = useState('Kopi ABC');
  // Contoh validasi nama unik (spesifikasi 1.4: unik tanpa membedakan huruf besar/kecil)
  const [dupName, setDupName] = useState('kopi abc');
  const dupError = dupName.trim().toLowerCase() === 'kopi abc';
  const toast = useToast();
  const tap = (what: string) => () => toast.show(`Ditekan: ${what}`, 'info');
  const [category, setCategory] = useState<string | null>(null);

  const productGap = klasik ? t.space.sm : t.space.md;
  const productGrid = useGrid(productGap, { scaleWithText: true });
  const tileGrid = useGrid(klasik ? t.space.sm : t.space.md, { count: 4 });

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: t.screenBackground }]} edges={['left', 'right']}>
      <AppHeader title={`Fondasi visual (${noBreak('K-01')})`} onBack={() => router.back()} />
      <ScrollView contentContainerStyle={[contentStyle, { paddingBottom: endSpace }]}>
        <View style={{ paddingHorizontal: size.screenGutter, paddingTop: t.space.lg, gap: t.space.sm }}>
          <AppText variant="caption">Pratinjau komponen dasar. Pilih mode tampilan:</AppText>
          <ModeSwitch />
        </View>

        <Section title="Tipografi">
          <AppText variant="title">Kelola Produk &amp; Stok</AppText>
          <AppText variant="section">Ringkasan hari ini</AppText>
          <AppText>Minta pembeli memindai dan membayar Rp57.500, lalu cek notifikasi di aplikasi merchant.</AppText>
          <AppText variant="caption">Stok 3 pcs · Min 10 pcs</AppText>
          <AppText variant="amount">Rp57.500</AppText>
          <AppText variant="keypad">7  8  9  ¼  ½  ¾</AppText>
          <View style={{ gap: 2 }}>
            {[
              ['Total', 'Rp412.000'],
              ['Budi Santoso', 'Rp52.500'],
              ['Siti Rahma', 'Rp18.000'],
            ].map(([n, v]) => (
              <View key={n} style={styles.spread}>
                <AppText style={styles.shrink}>{n}</AppText>
                <AppText variant="bodyStrong" num style={styles.noShrink}>{v}</AppText>
              </View>
            ))}
          </View>
        </Section>

        <Section title="Header" bleed>
          <AppHeader title="Kelola Produk & Stok" onBack={tap('Kembali')} />
          <View style={{ height: t.space.md }} />
          <AppHeader
            title="Budi Santoso"
            onBack={tap('Kembali')}
            action={{ icon: 'square-edit-outline', label: 'Edit', accessibilityLabel: 'Edit Pelanggan', onPress: tap('Edit Pelanggan') }}
          />
        </Section>

        <Section title="Tombol" note="Tekan untuk melihat efeknya (Klasik: tombol timbul turun saat ditekan, digelapkan + getar; tombol nonaktif rata)">
          <AppButton label="Simpan Transaksi" icon="check" onPress={tap('Simpan Transaksi')} />
          <AppButton label="Kirim pengingat (WhatsApp)" icon="whatsapp" variant="secondary" onPress={tap('Kirim pengingat')} />
          <AppButton label="Batalkan Transaksi" icon="close-circle-outline" variant="danger" onPress={tap('Batalkan Transaksi')} />
          <AppButton label="Hapus dari Keranjang" icon="trash-can-outline" variant="dangerOutline" onPress={tap('Hapus dari Keranjang')} />
          <AppButton label="Simpan Transaksi" icon="check" disabled disabledReason="Uang diterima masih kurang Rp7.500" />
          <AppButton label="Batal" variant="text" onPress={tap('Batal')} />
          <View style={[styles.wrap, { gap: t.space.sm }]}>
            <ActionButton icon="trash-can-outline" label="Hapus" danger onPress={tap('Hapus')} />
            <ActionButton icon="close" label="Tutup" onPress={tap('Tutup')} />
            <ActionButton icon="magnify" label="Cari" onPress={tap('Cari')} />
          </View>
        </Section>

        <Section title="Kolom isian">
          <Field label="Nama Produk" required value={productName} onChangeText={setProductName} />
          <AppText variant="caption">Kolom teks biasa: bisa diketik dengan keyboard HP.</AppText>
          <PickerField
            label="Kategori"
            required
            placeholder="Pilih kategori"
            sheetTitle="Pilih kategori"
            options={[
              { value: 'sembako', label: 'Sembako' },
              { value: 'minuman', label: 'Minuman' },
              { value: 'makanan-ringan', label: 'Makanan Ringan' },
            ]}
            value={category}
            onChange={setCategory}
          />
          <AppText variant="caption">{noBreak('Kolom pilihan: membuka daftar dari bawah (bottom sheet K-05).')}</AppText>
          <Field
            label="Harga Jual"
            required
            value="Rp2.000"
            suffix="/pcs"
            num
            state="active"
            onPress={tap(noBreak('Harga Jual — diisi lewat Keypad Rupiah, dibuat di K-04'))}
          />
          <PreviewNote>{noBreak('Contoh tampilan kolom uang yang sedang diisi. Kolom uang yang bisa diisi ada di halaman K-04 Keypad Rupiah.')}</PreviewNote>
          <Field
            label="Nama Produk"
            required
            value={dupName}
            onChangeText={setDupName}
            state={dupError ? 'error' : 'normal'}
            message={dupError ? 'Nama ini sudah dipakai produk lain. Pakai nama lain.' : undefined}
          />
          <AppText variant="caption">
            Contoh error yang bisa dicoba: nama &quot;Kopi ABC&quot; sudah dipakai, jadi pesan merah muncul selama isinya
            sama (huruf besar/kecil tidak dibedakan). Ganti namanya, pesan hilang.
          </AppText>
          <Field label="Harga Modal (Rata-rata)" value="Rp26.500/kg" num state="locked" message="Dihitung otomatis dari harga beli. Tidak bisa diubah di sini." />
          <AppText variant="caption">Kolom terkunci memang tidak bisa diubah: nilainya dihitung aplikasi.</AppText>
        </Section>

        <Section title="Kartu produk">
          <View style={[styles.wrap, { gap: productGap }]}>
            {[
              { name: 'Kopi ABC', category: 'Minuman', price: 'Rp2.000/pcs', stock: 'Stok: 25 pcs', status: 'available', icon: 'cup-outline', tone: 'primary' },
              { name: 'Gula Pasir', category: 'Sembako', price: 'Rp17.000/kg', stock: 'Stok: 4 kg', status: 'low', icon: 'basket-outline', tone: 'tertiary' },
              { name: 'Telur Ayam', category: 'Sembako', price: 'Rp30.500/kg', stock: 'Stok: 0 kg', status: 'out', icon: 'basket-outline', tone: 'accent' },
            ].map((p) => (
              <ProductCard
                key={p.name}
                name={p.name}
                category={p.category}
                price={p.price}
                stock={p.stock}
                status={p.status as 'available' | 'low' | 'out'}
                icon={p.icon as 'cup-outline' | 'basket-outline'}
                tone={p.tone as 'primary' | 'tertiary' | 'accent'}
                onPress={tap(p.name)}
                style={klasik ? styles.fullWidth : { width: productGrid.itemWidth }}
              />
            ))}
          </View>
        </Section>

        <Section title="Badge status & label">
          <View style={[styles.wrap, { gap: t.space.sm }]}>
            {(['available', 'low', 'out', 'qris', 'debtOpen', 'debtPaid', 'cancelled'] as const).map((k) => (
              <StatusBadge key={k} kind={k} />
            ))}
          </View>
        </Section>

        <Section title="Item daftar" bleed>
          <View
            style={
              klasik
                ? { backgroundColor: colors.surfaceContainerLowest, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.outlineVariant }
                : { backgroundColor: colors.surfaceContainerLowest, marginHorizontal: size.screenGutter, borderRadius: t.radius.card, elevation: t.elevation.card, overflow: 'hidden' }
            }
          >
            <ListRow meta="09 Okt · 17:42" metaRight="TRX-261009-0012" title="Budi" amount="Rp57.500" onPress={tap('TRX-261009-0012')} />
            <ListRow divider meta="09 Okt · 16:05" metaRight="TRX-261009-0011" title="Pembeli Tanpa Nama" amount="Rp12.000" labels={['qris']} onPress={tap('TRX-261009-0011')} />
            <ListRow divider meta="09 Okt · 15:30" metaRight="TRX-261009-0010" title="Siti" amount="Rp30.000" labels={['cancelled']} muted onPress={tap('TRX-261009-0010')} />
          </View>
        </Section>

        <Section title="Tile menu Dashboard">
          <View style={[styles.wrap, { gap: klasik ? t.space.sm : t.space.md }]}>
            <MenuTile icon="cash-register" label="Catat Transaksi" tone="primary" style={{ width: tileGrid.itemWidth }} onPress={tap('Catat Transaksi')} />
            <MenuTile icon="package-variant-closed" label="Kelola Produk & Stok" tone="a" style={{ width: tileGrid.itemWidth }} onPress={tap('Kelola Produk & Stok')} />
            <MenuTile icon="notebook-outline" label="Hutang" sub="Total Rp412.000" tone="b" style={{ width: tileGrid.itemWidth }} onPress={tap('Hutang')} />
            <MenuTile icon="cog-outline" label="Pengaturan Toko" tone="c" style={{ width: tileGrid.itemWidth }} onPress={tap('Pengaturan Toko')} />
          </View>
        </Section>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  spread: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 },
  // Nominal tidak pernah dipatah di tengah; nama yang turun ke baris berikutnya
  shrink: { flexShrink: 1 },
  noShrink: { flexShrink: 0 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap' },
  fullWidth: { width: '100%' },
  note: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, marginTop: -6 },
});

/** Label untuk contoh yang hanya tampilan (aturan "tidak ada contoh mati": jelaskan kenapa belum berfungsi). */
function PreviewNote({ children }: { children: string }) {
  return (
    <View style={styles.note}>
      <Icon name="information-outline" size={18} color={colors.onSurfaceVariant} />
      <AppText variant="caption" style={styles.flex}>
        {children}
      </AppText>
    </View>
  );
}
