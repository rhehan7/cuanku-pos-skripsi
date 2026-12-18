import { router } from 'expo-router';
import { memo, useDeferredValue, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { preview } from '@/build/preview';
import { PageList } from '@/components/PageList';
import { AppButton } from '@/components/AppButton';
import { AppHeader } from '@/components/AppHeader';
import { AppText } from '@/components/AppText';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Icon } from '@/components/Icon';
import { contentStyle, useScrollEndSpace, useSearchRowSpace } from '@/components/layout';
import { noBreak } from '@/components/noBreak';
import { PelangganDialog } from '@/components/PelangganDialog';
import { NameRow } from '@/components/NameRow';
import { SearchField } from '@/components/SearchField';
import { ActionSheet } from '@/components/Sheet';
import { useToast } from '@/components/Toast';
import { useFocusData } from '@/components/useFocusData';
import { useSafeSave } from '@/components/useSafeSave';
import { loadCart, saveCart } from '@/db/keranjang';
import { archiveCustomer, listCustomers } from '@/db/pelanggan';
import { customerDebt } from '@/db/transaksi';
import { formatRupiah } from '@/domain/rupiah';
import { setCustomer } from '@/domain/keranjang';
import { formatPhone, searchCustomers, showCustomerSearch, type Customer } from '@/domain/pelanggan';
import { useAppTheme } from '@/theme/ThemeContext';
import { colors, size } from '@/theme/tokens';

const phoneText = (customer: Customer) => (customer.phone ? formatPhone(customer.phone) : 'Belum ada No. HP');

/**
 * T-20 Kelola Pelanggan (Fitur 2 §2.4, pemilik 08/11/2026, Log Q-122): dibuka dari [Ubah data pelanggan] di Pilih
 * Pelanggan, polanya sama dengan Kelola Kategori (P-12): daftar pelanggan + No. HP; tekan pelanggan → action sheet [Ubah
 * Data Pelanggan] / [Hapus Pelanggan]; FAB [Tambah Pelanggan]. Ubah nama otomatis tampil di semua transaksi lamanya
 * (transaksi menyimpan ID). Hapus = arsip; transaksi lama tetap atas nama pelanggan itu.
 */
