import { useCallback, useState } from 'react';

import { getPref, setPref } from '@/db/prefs';
import { dayKey } from '@/domain/laporan-halaman';

/**
 * Pesan yang ditutup user untuk hari ini saja (pemilik 04/12/2026, Log Q-474: pita cadangan di Dashboard). Disimpan sebagai
 * tanggal hari ditutup, jadi besok pesannya tampil lagi bila keadaannya masih sama. `prefKey` = kunci penyimpanan, tetap
 * per pesan.
 */
export function useDismissedToday(prefKey: string): [boolean, () => void] {
  const [dismissedDay, setDismissedDay] = useState(() => getPref(prefKey));
  const dismiss = useCallback(() => {
    const today = dayKey(new Date());
    setPref(prefKey, today);
    setDismissedDay(today);
  }, [prefKey]);
  return [dismissedDay === dayKey(new Date()), dismiss];
}
