/**
 * Sambungan HP ini ke toko di CMS (spesifikasi CMS: kode aktivasi, cara aplikasi menerima pengaturan, HP dicabut /
 * toko dinonaktifkan): bentuk data dan `useStoreLink` yang dipakai halaman.
 *
 * Penyedianya dua (dipilih di `app/_layout.tsx` menurut edisi, Log Q-412):
 * - edisi lengkap: `StoreLinkProvider` (file `StoreLinkProvider.tsx`) yang benar-benar menghubungi server CMS;
 * - edisi skripsi: `OfflineStoreLinkProvider` di bawah, tanpa CMS. HP selalu "belum diaktifkan" (`link` = null), jadi
 *   semua menu tampil, persis seperti HP yang belum diaktifkan di edisi lengkap.
 * File ini sengaja tidak memuat kode yang menghubungi server, supaya kode itu tidak ikut paket edisi skripsi.
 */
import { createContext, useContext, type ReactNode } from 'react';

import { getPref } from '@/db/prefs';
import type { CmsFeatures } from '@/domain/fitur';
import type { ActivationResult, LinkStatus, SettingsResult } from '@/domain/sinkron';

export interface LinkState {
  storeId: string;
  storeName: string;
  status: LinkStatus;
  features: CmsFeatures;
  version: number;
  /** Terakhir berhasil menghubungi server (ms sejak 1970); null = belum pernah sejak aktivasi. */
  lastCheck: number | null;
  /** Penanda atur ulang PIN pemilik terakhir dari CMS (Log Q-172); dicatat saat PIN dibuat (lihat savePin). */
  pinResetAt?: string | null;
  /**
   * Nomor WhatsApp dukungan dari CMS (Log Q-366), tujuan [Kirim laporan kesalahan]; null / tidak ada (HP yang
   * diaktifkan sebelum fitur ini, sampai cek berikutnya) = menu Bagikan.
   */
  supportWhatsapp?: string | null;
}

export type RefreshResult = SettingsResult | { kind: 'belum' };

export interface StoreLinkApi {
  /** null = HP ini belum diaktifkan. */
  link: LinkState | null;
  checking: boolean;
  activate: (kode: string) => Promise<ActivationResult>;
  /** Cek pengaturan terbaru sekarang ([Perbarui pengaturan]). Fitur yang berubah diberi tahu lewat toast di sini. */
  refresh: () => Promise<RefreshResult>;
  /** Pratinjau saja: lupakan aktivasi di HP ini (data di server tidak berubah). */
  forget: () => Promise<void>;
  /**
   * Titik aman (spesifikasi CMS "Cara aplikasi menerima pengaturan", U-04): selama ditahan, pengaturan fitur baru dari
   * CMS disimpan dulu dan baru diterapkan saat semua penahan dilepas. Mengembalikan fungsi pelepas (cocok untuk
   * dikembalikan dari useEffect halaman alur, mis. Catat Transaksi).
   */
  holdUpdates: () => () => void;
}

export const StoreLinkContext = createContext<StoreLinkApi | null>(null);

/** Kunci penyimpanan sambungan toko di HP (diisi penyedia edisi lengkap). Nama lama tetap: sudah tersimpan di HP. */
export const STORE_LINK_PREF_KEY = 'cms.toko';

/**
 * Nama toko dari CMS yang tersimpan di HP, untuk kode yang berjalan tanpa layar dan tanpa `useStoreLink` (tugas latar backup
 * malam, Log Q-420). Edisi skripsi / belum diaktifkan / isi rusak = null.
 */
export function savedCmsStoreName(): string | null {
  try {
    const raw = getPref(STORE_LINK_PREF_KEY);
    return raw ? ((JSON.parse(raw) as Partial<LinkState>).storeName ?? null) : null;
  } catch {
    return null;
  }
}

// Edisi skripsi: tidak ada server, jadi tidak ada yang diaktifkan, diperiksa, atau ditahan. Satu objek tetap (bukan dibuat
// tiap render) supaya halaman pemakainya tidak menggambar ulang tanpa perlu.
const OFFLINE: StoreLinkApi = {
  link: null,
  checking: false,
  activate: async () => ({ ok: false, error: 'tanpa_internet', message: 'Aktivasi toko tidak tersedia di edisi ini.' }),
  refresh: async () => ({ kind: 'belum' }),
  forget: async () => {},
  holdUpdates: () => () => {},
};

/** Penyedia edisi skripsi (Log Q-412): tanpa CMS, HP selalu "belum diaktifkan" sehingga semua menu tampil. */
export function OfflineStoreLinkProvider({ children }: { children: ReactNode }) {
  return <StoreLinkContext.Provider value={OFFLINE}>{children}</StoreLinkContext.Provider>;
}

export function useStoreLink(): StoreLinkApi {
  const ctx = useContext(StoreLinkContext);
  if (!ctx) throw new Error('useStoreLink harus di dalam StoreLinkProvider');
  return ctx;
}
