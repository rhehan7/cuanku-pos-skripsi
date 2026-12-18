import { Redirect } from 'expo-router';

/**
 * Pengganti halaman yang tidak ada di varian ini (build UAT/pilot, Log Q-378): langsung ke Dashboard, mis. layar awal
 * aplikasi (di pengembangan = daftar Pratinjau) atau alamat halaman pratinjau yang dibuka lewat tautan.
 * `Redirect` mengganti halaman ini (bukan menumpuk), jadi tombol Kembali di Dashboard tidak kembali ke sini.
 */
export function HomeRedirect() {
  return <Redirect href="/u01" />;
}
