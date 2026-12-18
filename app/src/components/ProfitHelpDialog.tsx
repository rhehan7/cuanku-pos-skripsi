import { StyleSheet } from 'react-native';

import { AppText } from './AppText';
import { ConfirmDialog, DialogBullet } from './ConfirmDialog';

/**
 * Satu butir penjelasan. Bagian di antara `**` ditulis tebal (nama baris di layar dan kata kuncinya), mis.
 * "**Keuntungan diterima**: keuntungan dari …".
 */
type HelpPoint = string;

/**
 * Dialog "Cara hitung …" (pemilik 27/11/2026, Log Q-374): penjelasan lengkap yang baru dibuka saat diminta lewat baris
 * tautan, supaya kartu tetap ringkas. Loyalitas dan Laporan menghitung keuntungan hutang dengan cara berbeda (Loyalitas:
 * setelah lunas; Laporan: sejak hari transaksi, dasar akrual SAK EMKM), jadi kedua dialog saling menyebut halaman lainnya.
 * Butir itu diawali "Berbeda dengan …" dan menyebut kedua halaman, supaya user tidak heran halaman lain tiba-tiba disebut
 * (pemilik 07/12/2026, Log Q-520).
 * Istilah ditulis persis seperti nama baris di layar supaya user bisa langsung mencocokkannya.
 */
function HelpDialog({ title, points, onClose }: { title: string; points: readonly HelpPoint[]; onClose: () => void }) {
  return (
    <ConfirmDialog visible title={title} cancelLabel="Mengerti" onCancel={onClose}>
      {points.map((point) => (
        <DialogBullet key={point}>
          <AppText style={styles.flex}>
            {/* Potongan ganjil (di antara dua `**`) = tebal */}
            {point.split('**').map((part, i) => (i % 2 ? <AppText key={i} variant="bodyStrong">{part}</AppText> : part))}
          </AppText>
        </DialogBullet>
      ))}
    </ConfirmDialog>
  );
}

const LOYALTY_POINTS: readonly HelpPoint[] = [
  '**Keuntungan diterima**: keuntungan dari transaksi yang uangnya sudah diterima penuh (lunas) di periode ini, termasuk transaksi hutang dari periode sebelumnya yang lunas di periode ini.',
  '**Transaksi hutang**: selama belum lunas, keuntungannya ditulis di bawah Sisa hutang sebagai “Keuntungannya Rp xxx masuk setelah lunas”. Setelah lunas, nilai itu pindah ke Keuntungan diterima di periode saat lunas.',
  '**Sisa hutang** dan baris “Keuntungannya Rp xxx masuk setelah lunas” adalah keadaan hari ini. Jadi di periode lama pun angkanya ikut berubah saat hutang dibayar.',
  '**Berbeda dengan Laporan**: di Loyalitas Pelanggan ini, keuntungan transaksi hutang baru dihitung setelah lunas. Di Laporan, sudah dihitung sejak hari transaksi. Karena itu angka keduanya bisa tidak sama.',
];

/** Data Pelanggan & Detail Pelanggan (Loyalitas): kata "keuntungan" di kedua mode, sama dengan label kartunya. */
export function LoyaltyProfitHelpDialog({ onClose }: { onClose: () => void }) {
  return <HelpDialog title="Cara hitung keuntungan" points={LOYALTY_POINTS} onClose={onClose} />;
}

/** Teks tautan Laporan, mengikuti kata di mode itu (Klasik "untung", Modern "laba"; usulan AI, Log Q-374). */
export const reportHelpLabel = (klasik: boolean) => (klasik ? 'Cara hitung untung' : 'Cara hitung laba');

/**
 * Laporan: nama kartu dan kata mengikuti mode (Klasik "untung" + "Uang Masuk & Keluar", Modern "laba" + "Arus Kas"), sama
 * dengan judul kartu Laporan. Butir Loyalitas hanya bila fitur Loyalitas aktif (tanpa Loyalitas tidak ada yang dibandingkan).
 */
export function ReportProfitHelpDialog({ klasik, loyaltyOn, onClose }: { klasik: boolean; loyaltyOn: boolean; onClose: () => void }) {
  const word = klasik ? 'untung' : 'laba';
  const Word = klasik ? 'Untung' : 'Laba';
  const cashCard = klasik ? 'Uang Masuk & Keluar' : 'Arus Kas';
  const points: HelpPoint[] = [
    `${Word} dihitung pada **hari barang terjual**, walaupun pembeli belum membayar (hutang). Ini cara pembukuan yang berlaku untuk usaha kecil (SAK EMKM).`,
    `Jadi ${word} sudah termasuk penjualan hutang yang uangnya belum diterima. Uang yang belum dibayar pembeli ada di baris **Piutang (hutang pelanggan)**, di kartu ${cashCard}.`,
    `Saat hutang dibayar, uangnya masuk ke ${cashCard}, tetapi **${word} tidak bertambah lagi**, karena sudah dihitung saat transaksi.`,
    ...(loyaltyOn ? [`**Berbeda dengan Loyalitas Pelanggan**: di Laporan ini, ${word} transaksi hutang sudah dihitung sejak hari transaksi. Di Loyalitas Pelanggan, baru dihitung setelah lunas. Karena itu angka keduanya bisa tidak sama.`] : []),
  ];
  return <HelpDialog title={reportHelpLabel(klasik)} points={points} onClose={onClose} />;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
});
