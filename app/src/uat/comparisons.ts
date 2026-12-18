import type { Href } from 'expo-router';

import type { UatChoices, UatKey } from '@/components/UatChoices';
import type { FontScale } from '@/theme/tokens';

/**
 * Satu versi yang dicoba user. `href` = halaman yang dibuka; `uat` = pilihan yang berlaku di semua halaman, dipasang dulu
 * sebelum halaman dibuka (mis. kolom cekung). Pembanding berupa alamat halaman (`?versi=…`) tidak memakai `uat`.
 */
export interface Version {
  label: string;
  note: string;
  href: Href;
  uat?: Partial<UatChoices>;
  /** Ukuran huruf yang dipasang dulu (pembanding Q-289 F, memakai pengaturan Ukuran huruf). */
  fontScale?: FontScale;
}

/** Satu bagian yang dibandingkan: versi yang dipakai sekarang (selalu pertama) + pembanding A, B, … */
export interface Comparison {
  id: string;
  title: string;
  /** Yang diamati saat user mencoba (pertanyaan pengamatan UAT). */
  observe: string;
  versions: Version[];
}


/**
 * Daftar pembanding UAT (pemilik 18/11/2026, Log Q-284, Q-286): satu tempat untuk uji ke user, per halaman / sub fitur:
 * "Versi sekarang" lalu "Pembanding A", "Pembanding B". Semua dibuka dalam mode **Klasik**: calon user skripsi = user awam
 * (pemilik 18/11/2026). Isi = keputusan sementara yang sengaja disimpan versi lainnya sampai UAT. Tambah baris di sini
 * setiap pembanding baru; pilihan yang berlaku di semua halaman ada di `UatChoices`.
 */
