/** Tab halaman Rencana Belanja (Log Q-224): isi tiap tab ada di file layarnya sendiri, halaman bertabnya `BelanjaScreen`. */
export type BelanjaTab = 'rencana' | 'sedang' | 'riwayat';

export const BELANJA_TABS: readonly BelanjaTab[] = ['rencana', 'sedang', 'riwayat'];

/** Props bersama isi tab: `sorot` = id yang disorot (produk / item belanja), pindah tab, dan kabar bahwa data berubah. */
export interface BelanjaTabProps {
  sorot?: string;
  openTab: (tab: BelanjaTab) => void;
  /** Dipanggil setelah aksi yang mengubah data, supaya angka di label tab ikut diperbarui. */
  onChanged: () => void;
}
