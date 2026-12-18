import { useDeferredValue, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { listCustomers } from '@/db/pelanggan';
import { CUSTOMER_LIST_MAX, customerListHint, searchCustomers, type Customer } from '@/domain/pelanggan';
import { useAppTheme } from '@/theme/ThemeContext';
import { AppButton } from './AppButton';
import { AppText } from './AppText';
import { ChoiceList } from './ChoiceList';
import { SearchField } from './SearchField';
import { BottomSheet } from './Sheet';
import { useEqualButtons } from './useEqualButtons';

interface PilihPelangganProps {
  /** Pelanggan yang sedang terpilih (ditandai di daftar); null = Tanpa nama. */
  selectedId: string | null;
  /** Pelanggan dipilih, atau null untuk [Tanpa nama]. Pemanggil menutup sheet. */
  onSelect: (customer: Customer | null) => void;
  /** [Tambah Pelanggan]: ketikan pencarian diteruskan sebagai isi awal nama (§2.4). Pemanggil menutup sheet. */
  onAdd: (query: string) => void;
  /** [Ubah data pelanggan] → halaman Kelola Pelanggan (pola sama dengan Pilih kategori → Kelola Kategori, Log Q-122). */
  onManage: () => void;
  onClose: () => void;
  /**
   * Hutang (Pembayaran, Edit Transaksi hutang): wajib atas nama pelanggan (§2.4), jadi [Tanpa nama] nonaktif. Ditekan =
   * penjelasan singkat, tidak diam (pemilik 23/11/2026).
   */
  isCustomerRequired?: boolean;
}

const CUSTOMER_REQUIRED_REASON = 'Hutang harus atas nama pelanggan. Pilih dari daftar atau tekan Tambah Pelanggan.';

/**
 * T-06 Bottom sheet Pilih Pelanggan (Fitur 2 §2.4). Hanya digambar saat dibuka (daftar dibaca saat itu), dipakai
 * Keranjang dan nanti Edit Transaksi. Kolom cari menyaring langsung saat diketik (tanpa membedakan huruf besar/kecil);
 * tanpa ketikan tampil paling banyak 30 pelanggan supaya sheet tetap cepat dibuka (Log Q-113 c). Bagian bawah selalu
 * terlihat: [Tanpa nama] kiri, [Tambah Pelanggan] kanan, juga saat tidak ada hasil.
 */
export function PilihPelanggan({ selectedId, onSelect, onAdd, onManage, onClose, isCustomerRequired }: PilihPelangganProps) {
  const { t } = useAppTheme();
  const [customers] = useState(listCustomers);
  const [query, setQuery] = useState('');
  // Dua tombol berdampingan sama tinggi walau salah satu label terbungkus 2 baris di layar sempit
  const equal = useEqualButtons();
  // Ketikan langsung tampil; daftar disaring sesudahnya (useDeferredValue, sama dengan kolom cari lain, Log Q-439)
  const trimmedQuery = useDeferredValue(query).trim();
  const shown = useMemo(() => (trimmedQuery ? searchCustomers(customers, trimmedQuery) : customers.slice(0, CUSTOMER_LIST_MAX)), [customers, trimmedQuery]);
  const hint = customerListHint(shown.length, customers.length, trimmedQuery);

  return (
    <BottomSheet
      visible
      title="Pilih Pelanggan"
      onClose={onClose}
      top={
        <View style={{ gap: t.space.sm }}>
          <SearchField value={query} onChangeText={setQuery} placeholder="Cari nama pelanggan" accessibilityLabel="Cari nama pelanggan" />
          {hint ? (
            <AppText variant="caption" accessibilityLiveRegion="polite">
              {hint}
            </AppText>
          ) : null}
        </View>
      }
      footer={
        <View style={{ gap: t.space.sm }}>
          <View style={[styles.row, { gap: t.space.sm }]}>
            <View style={styles.flex}>
              {/* [Tambah Pelanggan] lebih sering dipakai (pelanggan baru, terutama minggu-minggu awal); [Tanpa nama] hanya
                  untuk membatalkan pilihan, jadi tombol garis (Log Q-114 a) */}
              {/* Ikon di depan label (pemilik 19/11/2026, Log Q-321), sama dengan [+ Tambah Pelanggan] di sampingnya */}
              {/* Alasan nonaktif lewat pesan saat ditekan (reasonBelow false): tombol setengah lebar terlalu sempit untuk teks di bawahnya */}
              <AppButton
                label="Tanpa nama"
                icon="account-off-outline"
                variant="secondary"
                disabled={isCustomerRequired}
                disabledReason={isCustomerRequired ? CUSTOMER_REQUIRED_REASON : undefined}
                reasonBelow={false}
                minHeight={equal.minHeight}
                onLabelLayout={equal.track('tanpa')}
                onPress={() => onSelect(null)}
              />
            </View>
            <View style={styles.flex}>
              <AppButton label="Tambah Pelanggan" variant="primary" icon="plus" minHeight={equal.minHeight} onLabelLayout={equal.track('tambah')} onPress={() => onAdd(query.trim())} />
            </View>
          </View>
          {/* Ubah/hapus data pelanggan: selebar sheet dan bergaris, sama dengan [Ubah daftar kategori] (Log Q-122, Q-123) */}
          {/* "Ubah data pelanggan" (pemilik 19/11/2026, Log Q-316): "daftar" membingungkan, yang diubah nama & No. HP pelanggan */}
          <AppButton label="Ubah data pelanggan" variant="secondary" icon="square-edit-outline" onPress={onManage} />
        </View>
      }
    >
      {shown.length === 0 ? (
        // Jangan pernah diam: sebutkan apa yang bisa dilakukan
        <AppText color="onSurfaceVariant" accessibilityLiveRegion="polite">
          {customers.length ? 'Pelanggan tidak ditemukan. Tekan Tambah Pelanggan untuk membuatnya.' : 'Belum ada pelanggan. Tekan Tambah Pelanggan untuk membuatnya.'}
        </AppText>
      ) : (
        <ChoiceList<string>
          accessibilityLabel="Pilih Pelanggan"
          options={shown.map((customer) => ({ value: customer.id, label: customer.name }))}
          value={selectedId ?? ''}
          onChange={(id) => onSelect(customers.find((customer) => customer.id === id) ?? null)}
        />
      )}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start' },
  flex: { flex: 1 },
});