export const COMPARISONS: Comparison[] = [
  {
    id: 'K-01d',
    title: 'Kolom isian',
    observe: 'Apakah user langsung tahu kotak mana yang harus diisi? Mana yang lebih mudah dikenali sebagai tempat mengisi?',
    versions: [
      { label: 'Versi sekarang: kolom rata bergaris tepi', note: 'Tambah Produk', href: '/p04', uat: { kolom: 'rata' } },
      { label: 'Pembanding A: kolom cekung ke dalam', note: 'Tambah Produk. Berlaku di semua halaman', href: '/p04', uat: { kolom: 'cekung' } },
    ],
  },
  {
    id: 'K-01c',
    title: 'Tombol Kembali di header',
    observe: 'Apakah user paham ikon ← tanpa tulisan "Kembali"? (Log Q-01, Q-286 A)',
    versions: [
      { label: 'Versi sekarang: ← dengan tulisan "Kembali"', note: 'Tambah Produk', href: '/p04', uat: { header: 'label' } },
      { label: 'Pembanding A: ikon ← saja', note: 'Tambah Produk. Header lebih pendek, berlaku di semua halaman', href: '/p04', uat: { header: 'ikon' } },
    ],
  },
  {
    id: 'K-04',
    title: 'Mengosongkan kolom jumlah / uang',
    observe: 'Isi kolom, lalu minta user menghapusnya. Apakah user mencari ✕ di kolom, atau menemukan [Kosongkan] di keypad? (Log Q-120, Q-286 D)',
    versions: [
      { label: 'Versi sekarang: [Kosongkan] di keypad saja', note: 'Tambah Produk, kolom Stok / Harga', href: '/p04', uat: { hapus: 'keypad' } },
      { label: 'Pembanding A: ditambah ✕ di kolom', note: 'Tambah Produk. Berlaku di semua kolom jumlah / uang', href: '/p04', uat: { hapus: 'silang' } },
    ],
  },
  {
    id: 'U-02',
    title: 'Ukuran huruf bawaan',
    observe: 'Apakah user (terutama yang berkacamata / lansia) membaca nama barang dan harga tanpa menyipitkan mata? Apakah huruf Besar membuat halaman terlalu penuh? (Log Q-289 F)',
    versions: [
      { label: 'Versi sekarang: huruf Normal', note: 'Catat Transaksi. Berlaku di semua halaman', href: '/t01', fontScale: 'normal' },
      { label: 'Pembanding A: huruf Besar', note: 'Catat Transaksi. Berlaku di semua halaman', href: '/t01', fontScale: 'besar' },
    ],
  },
  {
    id: 'P-04',
    title: 'Letak nama kolom',
    observe: 'Apakah nama kolom tetap terbaca dan jelas milik kolom yang mana? (Log Q-253)',
    versions: [
      { label: 'Versi sekarang: nama di atas kolom', note: 'Tambah Produk', href: '/p04' },
      { label: 'Pembanding A: nama di garis tepi kolom', note: 'Tambah Produk', href: { pathname: '/p04', params: { label: 'tepi' } } },
    ],
  },
  {
    id: 'K-05d',
    title: 'Letak pesan singkat (toast)',
    observe: 'Hapus satu barang di Keranjang (muncul pesan). Apakah user melihat pesannya? Apakah pesan di atas menutupi judul / tombol Kembali yang ingin ditekan? (Log Q-301)',
    versions: [
      { label: 'Versi sekarang: pesan di bawah layar', note: 'Catat Transaksi → isi keranjang → Keranjang → [Hapus]. Dekat tombol yang baru ditekan, berlaku di semua halaman', href: '/t01', uat: { letakPesan: 'bawah', hapusBarang: 'langsung' } },
      { label: 'Pembanding A: pesan di atas layar', note: 'Dekat judul halaman', href: '/t01', uat: { letakPesan: 'atas', hapusBarang: 'langsung' } },
    ],
  },
  {
    id: 'T-01',
    title: 'Catat Transaksi: susunan daftar produk',
    observe: 'Dengan susunan mana user lebih cepat menemukan dan memilih barang? (Log Q-286 C)',
    versions: [
      { label: 'Versi sekarang: daftar 1 kolom', note: 'Catat Transaksi', href: '/t01', uat: { produk: 'daftar' } },
      { label: 'Pembanding A: grid 2 kolom berfoto', note: 'Catat Transaksi', href: '/t01', uat: { produk: 'grid' } },
    ],
  },
  {
    id: 'T-05',
    title: 'Keranjang: hapus barang',
    observe: 'Isi keranjang 2 barang, minta user menghapus satu. Apakah ada yang terhapus tidak sengaja? Apakah pertanyaan tambahan terasa mengganggu? (Log Q-289 H)',
    versions: [
      { label: 'Versi sekarang: langsung terhapus + pesan', note: 'Catat Transaksi → isi keranjang → Keranjang', href: '/t01', uat: { hapusBarang: 'langsung' } },
      { label: 'Pembanding A: ditanya dulu', note: 'Catat Transaksi → isi keranjang → Keranjang → "Hapus barang ini?"', href: '/t01', uat: { hapusBarang: 'tanya' } },
    ],
  },
  {
    id: 'T-08',
    title: 'Pembayaran: tombol uang cepat',
    observe: 'Isi keranjang dulu. Apakah kasir memakai tombol cepat, dan lebih cepat di versi mana? (Log Q-135, Q-139)',
    versions: [
      { label: 'Versi sekarang: tombol cepat di kolom kanan keypad', note: 'Total pindah ke atas Uang Diterima saat keypad terbuka', href: '/t08' },
      { label: 'Pembanding A: tombol cepat sebaris di halaman', note: 'Total ikut tergulir saat mengetik', href: { pathname: '/t08', params: { cepat: 'halaman' } } },
    ],
  },
  {
    id: 'T-09',
    title: 'Menyimpan penjualan Tunai / QRIS',
    observe: 'Mulai dari Catat Transaksi sampai tersimpan. Apakah ada yang tersimpan tidak sengaja, atau user ragu sudah tersimpan? (Log Q-142, Q-286 B)',
    versions: [
      { label: 'Versi sekarang: langsung tersimpan', note: 'Catat Transaksi → Keranjang → Pembayaran (hanya Hutang ditanya)', href: '/t01', uat: { simpan: 'langsung' } },
      { label: 'Pembanding A: dialog ringkasan dulu', note: 'Catat Transaksi → … → "Simpan transaksi?" setiap penjualan', href: '/t01', uat: { simpan: 'dialog' } },
    ],
  },
  {
    id: 'T-12',
    title: 'Riwayat Transaksi: cara menyaring',
    observe: 'Dengan versi mana user lebih cepat menemukan transaksi kemarin yang belum lunas? (Log Q-155)',
    versions: [
      { label: 'Versi sekarang: [Periode ▼] + [Saring ▼]', note: 'Riwayat Transaksi', href: '/t12' },
      { label: 'Pembanding A: chip periode + ringkasan', note: 'Pilihan langsung terlihat, "n transaksi · Rp…"', href: { pathname: '/t12', params: { versi: 'usulan' } } },
    ],
  },
  {
    id: 'T-13',
    title: 'Detail Transaksi: letak tombol',
    observe: 'Apakah user menemukan [Cetak] di bawah nota dan [Edit]/[Batalkan] di akhir halaman? (Log Q-158)',
    versions: [
      { label: 'Versi sekarang: tombol di dalam halaman', note: 'Transaksi terakhir di HP ini', href: '/t13' },
      { label: 'Pembanding A: tombol menempel di bawah', note: '"● Valid", HPP terbuka', href: { pathname: '/t13', params: { versi: 'spesifikasi' } } },
    ],
  },
  {
    id: 'T-16 · T-17',
    title: 'Hutang Pelanggan: menerima pembayaran',
    observe: 'Apakah kasir paham nota mana yang terbayar? (Log Q-161)',
    versions: [
      { label: 'Versi sekarang: satu [Terima Pembayaran] per pelanggan', note: 'Dibayarkan ke hutang terlama dulu', href: '/t16' },
      { label: 'Pembanding A: [Bayar] per transaksi + Lunasi semua', note: 'Versi spesifikasi', href: { pathname: '/t16', params: { versi: 'spesifikasi' } } },
    ],
  },
  {
    id: 'L-01',
    title: 'Laporan: letak kartu Stok Barang',
    observe: 'Tanyakan berapa nilai stok barang di toko sekarang. Apakah user menemukannya? Apakah mereka sering mencarinya? Apakah angkanya dikira ikut berubah saat periode diganti? (Log Q-332)',
    versions: [
      { label: 'Versi sekarang: kartu paling akhir', note: 'Sesudah Arus Kas; terpisah dari bagian yang mengikuti periode', href: '/l01' },
      { label: 'Pembanding A: tepat di bawah Ringkasan', note: 'Langsung terlihat tanpa menggulir jauh', href: { pathname: '/l01', params: { stok: 'atas' } } },
    ],
  },
  {
    id: 'R-02',
    title: 'Tambah ke Rencana Belanja: memilih produk',
    observe: 'Minta user menambahkan 2 produk ke Rencana Belanja. Dengan cara mana user lebih cepat menemukan produknya dan paham langkah berikutnya? (Log Q-328)',
    versions: [
      { label: 'Versi sekarang: daftar produk dulu, lalu isian', note: 'Seperti Catat Transaksi → Isi Jumlah; setelah [Simpan] kembali ke daftar', href: '/r02-pilih' },
      { label: 'Pembanding A: kolom Produk di halaman isian', note: 'Produk dipilih dari lembar Pilih produk; info & Target muncul setelah memilih', href: '/r02' },
    ],
  },
];

