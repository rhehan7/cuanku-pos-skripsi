/**
 * Penyedia sambungan HP ke toko di CMS, edisi lengkap (bentuk data + `useStoreLink` ada di `StoreLink.tsx`). Pengaturan
 * fitur terakhir disimpan di HP supaya aplikasi tetap jalan penuh tanpa internet. Edisi skripsi (Log Q-412) tidak memuat
 * file ini sama sekali: `app/_layout.tsx` memakai `OfflineStoreLinkProvider`.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { useToast } from '@/components/Toast';
import { applyPinReset, pinStatus } from '@/db/pin';
import { getPref, removePref, setPref } from '@/db/prefs';
import { pesanFiturBerubah, type CmsFeatures } from '@/domain/fitur';
import { shouldAutoCheck, type ActivationResult } from '@/domain/sinkron';
import { activate as callActivate, fetchSettings } from './cms';
import { sendPendingErrorReports } from './laporan';
import { STORE_LINK_PREF_KEY, StoreLinkContext, type LinkState, type RefreshResult } from './StoreLink';
import { getToken, removeToken, setToken } from './token';

const KEY = STORE_LINK_PREF_KEY;

function load(): LinkState | null {
  try {
    const raw = getPref(KEY);
    return raw ? (JSON.parse(raw) as LinkState) : null;
  } catch {
    return null;
  }
}

export function StoreLinkProvider({ children }: { children: ReactNode }) {
  const toast = useToast();
  const [link, setLink] = useState<LinkState | null>(load);
  const [checking, setChecking] = useState(false);
  const linkRef = useRef(link);
  /** Cek yang sedang berjalan (lihat refresh). */
  const inFlight = useRef<Promise<RefreshResult> | null>(null);
  /** Percobaan cek terakhir, berhasil atau gagal (hanya di memori; supaya cek yang gagal tidak diulang tiap pindah aplikasi). */
  const lastAttempt = useRef<number | null>(null);
  /** Banyaknya halaman alur yang sedang menahan pengaturan baru (titik aman). */
  const holds = useRef(0);
  /**
   * Pengaturan baru yang ditahan. Cukup di memori: versinya belum disimpan, jadi bila aplikasi ditutup sebelum
   * diterapkan, cek berikutnya mendapatkannya lagi dari server.
   */
  const pending = useRef<{ features: CmsFeatures; version: number } | null>(null);

  const save = useCallback((next: LinkState | null) => {
    linkRef.current = next;
    setLink(next);
    if (next) setPref(KEY, JSON.stringify(next));
    else removePref(KEY);
  }, []);

  const refreshOnce = useCallback(async (): Promise<RefreshResult> => {
    const cur = linkRef.current;
    if (!cur) return { kind: 'belum' };
    const token = await getToken();
    if (!token) {
      save({ ...cur, status: 'dicabut' });
      return { kind: 'dicabut' };
    }
    lastAttempt.current = Date.now();
    setChecking(true);
    const result = await fetchSettings(token, cur.version, pinStatus());
    setChecking(false);
    const now = Date.now();
    switch (result.kind) {
      case 'sama':
        save({ ...cur, status: 'aktif', storeName: result.storeName || cur.storeName, lastCheck: now, pinResetAt: result.pinResetAt, supportWhatsapp: result.supportWhatsapp });
        break;
      case 'baru':
        // Titik aman: selagi alur transaksi berjalan (Catat Transaksi sampai Nota; nanti juga Edit Transaksi dan Sedang
        // Belanja), fitur baru ditahan dan diterapkan saat alurnya ditutup (holdUpdates)
        if (holds.current > 0) {
          pending.current = { features: result.features, version: result.version };
          save({ ...cur, status: 'aktif', storeName: result.storeName || cur.storeName, lastCheck: now, pinResetAt: result.pinResetAt, supportWhatsapp: result.supportWhatsapp });
          break;
        }
        save({ ...cur, status: 'aktif', storeName: result.storeName || cur.storeName, features: result.features, version: result.version, lastCheck: now, pinResetAt: result.pinResetAt, supportWhatsapp: result.supportWhatsapp });
        // U-04: sebut apa yang berubah
        toast.show(pesanFiturBerubah(cur.features, result.features), 'success');
        break;
      case 'nonaktif':
        save({ ...cur, status: 'nonaktif', storeName: result.storeName || cur.storeName, lastCheck: now, pinResetAt: result.pinResetAt, supportWhatsapp: result.supportWhatsapp });
        break;
      case 'dicabut':
        save({ ...cur, status: 'dicabut' });
        break;
      case 'gagal':
        break;
    }
    // Atur ulang PIN pemilik dari tim Cuanku (Log Q-172): PIN di HP ini dihapus dan pemilik diberi tahu
    if ((result.kind === 'sama' || result.kind === 'baru' || result.kind === 'nonaktif') && applyPinReset(result.pinResetAt)) {
      toast.show('PIN pemilik sudah diatur ulang oleh tim Cuanku. Buat PIN baru di Pengaturan Toko.', 'info');
      // Status PIN yang baru (mati) langsung dilaporkan, supaya tim Cuanku di CMS melihat atur ulangnya sudah sampai di HP
      // (hasilnya tidak dipakai: pengaturan sudah diterima di permintaan barusan)
      fetchSettings(token, linkRef.current?.version ?? cur.version, pinStatus()).catch(() => {});
    }
    // Server bisa dihubungi: catatan kesalahan yang belum terkirim ikut dikirim (Log Q-366), tanpa ditunggu (hasil cek
    // pengaturan tidak boleh tertahan karena ini)
    if (result.kind === 'sama' || result.kind === 'baru' || result.kind === 'nonaktif') sendPendingErrorReports(token).catch(() => {});
    return result;
  }, [save, toast]);

  // Cek yang sedang berjalan dipakai bersama: tombol [Periksa sekarang] / [Perbarui pengaturan] yang ditekan selagi cek
  // otomatis berjalan menunggu hasil cek itu, bukan menjawab "tidak ada internet" (dulu begitu, Log Q-186) atau meminta dua kali
  const refresh = useCallback((): Promise<RefreshResult> => {
    inFlight.current ??= refreshOnce().finally(() => {
      inFlight.current = null;
    });
    return inFlight.current;
  }, [refreshOnce]);

  // Cek otomatis sekali sehari, dilihat saat aplikasi dibuka dan saat kembali ke aplikasi (shouldAutoCheck, Log Q-185);
  // tanpa pengatur waktu berkala. Lewat ref supaya pemasangan ini hanya sekali (bukan diulang tiap render).
  const refreshRef = useRef(refresh);
  useEffect(() => {
    refreshRef.current = refresh;
  }, [refresh]);
  useEffect(() => {
    const autoCheck = () => {
      const cur = linkRef.current;
      if (cur && shouldAutoCheck(cur.status, cur.lastCheck ?? null, lastAttempt.current, Date.now())) void refreshRef.current();
    };
    autoCheck();
    const sub = AppState.addEventListener('change', (appState) => appState === 'active' && autoCheck());
    return () => sub.remove();
  }, []);

  const activate = useCallback(
    async (kode: string): Promise<ActivationResult> => {
      const result = await callActivate(kode);
      if (result.ok) {
        lastAttempt.current = Date.now();
        await setToken(result.token);
        save({ storeId: result.storeId, storeName: result.storeName, status: 'aktif', features: result.features, version: result.version, lastCheck: Date.now(), supportWhatsapp: result.supportWhatsapp });
      }
      return result;
    },
    [save],
  );

  const forget = useCallback(async () => {
    await removeToken();
    save(null);
  }, [save]);

  const holdUpdates = useCallback(() => {
    holds.current += 1;
    let released = false;
    return () => {
      // Pelepas aman dipanggil dua kali (mis. efek dijalankan ulang di mode pengembangan)
      if (released) return;
      released = true;
      holds.current -= 1;
      const next = pending.current;
      const cur = linkRef.current;
      if (holds.current > 0 || !next || !cur) return;
      pending.current = null;
      // Versi yang ditahan masih lebih baru dari yang tersimpan (bisa saja sudah diterapkan lewat jalan lain)
      if (next.version <= cur.version) return;
      save({ ...cur, features: next.features, version: next.version });
      toast.show(pesanFiturBerubah(cur.features, next.features), 'success');
    };
  }, [save, toast]);

  const api = useMemo(() => ({ link, checking, activate, refresh, forget, holdUpdates }), [link, checking, activate, refresh, forget, holdUpdates]);
  return <StoreLinkContext.Provider value={api}>{children}</StoreLinkContext.Provider>;
}

