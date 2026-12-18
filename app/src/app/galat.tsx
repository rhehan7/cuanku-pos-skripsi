import { LogBox } from 'react-native';

const MESSAGE = 'Contoh kesalahan untuk pratinjau layar error';

/*
 * Layar merah "Render Error" hanyalah alat pengembang di Expo Go / mode pengembangan; di aplikasi produksi user tidak
 * pernah melihatnya, yang tampil langsung layar "Terjadi kesalahan" (ScreenErrorBoundary). Untuk contoh ini layar merah
 * itu disembunyikan supaya pratinjau sama dengan yang dilihat user. Hanya pesan contoh ini yang disembunyikan; kesalahan
 * sungguhan tetap tampil di layar merah selama pengembangan.
 */
LogBox.ignoreLogs([MESSAGE]);

/**
 * Pratinjau layar "terjadi kesalahan" (Log Q-101 b): halaman ini sengaja gagal digambar supaya penangkap kesalahan per
 * halaman terlihat. Hanya dibuka dari daftar Pratinjau.
 */
export default function GalatContoh(): never {
  throw new Error(MESSAGE);
}