/** Nama pendek versi untuk tombol segmen: "Sekarang", lalu "Pembanding A", "Pembanding B", … */
export const versionShortLabel = (index: number) => (index === 0 ? 'Sekarang' : `Pembanding ${String.fromCharCode(64 + index)}`);

/** Halaman + parameter alamat sebuah versi, mis. `/t12?versi=usulan` → { name: 't12', params: { versi: 'usulan' } }. */
export function hrefParts(href: Href): { name: string; params: Record<string, string> } {
  if (typeof href === 'string') return { name: href.replace(/^\//, '').split('?')[0], params: {} };
  const params = Object.fromEntries(Object.entries(href.params ?? {}).map(([key, value]) => [key, String(value)]));
  return { name: String(href.pathname).replace(/^\//, ''), params };
}

/**
 * Pembanding lewat alamat halaman (P-04 label tepi, T-12 versi usulan, R-02 dua halaman, …): versinya ditentukan halaman
 * yang sedang dibuka. Pembanding lainnya lewat pilihan yang berlaku di semua halaman (`uat`) atau Ukuran huruf.
 */
export const isRouteComparison = (comparison: Comparison) => comparison.versions.every((version) => !version.uat && !version.fontScale);

interface CurrentState {
  choices: UatChoices;
  fontScale: FontScale;
  /** Halaman yang sedang dibuka (nama rute Expo Router, mis. `t12`) + parameter alamatnya. */
  route: { name: string; params?: object };
}

/**
 * Versi yang sedang tampil (indeks di `versions`), atau -1 bila tidak ada.
 * - Pilihan semua halaman / Ukuran huruf: versi yang semua pilihannya sama dengan yang tersimpan.
 * - Lewat alamat: di antara versi untuk halaman ini yang semua parameternya cocok, yang paling banyak parameternya
 *   (versi sekarang tanpa parameter selalu cocok, jadi pembanding yang parameternya cocok lebih diutamakan).
 */
export function currentVersionIndex(comparison: Comparison, state: CurrentState): number {
  if (!isRouteComparison(comparison)) {
    return comparison.versions.findIndex((version) =>
      version.fontScale
        ? state.fontScale === version.fontScale
        : (Object.keys(version.uat ?? {}) as UatKey[]).every((key) => state.choices[key] === version.uat?.[key]),
    );
  }
  const routeParams = (state.route.params ?? {}) as Record<string, unknown>;
  let best = -1;
  let bestCount = -1;
  comparison.versions.forEach((version, index) => {
    const { name, params } = hrefParts(version.href);
    const keys = Object.keys(params);
    const matches = name === state.route.name && keys.every((key) => String(routeParams[key] ?? '') === params[key]);
    if (matches && keys.length > bestCount) {
      best = index;
      bestCount = keys.length;
    }
  });
  return best;
}