export default function KelolaPelangganScreen() {
  const { mode, t } = useAppTheme();
  // Jarak di atas & bawah baris kolom cari (Log Q-491)
  const searchSpace = useSearchRowSpace();
  const klasik = mode === 'klasik';
  const toast = useToast();
  const safeSave = useSafeSave();
  const endSpace = useScrollEndSpace();
  // Dibaca saat halaman dibuat dan setiap tampil lagi, tanpa menggambar ulang bila isinya sama (useFocusData)
  const [list, reload] = useFocusData(listCustomers);
  const [query, setQuery] = useState('');
  // Ketikan langsung tampil; daftar disaring sesudahnya (useDeferredValue, sama dengan kolom cari lain, Log Q-439)
  const searchQuery = useDeferredValue(query);
  const searching = searchQuery.trim() !== '';
  const shown = useMemo(() => searchCustomers(list, searchQuery), [list, searchQuery]);
  const [selected, setSelected] = useState<Customer | null>(null);
  // Dialog tambah (isi awal nama) / ubah / konfirmasi hapus; hanya satu yang terbuka
  const [adding, setAdding] = useState<string | null>(null);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [deleting, setDeleting] = useState<{ customer: Customer; inCart: boolean } | null>(null);
  // Pelanggan yang masih berhutang tidak bisa dihapus: dijelaskan (jangan pernah diam)
  const [owing, setOwing] = useState<{ customer: Customer; debt: number } | null>(null);

  const gone = () => {
    reload();
    toast.show('Pelanggan ini sudah tidak ada (mungkin baru dihapus). Daftar sudah diperbarui.', 'info');
  };

  // Pelanggan yang dipilih di keranjang yang sedang berjalan: dijelaskan saat akan dihapus
  const askDelete = (targetCustomer: Customer) => {
    const debt = customerDebt(targetCustomer.id);
    if (debt > 0) setOwing({ customer: targetCustomer, debt });
    else setDeleting({ customer: targetCustomer, inCart: loadCart().customerId === targetCustomer.id });
  };
  const confirmDelete = () => {
    if (!deleting) return;
    const { customer, inCart } = deleting;
    const saveResult = safeSave(() => {
      const res = archiveCustomer(customer.id);
      // Keranjang yang sedang memakai pelanggan ini kembali Tanpa nama (tidak menyimpan ID pelanggan yang sudah dihapus)
      if (res.ok && inCart) {
        const cart = loadCart();
        if (cart.customerId === customer.id) saveCart(setCustomer(cart, null, new Date()));
      }
      return res;
    }, 'pelanggan');
    if (!saveResult) return;
    setDeleting(null);
    if (!saveResult.ok) {
      // Hutang baru tercatat setelah dialog dibuka (jarang): jelaskan, bukan "sudah tidak ada"
      if ('owes' in saveResult) setOwing({ customer, debt: customerDebt(customer.id) });
      else if ('hasOrder' in saveResult) toast.show(noBreak(`${customer.name} masih punya pesanan yang belum dibayar, jadi belum bisa dihapus. Bayar atau batalkan pesanannya dulu di menu Pesanan.`), 'error');
      else gone();
      return;
    }
    reload();
    toast.show(noBreak(`Pelanggan ${saveResult.name} dihapus.`), 'success');
  };

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: t.screenBackground }]} edges={['left', 'right']}>
      {/* [+ Tambah] di header, bukan tombol melayang (pemilik 28/11/2026, Log Q-393): menambah jarang dibanding melihat daftar
          (ramai hanya di awal memakai aplikasi), dan tombol melayang menutupi isi baris terakhir yang terlihat. Daftar kosong
          tetap punya tombol besar di tengah */}
      <AppHeader
        title="Kelola Pelanggan"
        onBack={() => router.back()}
        action={list.length > 0 ? { icon: 'plus', label: 'Tambah', accessibilityLabel: 'Tambah Pelanggan', onPress: () => setAdding('') } : undefined}
      />
      {/* Bagian atas tetap: kolom cari (bila pelanggan lebih dari 8) dan keterangan selalu terlihat */}
      <View style={[contentStyle, { paddingHorizontal: size.screenGutter, paddingTop: searchSpace, paddingBottom: t.space.sm, gap: searchSpace }]}>
        {/* Kolom cari dan keterangan jumlah di bawahnya rapat (4 dp), satu kelompok (pemilik 06/12/2026, Log Q-495) */}
        <View style={{ gap: t.space.xs }}>
          {showCustomerSearch(list.length, query) && <SearchField value={query} onChangeText={setQuery} placeholder="Cari nama pelanggan" accessibilityLabel="Cari nama pelanggan" />}
          {shown.length > 0 && (
            <AppText variant="caption" accessibilityLiveRegion="polite">
              {searching
                ? `${shown.length} pelanggan cocok dengan “${searchQuery.trim()}”`
                : `${list.length} pelanggan, urut nama.${klasik ? ' Tekan pelanggan untuk mengubah data atau menghapusnya.' : ''}`}
            </AppText>
          )}
        </View>
      </View>
      <PageList<Customer>
        style={styles.flex}
        data={shown}
        keyExtractor={(customer) => customer.id}
        keyboardShouldPersistTaps="handled"
        // Baris yang muat di layar HP (kinerja 31/10/2026)
        initialNumToRender={8}
        contentContainerStyle={[contentStyle, { paddingHorizontal: size.screenGutter, paddingTop: t.space.xs, paddingBottom: endSpace, gap: t.space.md }]}
        renderItem={({ item }) => <CustomerRow customer={item} onSelect={setSelected} />}
        ListEmptyComponent={
          list.length === 0 ? (
            <View style={[styles.empty, { gap: t.space.md, paddingVertical: t.space.xl }]}>
              <Icon name="account-group-outline" size={klasik ? 64 : 48} color={colors.onSurfaceVariant} />
              <AppText variant="section" accessibilityRole="header" style={styles.center}>
                Belum ada pelanggan
              </AppText>
              <AppText color="onSurfaceVariant" style={styles.center}>
                Pelanggan dicatat supaya hutang dan belanjanya bisa dilihat. Pembeli tanpa nama tidak perlu dicatat.
              </AppText>
              <View style={styles.stretch}>
                <AppButton label="Tambah Pelanggan" icon="plus" onPress={() => setAdding('')} />
              </View>
            </View>
          ) : (
            <View style={[styles.empty, { gap: t.space.md, paddingVertical: t.space.xl }]}>
              <Icon name="magnify-close" size={klasik ? 64 : 48} color={colors.onSurfaceVariant} />
              <AppText variant="section" accessibilityRole="header" style={styles.center}>
                Pelanggan tidak ditemukan
              </AppText>
              <AppText color="onSurfaceVariant" style={styles.center}>
                {`Tidak ada pelanggan dengan nama “${searchQuery.trim()}”. Periksa lagi ejaannya, atau tambahkan sebagai pelanggan baru.`}
              </AppText>
              <View style={[styles.stretch, { gap: t.space.sm }]}>
                <AppButton label="Tambah sebagai pelanggan baru" icon="plus" onPress={() => setAdding(query.trim())} />
                <AppButton label="Hapus ketikan pencarian" variant="secondary" icon="close" onPress={() => setQuery('')} />
              </View>
            </View>
          )
        }
        ListFooterComponent={
          // Alat pratinjau: hanya di build pengembangan (Log Q-378)
          preview ? <preview.KelolaPelangganPreview onAdded={reload} /> : undefined
        }
        ListFooterComponentStyle={{ marginHorizontal: -size.screenGutter, marginTop: t.space.lg }}
      />


      <ActionSheet
        visible={!!selected}
        title={selected?.name ?? ''}
        onClose={() => setSelected(null)}
        actions={[
          { label: 'Ubah Data Pelanggan', icon: 'square-edit-outline', onPress: () => selected && setEditing(selected) },
          { label: 'Hapus Pelanggan', icon: 'trash-can-outline', danger: true, onPress: () => selected && askDelete(selected) },
        ]}
      />

      {adding !== null && (
        <PelangganDialog
          mode="tambah"
          initialName={adding}
          onSaved={(savedCustomer) => {
            setAdding(null);
            setQuery('');
            reload();
            toast.show(noBreak(`Pelanggan ${savedCustomer.name} ditambahkan.`), 'success');
          }}
          onCancel={() => setAdding(null)}
        />
      )}

      {editing && (
        <PelangganDialog
          mode="ubah"
          customer={editing}
          onSaved={(savedCustomer) => {
            setEditing(null);
            reload();
            toast.show(noBreak(`Data ${savedCustomer.name} disimpan. Transaksi lamanya ikut memakai data baru.`), 'success');
          }}
          onUnchanged={() => {
            setEditing(null);
            toast.show('Data pelanggan tidak berubah.', 'info');
          }}
          onMissing={() => {
            setEditing(null);
            gone();
          }}
          onCancel={() => setEditing(null)}
        />
      )}

      {deleting && (
        <ConfirmDialog visible danger title="Hapus Pelanggan?" confirmLabel="Hapus" onCancel={() => setDeleting(null)} onConfirm={confirmDelete}>
          <AppText>{noBreak(`“${deleting.customer.name}” dihapus dari daftar pelanggan. Transaksi lama atas nama pelanggan ini tetap tersimpan.`)}</AppText>
          {deleting.inCart && <AppText>{noBreak('Pelanggan ini sedang dipilih di keranjang, jadi keranjang kembali ke Tanpa nama.')}</AppText>}
        </ConfirmDialog>
      )}

      {owing && (
        <ConfirmDialog visible title="Belum bisa dihapus" cancelLabel="OK" onCancel={() => setOwing(null)}>
          <AppText>{noBreak(`${owing.customer.name} masih punya hutang ${formatRupiah(owing.debt)}. Pelanggan bisa dihapus setelah hutangnya lunas.`)}</AppText>
        </ConfirmDialog>
      )}
    </SafeAreaView>
  );
}

/** Baris pelanggan: nama + No. HP. memo: tidak digambar ulang saat hasil cari berubah. */
const CustomerRow = memo(function CustomerRow({ customer, onSelect }: { customer: Customer; onSelect: (customer: Customer) => void }) {
  return <NameRow name={customer.name} detail={phoneText(customer)} onPress={() => onSelect(customer)} />;
});

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  empty: { alignItems: 'center' },
  center: { textAlign: 'center' },
  stretch: { alignSelf: 'stretch' },
});
