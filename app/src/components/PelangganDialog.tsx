import { useState } from 'react';

import { addCustomer, customerNameKeys, updateCustomer } from '@/db/pelanggan';
import { customerNameError, formatPhone, phoneError, type Customer } from '@/domain/pelanggan';
import { cleanName } from '@/domain/produk-baru';
import { ConfirmDialog } from './ConfirmDialog';
import { Field } from './Field';
import { useSafeSave } from './useSafeSave';

type PelangganDialogProps =
  | {
      /** Tambah Pelanggan (T-07): `initialName` = ketikan pencarian di Pilih Pelanggan, langsung terisi (§2.4). */
      mode: 'tambah';
      initialName: string;
      onSaved: (customer: Customer) => void;
      onCancel: () => void;
    }
  | {
      /** Ubah Data Pelanggan (Kelola Pelanggan T-20). `onMissing`: pelanggannya sudah tidak ada (mis. baru dihapus). */
      mode: 'ubah';
      customer: Customer;
      onSaved: (customer: Customer) => void;
      onCancel: () => void;
      onMissing: () => void;
      /** Nama dan No. HP tidak berubah: dialog ditutup dan dijelaskan pemanggil ("jangan pernah diam"). */
      onUnchanged: () => void;
    };

/**
 * T-07 Dialog Tambah Pelanggan / Ubah Data Pelanggan (Fitur 2 §2.4; dipakai lagi Loyalitas/Hutang). Nama wajib, No. HP
 * tidak wajib (pengingat hutang lewat WhatsApp). Nama ganda dijelaskan langsung di bawah kolom Nama saat diketik, bukan
 * dialog kedua "Pelanggan Sudah Terdaftar" (pemilik 08/11/2026, Log Q-121). Hanya digambar saat dibuka.
 */
export function PelangganDialog(props: PelangganDialogProps) {
  const ubah = props.mode === 'ubah';
  const safeSave = useSafeSave();
  // Nama pelanggan lain dibaca sekali saat dialog dibuka, untuk memeriksa nama ganda setiap ketikan (saat mengubah, nama
  // pelanggan ini sendiri tidak dihitung ganda)
  const [taken] = useState(() => customerNameKeys(ubah ? props.customer.id : undefined));
  const [name, setName] = useState(ubah ? props.customer.name : props.initialName);
  const [phone, setPhone] = useState(ubah && props.customer.phone ? formatPhone(props.customer.phone) : '');
  // Pesan "wajib diisi" / No. HP tidak sah baru ditampilkan setelah [Simpan] ditekan (atau kolom No. HP ditinggalkan),
  // supaya user tidak dimarahi sebelum selesai mengetik
  const [tried, setTried] = useState(false);
  const [phoneTouched, setPhoneTouched] = useState(false);
  const [saveError, setSaveError] = useState<{ field: 'name' | 'phone'; error: string } | null>(null);

  // Nama ganda / karakter tidak bisa dicetak: langsung; nama kosong: setelah [Simpan]
  const nameProblem = cleanName(name) || tried ? customerNameError(name, taken) : null;
  const phoneProblem = tried || phoneTouched ? phoneError(phone) : null;
  const nameMessage = (saveError?.field === 'name' && saveError.error) || nameProblem;
  const phoneMessage = (saveError?.field === 'phone' && saveError.error) || phoneProblem;

  const save = () => {
    setTried(true);
    setSaveError(null);
    if (customerNameError(name, taken) || phoneError(phone)) return;
    if (props.mode === 'ubah') {
      const before = props.customer;
      // Tidak ada yang berubah (spasi/huruf besar kecil dirapikan sama) → tidak disimpan, dijelaskan
      if (cleanName(name) === before.name && phone.replace(/\D/g, '') === (before.phone ?? '')) {
        props.onUnchanged();
        return;
      }
      const result = safeSave(() => updateCustomer(before.id, name, phone), 'pelanggan');
      if (!result) return;
      if (result.ok) props.onSaved(result.customer);
      else if ('missing' in result) props.onMissing();
      else setSaveError({ field: result.field, error: result.error });
      return;
    }
    const result = safeSave(() => addCustomer(name, phone), 'pelanggan');
    if (!result) return;
    if (result.ok) props.onSaved(result.customer);
    else setSaveError({ field: result.field, error: result.error });
  };

  return (
    <ConfirmDialog
      visible
      title={ubah ? 'Ubah Data Pelanggan' : 'Tambah Pelanggan'}
      confirmLabel={ubah ? 'Simpan' : 'Simpan Pelanggan'}
      onCancel={props.onCancel}
      onConfirm={save}
    >
      <Field
        label="Nama Pelanggan"
        required
        value={name}
        onChangeText={(text) => {
          setName(text);
          setSaveError(null);
        }}
        placeholder="Contoh: Budi Santoso"
        state={nameMessage ? 'error' : 'normal'}
        message={nameMessage || undefined}
        inputProps={{ autoCapitalize: 'words', autoFocus: !ubah, returnKeyType: 'done' }}
      />
      <Field
        label="No. HP (tidak wajib)"
        value={phone}
        onChangeText={(text) => {
          setPhone(text);
          setSaveError(null);
        }}
        onBlur={() => setPhoneTouched(true)}
        placeholder="Contoh: 0812 3456 7890"
        state={phoneMessage ? 'error' : 'normal'}
        // Keterangan kegunaan No. HP supaya user tahu kenapa ditanya (jangan pernah diam) + pengingat UU PDP 2022 (pemilik
        // 12/12/2026, Log Q-539): No. HP data pribadi pelanggan, jadi kasir minta izin dulu; nomornya tidak dikirim ke mana pun
        // Singkat (1 baris di HP 360–393) supaya dialog tetap muat saat keyboard terbuka (Log Q-125)
        // Nomor dipakai untuk pengingat hutang dan nota pesanan (Fitur 7), jadi keterangannya umum; tetap satu baris (Q-125, Q-346)
        message={phoneMessage || 'Minta izin pelanggan dulu. Nomor hanya tersimpan di HP ini, untuk kirim pesan WhatsApp.'}
        inputProps={{ keyboardType: 'phone-pad', autoComplete: 'tel', returnKeyType: 'done', onSubmitEditing: save }}
      />
    </ConfirmDialog>
  );
}
