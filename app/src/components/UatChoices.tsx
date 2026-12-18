import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';

import { getPref, setPref } from '@/db/prefs';

/**
 * Pilihan pembanding UAT yang berlaku di semua halaman (pemilik 18/11/2026, Log Q-284, Q-286). Nilai pertama setiap kunci =
 * versi sekarang (bawaan); nilai berikutnya = pembanding. Dipilih di halaman Pembanding UAT, tersimpan di HP ini.
 * - `kolom`: kolom isian Klasik rata / cekung ke dalam (Q-284).
 * - `header`: tombol Kembali Klasik berlabel / ikon ← saja (Q-286 A, Q-01).
 * - `simpan`: Tunai/QRIS langsung tersimpan / dialog ringkasan dulu (Q-286 B, Q-142).
 * - `produk`: daftar produk Catat Transaksi Klasik 1 kolom / grid 2 kolom berfoto (Q-286 C).
 * - `hapus`: isi kolom jumlah/uang dikosongkan lewat keypad saja / ditambah ✕ di kolom (Q-286 D, Q-120).
 * - `hapusBarang`: [Hapus] barang di Keranjang langsung (+ pesan) / ditanya dulu (Q-289 H).
 * - `letakPesan`: pesan singkat (toast) Klasik di bawah / di atas layar (Q-301; versi sekarang bawah sejak pemilik
 *   19/11/2026, kunci baru supaya pilihan lama "atas" yang tersimpan di HP tidak terbawa).
 * Ukuran huruf (Q-289 F) memakai pengaturan Ukuran huruf yang sudah ada, bukan kunci di sini.
 * Sesudah UAT, versi yang dipilih menjadi satu-satunya dan kuncinya dihapus dari sini.
 */
export const UAT_OPTIONS = {
  kolom: ['rata', 'cekung'],
  header: ['label', 'ikon'],
  simpan: ['langsung', 'dialog'],
  produk: ['daftar', 'grid'],
  hapus: ['keypad', 'silang'],
  hapusBarang: ['langsung', 'tanya'],
  letakPesan: ['bawah', 'atas'],
} as const;
export type UatKey = keyof typeof UAT_OPTIONS;
export type UatChoices = { [K in UatKey]: (typeof UAT_OPTIONS)[K][number] };

const prefKey = (key: UatKey) => `uat.${key}`;
const KEYS = Object.keys(UAT_OPTIONS) as UatKey[];

function readChoices(): UatChoices {
  const out = {} as Record<UatKey, string>;
  for (const key of KEYS) {
    const options: readonly string[] = UAT_OPTIONS[key];
    const saved = getPref(prefKey(key));
    out[key] = saved && options.includes(saved) ? saved : options[0];
  }
  return out as UatChoices;
}

interface UatValue {
  choices: UatChoices;
  setChoices: (changes: Partial<UatChoices>) => void;
  /**
   * Pembanding yang sedang diuji (id di daftar Pembanding UAT), dibuka dari halaman Pembanding UAT: selama ada, setiap
   * halaman menampilkan bilah segmen untuk berganti versi di tempat (pemilik 28/11/2026, Log Q-390). Tidak disimpan: hilang
   * saat aplikasi ditutup.
   */
  activeComparison: string | null;
  setActiveComparison: (id: string | null) => void;
}

const UatContext = createContext<UatValue | null>(null);

export function UatProvider({ children }: { children: ReactNode }) {
  const [choices, setState] = useState<UatChoices>(readChoices);
  const [activeComparison, setActiveComparison] = useState<string | null>(null);
  const value = useMemo<UatValue>(
    () => ({
      choices,
      activeComparison,
      setActiveComparison,
      setChoices: (changes) => {
        for (const key of Object.keys(changes) as UatKey[]) setPref(prefKey(key), String(changes[key]));
        setState((current) => ({ ...current, ...changes }));
      },
    }),
    [choices, activeComparison],
  );
  return <UatContext.Provider value={value}>{children}</UatContext.Provider>;
}

export function useUat(): UatValue {
  const ctx = useContext(UatContext);
  if (!ctx) throw new Error('useUat harus dipakai di dalam UatProvider');
  return ctx;
}
