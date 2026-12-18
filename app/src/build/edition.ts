/**
 * Edisi aplikasi (pemilik 29–30/11/2026, Log Q-412), dipilih lewat variabel `EXPO_PUBLIC_APP_EDITION` saat Metro / build
 * dijalankan, terpisah dari varian build (`build/variant.ts`: dev / uat / pilot):
 * - kosong = **edisi lengkap** (komersial): sambungan ke CMS Web (aktivasi HP, pengaturan fitur dari CMS, laporan
 *   kesalahan otomatis) dan PIN pemilik;
 * - `skripsi` = **edisi skripsi** (dipakai juga untuk pilot di toko Pak Huri): tanpa semua itu. HP selalu "belum
 *   diaktifkan" sehingga semua menu tampil; aksi penting langsung jalan tanpa PIN.
 *
 * Kode yang tidak dipakai edisi skripsi tidak ikut paketnya (bukan sekadar disembunyikan), dengan cara yang sama seperti
 * kode pratinjau (lihat `build/variant.ts`): kondisi `process.env.EXPO_PUBLIC_APP_EDITION` ditulis langsung di file yang
 * memuat `require`-nya (di sini, `app/_layout.tsx`, `app/u03.tsx`), supaya Metro membuangnya saat build produksi.
 */
export const IS_THESIS_EDITION = process.env.EXPO_PUBLIC_APP_EDITION === 'skripsi';

/**
 * Fitur PIN pemilik (Log Q-102, Q-172): gerbang PIN aksi penting, pengaturan PIN, pita "PIN diingat". null di edisi skripsi
 * (PIN butuh atur ulang lewat CMS bila lupa, jadi ikut keluar bersama CMS).
 */
export const ownerPin: typeof import('@/components/owner-pin') | null =
  process.env.EXPO_PUBLIC_APP_EDITION === 'skripsi'
    ? null
    : // require (bukan import di atas) supaya bisa dibuang di edisi skripsi; import biasa selalu ikut paket
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      (require('@/components/owner-pin') as typeof import('@/components/owner-pin'));
