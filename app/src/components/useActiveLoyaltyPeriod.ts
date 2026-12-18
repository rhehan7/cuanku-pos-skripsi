import { useState } from 'react';

import { listPeriods } from '@/db/loyalitas';
import { parseDayKey } from '@/domain/laporan-halaman';
import { periodStatus } from '@/domain/loyalitas-periode';
import { useStoreLink } from '@/sync/StoreLink';

/** Periode Loyalitas yang sedang Aktif sebagai rentang tanggal (Tanggal Mulai & Tanggal Selesai, keduanya termasuk). */
export interface ActiveLoyaltyRange {
  name: string;
  start: Date;
  end: Date;
}

/**
 * Periode Loyalitas yang Aktif hari ini, untuk pilihan [Periode aktif] di Laporan (pemilik 17/11/2026, Log Q-236), atau
 * null bila tidak ada periode Aktif atau fitur Loyalitas dimatikan lewat CMS (pilihan itu lalu tidak ditampilkan, tanpa
 * tombol mati). Periode dibaca sekali saat halaman dibuat: periode jarang berubah dan halaman Laporan dibuat ulang saat
 * dibuka lagi dari Dashboard.
 */
export function useActiveLoyaltyPeriod(): ActiveLoyaltyRange | null {
  const { link } = useStoreLink();
  const [active] = useState(() => {
    const today = new Date();
    const found = listPeriods().find((period) => periodStatus(period, today) === 'AKTIF');
    const start = parseDayKey(found?.start);
    const end = parseDayKey(found?.end);
    return found && start && end ? { name: found.name, start, end } : null;
  });
  const loyaltyOn = !link || link.features.loyalitas;
  return loyaltyOn ? active : null;
}
