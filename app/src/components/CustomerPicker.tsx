import { router } from 'expo-router';
import { useState } from 'react';

import type { Customer } from '@/domain/pelanggan';
import { noBreak } from './noBreak';
import { PelangganDialog } from './PelangganDialog';
import { PilihPelanggan } from './PilihPelanggan';
import { useToast } from './Toast';

interface CustomerPickerProps {
  /** Pelanggan yang sedang terpilih (ditandai di daftar); null = Tanpa nama. */
  selectedId: string | null;
  /** Hutang wajib bernama (§2.4): [Tanpa nama] nonaktif dan dijelaskan saat ditekan. */
  isCustomerRequired?: boolean;
  /** Menyimpan pilihan (null = Tanpa nama); selain true = gagal disimpan. */
  onChoose: (customer: Customer | null) => boolean | undefined;
  onClose: () => void;
}

/**
 * Memilih pelanggan transaksi (T-06, §2.4): lembar Pilih Pelanggan, lalu dialog Tambah Pelanggan bila namanya belum ada.
 * Dipakai Keranjang, Pembayaran, dan Edit Transaksi. Digambar hanya selama dibuka.
 */
export function CustomerPicker({ selectedId, isCustomerRequired, onChoose, onClose }: CustomerPickerProps) {
  const toast = useToast();
  // Ketikan pencarian yang diteruskan ke Tambah Pelanggan; null = sedang di lembar Pilih Pelanggan
  const [newName, setNewName] = useState<string | null>(null);

  if (newName !== null) {
    return (
      <PelangganDialog
        mode="tambah"
        initialName={newName}
        // Pelanggan baru langsung terpilih untuk transaksi ini (§2.4)
        onSaved={(customer) => {
          onClose();
          if (onChoose(customer)) toast.show(noBreak(`${customer.name} ditambahkan dan dipilih.`), 'info');
        }}
        // [Batal] kembali ke Pilih Pelanggan, karena user sedang memilih pelanggan (Log Q-121)
        onCancel={() => setNewName(null)}
      />
    );
  }
  return (
    <PilihPelanggan
      isCustomerRequired={isCustomerRequired}
      selectedId={selectedId}
      onSelect={(customer) => {
        onClose();
        onChoose(customer);
      }}
      onClose={onClose}
      onAdd={setNewName}
      // [Ubah data pelanggan] → Kelola Pelanggan (T-20, Log Q-122); saat kembali, data terbaru dibaca ulang
      onManage={() => {
        onClose();
        router.navigate('/t20');
      }}
    />
  );
}
