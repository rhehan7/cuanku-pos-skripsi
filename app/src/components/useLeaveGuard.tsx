import { router, useNavigation, usePreventRemove } from 'expo-router';
import { useEffect, useState } from 'react';

import { AppText } from './AppText';
import { ConfirmDialog } from './ConfirmDialog';

/**
 * Keluar dari form dengan isian belum disimpan (tombol Kembali di header atau tombol kembali HP) → dialog
 * "Keluar tanpa menyimpan?" [Lanjut isi] / [Keluar] (aturan tumpukan halaman, CLAUDE.md). Dipakai Tambah/Edit Produk.
 *
 * - `dialog`: dipasang di layar.
 * - `leaveAfterSave()`: dipanggil setelah berhasil simpan; pencegah dimatikan dulu, lalu kembali ke halaman asal.
 */
export function useLeaveGuard(dirty: boolean, message: string, texts?: { title: string; confirm: string; cancel: string }) {
  const navigation = useNavigation();
  type NavAction = Parameters<typeof navigation.dispatch>[0];
  const [leaveAction, setLeaveAction] = useState<NavAction | null>(null);
  // Keluar yang disengaja (sesudah disimpan / "Keluar"): pencegah dimatikan dulu, navigasi dijalankan sesudahnya
  const [exit, setExit] = useState<NavAction | 'back' | null>(null);
  usePreventRemove(dirty && !exit, ({ data }) => setLeaveAction(data.action));
  useEffect(() => {
    if (!exit) return;
    if (exit === 'back') router.back();
    else navigation.dispatch(exit);
  }, [exit, navigation]);

  const dialog = (
    <ConfirmDialog
      visible={!!leaveAction}
      danger
      // `texts`: judul/tombol khusus halaman, mis. Edit Transaksi "Tidak jadi diedit?" [Ya, tidak jadi] [Lanjut edit] (§2.10)
      title={texts?.title ?? 'Keluar tanpa menyimpan?'}
      confirmLabel={texts?.confirm ?? 'Keluar'}
      cancelLabel={texts?.cancel ?? 'Lanjut isi'}
      onCancel={() => setLeaveAction(null)}
      onConfirm={() => {
        const action = leaveAction;
        setLeaveAction(null);
        if (action) setExit(action);
      }}
    >
      <AppText>{message}</AppText>
    </ConfirmDialog>
  );

  return { dialog, leaveAfterSave: () => setExit('back') };
}
