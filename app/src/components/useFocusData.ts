import { useNavigation } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

import { measure } from '@/build/ukur';
import { sameData } from '@/domain/data';

/**
 * Data halaman dari database HP (pola wajib untuk halaman yang menampilkan data, Log bagian 5 kinerja 31/10/2026):
 * - dibaca langsung saat halaman dibuat, jadi tidak ada kedipan keadaan kosong ("Belum ada produk") saat halaman dibuka;
 * - dibaca ulang setiap halaman tampil lagi (mis. kembali dari halaman lain yang mengubah datanya), tetapi hasilnya hanya
 *   dipakai bila isinya berubah. Tanpa pengecekan ini, data yang sama diganti salinan baru dan seluruh daftar digambar
 *   dua kali setiap halaman dibuka (penyebab Kelola Produk & Stok terasa lambat).
 * `load` harus fungsi tetap (mis. fungsi dari src/db, bukan fungsi yang dibuat ulang setiap render).
 * Mengembalikan data + `reload` (baca ulang setelah aksi yang mengubah data, mis. hapus produk); `reload` juga
 * mengembalikan hasil bacaannya.
 */
export function useFocusData<T>(load: () => T): [T, () => T] {
  // Alat ukur kinerja (build EXPO_PUBLIC_UKUR=1 saja, Log Q-439): lama pembacaan awal data halaman
  const [data, setData] = useState(() => measure('baca data halaman', load));
  /*
   * Fungsi baca berganti (dibuat dengan useCallback dari parameter alamat, mis. `?periode=` diganti lewat router.setParams
   * tanpa pindah halaman): data dibaca ulang saat itu juga. Tanpa ini halaman tetap menampilkan data lama karena tidak ada
   * "focus" baru (bug pemilik 23/11/2026: periode Loyalitas sebelumnya tidak bisa dipilih, Log Q-373). Pola resmi React
   * "menyesuaikan state saat prop berubah" (diperiksa saat render, tanpa useEffect dan tanpa gambar tambahan dengan data
   * lama). Aman karena `load` wajib fungsi tetap (lihat di atas): selama fungsinya sama, bagian ini tidak berjalan.
   */
  const [readWith, setReadWith] = useState(() => load);
  if (readWith !== load) {
    setReadWith(() => load);
    const next = load();
    setData((prev) => (sameData(prev, next) ? prev : next));
  }
  const reload = useCallback(() => {
    const next = load();
    setData((prev) => (sameData(prev, next) ? prev : next));
    return next;
  }, [load]);
  // Dibaca ulang lewat satu pendengar "focus", bukan useFocusEffect: pengukuran 02/11/2026 menunjukkan useFocusEffect
  // membuat halaman ±30% lebih lambat dibuka (Log bagian 5).
  /*
   * "focus" pertama datang tepat setelah halaman dibuat, padahal datanya baru saja dibaca oleh useState di atas. Dulu data
   * dibaca dua kali setiap halaman dibuka; dengan data setahun (45.000 transaksi) itu menggandakan waktu buka halaman berat
   * seperti Laporan dan Loyalitas (diukur di HP 01/12/2026, Log Q-439). Jadi "focus" pertama dilewati bila datang kurang
   * dari 1 detik setelah pembacaan awal; "focus" berikutnya (kembali dari halaman lain) tetap membaca ulang.
   * `readAt` dihitung SETELAH pembacaan awal (urutan hook), supaya halaman yang lama dibaca tidak salah dianggap lama.
   */
  const [readAt] = useState(Date.now);
  const isFirstFocusRef = useRef(true);
  const navigation = useNavigation();
  useEffect(
    () =>
      navigation.addListener('focus', () => {
        const isFirstFocus = isFirstFocusRef.current;
        isFirstFocusRef.current = false;
        if (isFirstFocus && Date.now() - readAt < 1000) return;
        reload();
      }),
    [navigation, reload, readAt],
  );
  return [data, reload];
}
