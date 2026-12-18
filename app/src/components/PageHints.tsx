import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

/**
 * Petunjuk per kunjungan halaman (K-03 v4, keputusan pemilik Q-16): di mode Klasik tooltip muncul
 * paling banyak sekali setiap kali halaman dibuka, dan tidak pernah berhenti untuk selamanya,
 * karena user awam (mis. >50 tahun) mudah lupa. Provider dipasang sekali per halaman; begitu halaman
 * ditutup dan dibuka lagi, hitungannya mulai dari awal.
 */
interface PageHintsValue {
  dismissed: ReadonlySet<string>;
  dismiss: (key: string) => void;
  reset: () => void;
}

const PageHintsContext = createContext<PageHintsValue | null>(null);

export function PageHintsProvider({ children }: { children: ReactNode }) {
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(() => new Set());
  const dismiss = useCallback((key: string) => setDismissed((current) => (current.has(key) ? current : new Set(current).add(key))), []);
  const reset = useCallback(() => setDismissed(new Set()), []);
  const value = useMemo(() => ({ dismissed, dismiss, reset }), [dismissed, dismiss, reset]);
  return <PageHintsContext.Provider value={value}>{children}</PageHintsContext.Provider>;
}

/** Status petunjuk `key` di kunjungan halaman ini. Tanpa provider: berlaku per kolom saja. */
export function usePageHint(key: string) {
  const ctx = useContext(PageHintsContext);
  const [localSeen, setLocalSeen] = useState(false);
  if (!ctx) return { seen: localSeen, dismiss: () => setLocalSeen(true) };
  return { seen: ctx.dismissed.has(key), dismiss: () => ctx.dismiss(key) };
}

/** Untuk layar pratinjau: tampilkan lagi petunjuk di halaman ini. */
export function useResetPageHints() {
  return useContext(PageHintsContext)?.reset ?? (() => {});
}
